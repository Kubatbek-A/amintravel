import { CHILD_PLACES, type ChildPlaces } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, eq, gt, notInArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type ChildBedState, conversationChildBeds, messages } from '../db/schema.js';

/*
 * The places of the children a search is made for (stage 10, part 92 — the owner, 2026-12-10: «надо
 * корректно обрабатывать кейсы с детьми и вообще по кол-ву гостей. и говорить клиенту только
 * подходящие варианты»; then «если всего 1 ребенок то лучше уточнять нужна отдельная кровать или
 * нет. и показывать потом подходящие»).
 *
 * The rule of the owner (partyPlaces): no more than one child that is not an infant sleeps with the
 * parents, the others have places of their own. What the customer asks of it is `child_places` of
 * the tools: `each_own` — a place for each child («нужна кровать»), `default` — the rule, `without_ok`
 * — the children without places, cheaper, asked by the customer.
 *
 * A party with exactly one child that needs a place by its age: before the first search the AI asks
 * once whether the child needs a bed of its own — the code, not the rules alone: the question is a
 * state of the conversation (`conversation_child_beds`), `asked` → `needed` / `not_needed`, or `any`
 * when the customer let it pass; never asked twice of a party, asked again of a new one.
 */

/** What the customer said of the places of the children, as the tools take it. */
export const ChildPlacesAsked = z
  .enum(CHILD_PLACES)
  .nullable()
  .describe(
    'Места детям, как сказал клиент (сейчас или раньше в диалоге): each_own — каждому ребёнку своё место, отдельная кровать нужна; default — один ребёнок может спать с родителями (кровать не нужна, «с нами», «не знаю», «всё равно», «ищите уже»); without_ok — сам просит дешевле, дети без отдельных мест; не говорил — null',
  );

/** The party of a question the history says was asked, of no party in particular (the test chat). */
export const ANY_PARTY = '*';

/** The state of the question of the bed of the only child of a conversation, of a party. */
export interface ChildBedAsk {
  party: string;
  state: ChildBedState;
}

/** Where the state is kept: the conversation's row; memoryChildBeds — the tests, the eval world. */
export interface ChildBedAsksStore {
  of(conversationId: string): Promise<ChildBedAsk | null>;
  keep(conversationId: string, ask: ChildBedAsk): Promise<void>;
}

/** The key of a party: the adults and the ages, the youngest first. */
export function partyKey(adults: number, childrenAges: readonly number[]): string {
  return [adults, ...[...childrenAges].sort((one, other) => one - other)].join(':');
}

/** The party has exactly one child that needs a place by its age: its bed is asked. */
export function bedToAsk(childrenAges: readonly number[], ownBedFrom: number): boolean {
  return childrenAges.filter((age) => age >= ownBedFrom).length === 1;
}

/**
 * What the search does of the bed of the child: `ask` — no search, the question (kept `asked`);
 * otherwise the places it is made for, and the state to keep (none — nothing changes).
 */
export type ChildBedDecision =
  { kind: 'ask'; keep: ChildBedAsk } | { kind: 'search'; places: ChildPlaces; keep?: ChildBedAsk };

const STATE_OF: Readonly<Record<ChildPlaces, ChildBedState>> = {
  each_own: 'needed',
  default: 'not_needed',
  without_ok: 'not_needed',
};

/**
 * The decision for a search of `adults` and `childrenAges` (one room): what the customer said now
 * (`said`), else what the conversation keeps of this party. A party without exactly one child to
 * place, several rooms — no question: the places as said, else the owner's rule.
 */
export function childBedDecision(
  party: { adults: number; childrenAges: readonly number[]; ownBedFrom: number },
  said: ChildPlaces | null,
  kept: ChildBedAsk | null,
  oneRoom: boolean,
): ChildBedDecision {
  if (!oneRoom || !bedToAsk(party.childrenAges, party.ownBedFrom)) {
    return { kind: 'search', places: said ?? 'default' };
  }
  const key = partyKey(party.adults, party.childrenAges);
  const ours =
    kept !== null && (kept.party === key || kept.party === ANY_PARTY) ? kept.state : null;
  if (said !== null) {
    const state = STATE_OF[said];
    return {
      kind: 'search',
      places: said,
      ...(ours === state ? {} : { keep: { party: key, state } }),
    };
  }
  if (ours === null) return { kind: 'ask', keep: { party: key, state: 'asked' } };
  // Asked, and the customer let it pass: both kinds of room, never asked again.
  if (ours === 'asked')
    return { kind: 'search', places: 'default', keep: { party: key, state: 'any' } };
  return { kind: 'search', places: ours === 'needed' ? 'each_own' : 'default' };
}

/** The answer of a search not made: ask of the bed first (stage 10, part 92). */
export const CHILD_BED_ASK =
  'Подбор не делался: у ребёнка этого состава (party) место ещё не обсуждали. Если клиент в этом диалоге уже сказал, нужна ли ребёнку отдельная кровать, — не спрашивай, сразу повтори поиск с child_places (нужна — each_own, не нужна или всё равно — default). Не сказал — одним коротким вопросом, вместе с другими недостающими данными, если их нет, спроси, нужна ли ребёнку отдельная кровать или он может спать с вами (так дешевле). Ответ — тот же поиск с child_places; клиент не ответит на вопрос — тот же поиск без child_places: второй раз код не спросит.';

/**
 * The answer of a search where no hotel holds the party (stage 10, part 92 — the dialogue of
 * 2026-12-10: five variants `No EXB` for two adults and two children): what to offer instead.
 */
export const NO_FITTING =
  'Список не отправлен: среди найденных отелей (hotels_looked) нет номера, где этот состав (party) разместится по правилу: не больше одного ребёнка без своего места, у остальных места свои. Номера без мест детям не предлагай. Одним сообщением скажи это клиенту и предложи на выбор: два номера (search_tours с rooms), другие даты или подбор менеджером. Сам клиент просит дешевле, а дети без отдельных мест его устроят — тот же поиск с child_places: without_ok.';

/** The same of one hotel (find_hotel_tours, get_hotel_variants): other hotels offered. */
export const NO_FITTING_HOTEL =
  'Список не отправлен: в этом отеле на эти даты нет номера, где этот состав (party) разместится по правилу (не больше одного ребёнка без своего места) или как просил клиент (child_places). Скажи клиенту одной строкой, что в этом отеле такого номера нет, и предложи другие отели с этим условием (search_tours с теми же датами, составом и child_places), два номера или другие даты. Номера без мест детям сам не предлагай.';

/** The state in memory: the tests and the eval world (one conversation per scenario). */
export function memoryChildBeds(): ChildBedAsksStore {
  const asks = new Map<string, ChildBedAsk>();
  return {
    of: (conversationId) => Promise.resolve(asks.get(conversationId) ?? null),
    keep: (conversationId, ask) => {
      asks.set(conversationId, ask);
      return Promise.resolve();
    },
  };
}

/** The state of a customer's conversation: its row of `conversation_child_beds`. */
@Injectable()
export class ChildBedAsks implements ChildBedAsksStore {
  constructor(@InjectDb() private readonly db: Db) {}

  async of(conversationId: string): Promise<ChildBedAsk | null> {
    const [row] = await this.db
      .select({
        party: conversationChildBeds.party,
        state: conversationChildBeds.state,
        changedAt: conversationChildBeds.changedAt,
      })
      .from(conversationChildBeds)
      .where(eq(conversationChildBeds.conversationId, conversationId));
    if (row === undefined) return null;
    if (row.state === 'asked') {
      // The question counts as asked once an answer of the AI went out after it: a turn that was
      // restarted (the customer wrote on) has sent nothing, and the question is still to be asked.
      const [sent] = await this.db
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, conversationId),
            eq(messages.author, 'ai'),
            notInArray(messages.status, ['failed', 'cancelled']),
            gt(messages.createdAt, row.changedAt),
          ),
        )
        .limit(1);
      if (sent === undefined) return null;
    }
    return { party: row.party, state: row.state };
  }

  async keep(conversationId: string, ask: ChildBedAsk): Promise<void> {
    await this.db
      .insert(conversationChildBeds)
      .values({ conversationId, party: ask.party, state: ask.state })
      .onConflictDoUpdate({
        target: conversationChildBeds.conversationId,
        set: { party: ask.party, state: ask.state, changedAt: sql`now()` },
      });
  }
}
