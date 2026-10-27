import {
  type AiToday,
  USAGE_DEFAULT_DAYS,
  type UsageMediaDay,
  type UsageQuery,
  type UsageResponse,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, count, desc, gte, inArray, lt, sql, sum } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { aiRuns, conversations, mediaRuns } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { bishkekDayStart } from './ai-turns.js';
import { spentSince } from './daily-spend.js';

/** Bishkek is UTC+6 all year (the daily limit's day, ai-turns.ts). */
const OFFSET = '+06:00';
const DAY_MS = 86_400_000;

/** The date `YYYY-MM-DD` in Bishkek of `at`. */
function bishkekDate(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(at);
}

/** The date `days` after `date` (`YYYY-MM-DD`; negative — before). */
function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

// A literal, not a parameter: the same expression is selected and grouped by.
const runDay = sql<string>`to_char(${aiRuns.createdAt} at time zone 'Asia/Bishkek', 'YYYY-MM-DD')`;
const mediaDay = sql<string>`to_char(${mediaRuns.createdAt} at time zone 'Asia/Bishkek', 'YYYY-MM-DD')`;

/**
 * What the AI costs (spec, sections 9 «AI» and 15; stage 4, part 5): the passes of the turns by
 * Bishkek day and model, from `ai_runs` by their time (`ai_runs_created_at_idx`: a range, never the
 * whole table), and what today stands at against the daily limit. The cost of each pass was counted
 * when it was made, by the prices of AI_MODELS at the time; a later change of prices does not
 * change it. The passes of the test chat of the «AI» section (stage 6, part 5b: `source`
 * `test_chat`) are rows of their own, by source, in the total and the limit with the customers'.
 * The transcriptions of voice messages (stage 5, part 4: `media_runs`, by day, kind and
 * model) are apart, in `media`, and in the total and the limit with the passes.
 */
@Injectable()
export class AiUsage {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
  ) {}

  /** The days of the query, or the last USAGE_DEFAULT_DAYS (today's included). */
  async byDay(query: UsageQuery, now = new Date()): Promise<UsageResponse> {
    const to = query.to ?? bishkekDate(now);
    const from = query.from ?? addDays(to, -(USAGE_DEFAULT_DAYS - 1));
    const since = new Date(`${from}T00:00:00${OFFSET}`);
    const until = new Date(`${addDays(to, 1)}T00:00:00${OFFSET}`);
    const [rows, media] = await Promise.all([this.#runs(since, until), this.#media(since, until)]);
    const totalUsd = [...rows, ...media].reduce((total, row) => total + row.costUsd, 0);
    return {
      from,
      to,
      days: rows,
      media,
      // Dollars are kept to 8 decimals (`ai_runs.cost_usd`): the sum of the days is rounded so.
      totalUsd: Math.round(totalUsd * 1e8) / 1e8,
    };
  }

  /** The passes of the turns from `since` to `until`, by day, model and source. */
  #runs(since: Date, until: Date) {
    return this.db
      .select({
        date: runDay,
        model: aiRuns.model,
        source: aiRuns.source,
        runs: count(),
        inputTokens: sum(aiRuns.inputTokens).mapWith(Number),
        cacheReadTokens: sum(aiRuns.cacheReadTokens).mapWith(Number),
        cacheWriteTokens: sum(aiRuns.cacheWriteTokens).mapWith(Number),
        outputTokens: sum(aiRuns.outputTokens).mapWith(Number),
        costUsd: sum(aiRuns.costUsd).mapWith(Number),
      })
      .from(aiRuns)
      .where(and(gte(aiRuns.createdAt, since), lt(aiRuns.createdAt, until)))
      .groupBy(runDay, aiRuns.model, aiRuns.source)
      .orderBy(desc(runDay), asc(aiRuns.model), asc(aiRuns.source));
  }

  /** The requests about the customers' files from `since` to `until`, by day, kind and model. */
  #media(since: Date, until: Date): Promise<UsageMediaDay[]> {
    return this.db
      .select({
        date: mediaDay,
        kind: mediaRuns.kind,
        model: mediaRuns.model,
        runs: count(),
        audioSeconds: sql<number>`coalesce(sum(${mediaRuns.audioSeconds}), 0)`.mapWith(Number),
        inputTokens: sum(mediaRuns.inputTokens).mapWith(Number),
        outputTokens: sum(mediaRuns.outputTokens).mapWith(Number),
        costUsd: sum(mediaRuns.costUsd).mapWith(Number),
      })
      .from(mediaRuns)
      .where(and(gte(mediaRuns.createdAt, since), lt(mediaRuns.createdAt, until)))
      .groupBy(mediaDay, mediaRuns.kind, mediaRuns.model)
      .orderBy(desc(mediaDay), asc(mediaRuns.kind), asc(mediaRuns.model));
  }

  /**
   * Today by Bishkek time: what the AI spent against its limit — its turns and the transcriptions —
   * and who waits because of it.
   */
  async today(now = new Date()): Promise<AiToday> {
    const [spentUsd, waiting, enabled, model, effort, dailyBudgetUsd] = await Promise.all([
      spentSince(this.db, bishkekDayStart(now)),
      this.db
        .select({ attention: conversations.attention, conversations: count() })
        .from(conversations)
        .where(inArray(conversations.attention, ['ai_no_key', 'ai_budget']))
        .groupBy(conversations.attention),
      this.settings.get('ai.enabled'),
      this.settings.get('ai.model'),
      this.settings.get('ai.effort'),
      this.settings.get('ai.dailyBudgetUsd'),
    ]);
    const waitingFor = (attention: 'ai_no_key' | 'ai_budget') =>
      waiting.find((row) => row.attention === attention)?.conversations ?? 0;
    return {
      date: bishkekDate(now),
      enabled,
      model,
      effort,
      spentUsd,
      dailyBudgetUsd,
      budgetSpent: spentUsd >= dailyBudgetUsd,
      waiting: { noKey: waitingFor('ai_no_key'), budget: waitingFor('ai_budget') },
    };
  }
}
