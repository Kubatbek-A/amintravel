import { FOLLOW_UP_SILENT_DAYS, FOLLOW_UP_TIME_ZONE } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';

/**
 * How long after the bot set «Думает» or «Обещал написать» a word of the customer does not end it:
 * «подумаю … спасибо» is one go of the customer's.
 */
export const FOLLOW_UP_ANSWER_GRACE_MINUTES = 30;
/** The «Молчит» of one run at most; the rest come in the next minute. */
export const FOLLOW_UP_SILENT_LIMIT = 500;

/** What a run did. */
export interface FollowUpSweepOutcome {
  /** The bot's follow-ups that ended: the customer wrote after them. */
  answered: number;
  /** The follow-ups of a deal that closed. */
  closed: number;
  /** The new «Молчит». */
  silent: number;
}

/**
 * The follow-ups the code keeps (stage 10, part 107), a step of `deal.sweep` once a minute: the
 * bot's end when the customer writes after them, a closed deal's end with it, and «Молчит» comes
 * FOLLOW_UP_SILENT_DAYS days after the last reply that went to the customer of an open deal with
 * offers — the stage «Подборка показана» or «Тур выбран» — when the customer did not answer it and
 * has no open follow-up; once for that reply. Nothing is sent to the customer: a manager writes.
 * Three statements over the sets of rows, each with its entries of the history (`system`).
 */
@Injectable()
export class FollowUpSweep {
  constructor(@InjectDb() private readonly db: Db) {}

  async run(): Promise<FollowUpSweepOutcome> {
    return withoutCustomerData('keep the follow-ups', async () => {
      const answered = await this.db.execute(sql`
        with ended as (
          update follow_ups f set done_at = now(), outcome = 'customer_wrote'
          where f.done_at is null and f.author = 'bot'
            and exists (
              select 1 from conversations v
              where v.customer_id = f.customer_id
                and v.last_customer_message_at > f.updated_at + case
                  when f.reason = 'silent' then interval '0 minutes'
                  else make_interval(mins => ${FOLLOW_UP_ANSWER_GRACE_MINUTES}::int) end
            )
          returning f.id, f.customer_id, f.reason, f.due_on
        )
        insert into follow_up_events (follow_up_id, customer_id, kind, actor, reason, due_on, outcome)
        select id, customer_id, 'done', 'system', reason, due_on, 'customer_wrote' from ended`);
      const closed = await this.db.execute(sql`
        with ended as (
          update follow_ups f set done_at = coalesce(d.closed_at, now()), outcome = 'deal_closed'
          from deals d
          where d.id = f.deal_id and f.done_at is null and d.stage in ('returned', 'lost')
          returning f.id, f.customer_id, f.reason, f.due_on, f.done_at
        )
        insert into follow_up_events (follow_up_id, customer_id, at, kind, actor, reason, due_on, outcome)
        select id, customer_id, done_at, 'done', 'system', reason, due_on, 'deal_closed' from ended`);
      const silent = await this.db.execute(sql`
        with candidates as (
          select d.id as deal_id, d.customer_id, r.at as replied_at
          from deals d
          join customers c on c.id = d.customer_id
          join conversations v on v.id = d.conversation_id
          cross join lateral (
            select max(m.occurred_at) as at from messages m
            where m.conversation_id = v.id and m.direction = 'out'
              and m.author in ('ai', 'manager') and m.status not in ('failed', 'cancelled')
          ) r
          where d.stage in ('offers_shown', 'tour_chosen')
            and c.erased_at is null and c.archived_at is null and c.not_customer is null
            and r.at <= now() - make_interval(days => ${FOLLOW_UP_SILENT_DAYS}::int)
            and not exists (
              select 1 from conversations w
              where w.customer_id = d.customer_id and w.last_customer_message_at >= r.at
            )
            and not exists (
              select 1 from follow_ups f where f.customer_id = d.customer_id and f.done_at is null
            )
            and not exists (
              select 1 from follow_up_events e
              where e.customer_id = d.customer_id and e.kind = 'created' and e.reason = 'silent'
                and e.at >= r.at
            )
          order by r.at, d.id
          limit ${FOLLOW_UP_SILENT_LIMIT}
        ), made as (
          insert into follow_ups (customer_id, deal_id, due_on, reason, author, since_at)
          select customer_id, deal_id, (now() at time zone ${FOLLOW_UP_TIME_ZONE})::date, 'silent',
            'bot', replied_at
          from candidates
          returning id, customer_id, due_on
        )
        insert into follow_up_events (follow_up_id, customer_id, kind, actor, reason, due_on)
        select id, customer_id, 'created', 'system', 'silent', due_on from made`);
      return {
        answered: answered.rowCount ?? 0,
        closed: closed.rowCount ?? 0,
        silent: silent.rowCount ?? 0,
      };
    });
  }
}
