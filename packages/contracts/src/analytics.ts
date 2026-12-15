import * as z from 'zod';
import { DEAL_LOST_REASONS } from './deal-lost.js';
import { DealCustomerSchema } from './deals.js';
import { daysBetween } from './search.js';

/*
 * «Аналитика» (stage 10, part 105; the owner, 2026-12-15: «полная аналитика по работе с клиентами
 * для основателя турфирмы … без лишней информации и каши», «без рекламы», «новых клиентов в общем,
 * также по вотсапу и инсте»): one page of the administrators — the totals of a period against the
 * period before, the funnel of the deals, the speed and the work of the team, the demand. No source
 * of the customers, no advert, no profit. Days are Bishkek's; every number counts the events whose
 * time falls within the period.
 */

/** The periods of the page: the current week, month, quarter, or chosen days. */
export const ANALYTICS_PERIODS = ['week', 'month', 'quarter', 'custom'] as const;
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];

/** The longest period, in days. */
export const ANALYTICS_MAX_DAYS = 366;

/** The steps of the funnel: the stages of a deal from the request to the payment. */
export const ANALYTICS_FUNNEL = [
  'new_contact',
  'discovery',
  'offers_shown',
  'tour_chosen',
  'lead',
  'booked',
  'paid',
] as const;
export type AnalyticsFunnelStage = (typeof ANALYTICS_FUNNEL)[number];

/** The rows of a list of the demand at most (the directions, the months, the empty searches). */
export const ANALYTICS_TOP = 8;
/** The customers of a list behind a number at most. */
export const ANALYTICS_ITEMS_MAX = 100;
/** «Ждут ответа дольше часа»: how long a customer waits, in hours. */
export const ANALYTICS_WAIT_HOURS = 1;

const Day = z.iso.date();
const Iso = z.iso.datetime({ offset: true });

const DAY_MS = 86_400_000;
const msOf = (day: string) => Date.parse(`${day}T00:00:00Z`);
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (day: string, days: number) => dayOf(msOf(day) + days * DAY_MS);

/** The same day `months` months before, or the last day of that month when it is shorter. */
function monthsBack(day: string, months: number): string {
  const date = new Date(msOf(day));
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() - months;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return dayOf(Date.UTC(year, month, Math.min(date.getUTCDate(), last)));
}

/** The first day of the month of `day`, `months` months before. */
function monthStart(day: string, months: number): string {
  const date = new Date(msOf(day));
  return dayOf(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months, 1));
}

/** A period of days, both included, and the period it is compared with. */
export interface AnalyticsRange {
  from: string;
  to: string;
  compareFrom: string;
  compareTo: string;
}

/**
 * The days of a period, `today` being the day in Bishkek: the current week (from Monday), month or
 * quarter up to today, against the same days of the week, month or quarter before (the 31st against
 * a shorter month — its last day); chosen days against as many days just before them. Without
 * chosen days `custom` is the month.
 */
export function analyticsRange(
  period: AnalyticsPeriod,
  today: string,
  custom?: { from: string; to: string },
): AnalyticsRange {
  switch (period) {
    case 'week': {
      const monday = addDays(today, -((new Date(msOf(today)).getUTCDay() + 6) % 7));
      return {
        from: monday,
        to: today,
        compareFrom: addDays(monday, -7),
        compareTo: addDays(today, -7),
      };
    }
    case 'month':
      return {
        from: monthStart(today, 0),
        to: today,
        compareFrom: monthStart(today, 1),
        compareTo: monthsBack(today, 1),
      };
    case 'quarter': {
      const inQuarter = new Date(msOf(today)).getUTCMonth() % 3;
      return {
        from: monthStart(today, inQuarter),
        to: today,
        compareFrom: monthStart(today, inQuarter + 3),
        compareTo: monthsBack(today, 3),
      };
    }
    case 'custom': {
      if (custom === undefined) return analyticsRange('month', today);
      const [from, to] =
        custom.from <= custom.to ? [custom.from, custom.to] : [custom.to, custom.from];
      const days = daysBetween(from, to) + 1;
      return { from, to, compareFrom: addDays(from, -days), compareTo: addDays(from, -1) };
    }
  }
}

const inOrder = (from: string, to: string) =>
  from <= to && daysBetween(from, to) + 1 <= ANALYTICS_MAX_DAYS;

/** Query of `GET /api/analytics`: the period and the period it is compared with. */
export const AnalyticsQuerySchema = z
  .object({ from: Day, to: Day, compareFrom: Day, compareTo: Day })
  .refine((query) => inOrder(query.from, query.to), {
    message: `From before to, at most ${ANALYTICS_MAX_DAYS} days`,
  })
  .refine((query) => inOrder(query.compareFrom, query.compareTo), {
    message: `From before to, at most ${ANALYTICS_MAX_DAYS} days`,
  });
export type AnalyticsQuery = z.infer<typeof AnalyticsQuerySchema>;

/** A number of the period and of the period before. */
const PairSchema = z.object({ current: z.int().min(0), previous: z.int().min(0) });
export type AnalyticsPair = z.infer<typeof PairSchema>;

/** A sum of one currency. */
const MoneySchema = z.object({ currency: z.string(), amount: z.number().min(0) });

/** The answers of a period: how many, and the median time from the customer's word, seconds. */
const ReplySchema = z.object({
  count: z.int().min(0),
  medianSeconds: z.number().min(0).nullable(),
});
export type AnalyticsReply = z.infer<typeof ReplySchema>;

const Count = z.int().min(0);

export const AnalyticsOverviewSchema = z.object({
  range: z.object({ from: Day, to: Day, compareFrom: Day, compareTo: Day }),
  /**
   * Since when the CRM writes the stages of the deals itself: the first event of a deal not carried
   * over from before the CRM (migration 0046); null — no deal yet. Earlier numbers of the deals,
   * the bookings and the payments are incomplete.
   */
  dealsSince: Iso.nullable(),
  /** The oldest search kept (the searches are kept SEARCH_RETENTION_DAYS days). */
  searchesSince: Iso,
  summary: z.object({
    customers: PairSchema,
    customersWhatsapp: PairSchema,
    customersInstagram: PairSchema,
    deals: PairSchema,
    leads: PairSchema,
    booked: PairSchema,
    paid: PairSchema,
    /** The sums of the payments by currency, the currency's code in order. */
    paidSums: z.object({ current: z.array(MoneySchema), previous: z.array(MoneySchema) }),
    /** The payments of the period without a sum. */
    paidWithoutSum: Count,
  }),
  funnel: z.object({
    /** The requests of the period that reached each stage, by now. */
    steps: z.array(z.object({ stage: z.enum(ANALYTICS_FUNNEL), count: Count })),
    /** The deals lost in the period, by the reason a manager gave. */
    lost: z.array(z.object({ reason: z.enum(DEAL_LOST_REASONS), count: Count })),
  }),
  team: z.object({
    bot: ReplySchema,
    managers: ReplySchema,
    /** The customers to whom the bot made a lead itself in the period. */
    botLeads: Count,
    /** The customers whose conversation the bot handed to a manager in the period (not for a lead). */
    botHandoffs: Count,
    people: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        active: z.boolean(),
        /** The open deals of the manager's customers now. */
        open: Count,
        /** The payments of the period of the manager's customers. */
        paid: Count,
        /** The requests of the period of the manager's customers, and how many of them are paid. */
        cohort: Count,
        cohortPaid: Count,
        reply: ReplySchema,
        /** The manager's customers who wait for an answer longer than ANALYTICS_WAIT_HOURS now. */
        waiting: Count,
      }),
    ),
    /** The customers nobody holds who wait longer than ANALYTICS_WAIT_HOURS now. */
    unheldWaiting: Count,
  }),
  demand: z.object({
    destinations: z.array(z.object({ name: z.string(), count: Count })),
    noDestination: Count,
    months: z.array(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), count: Count })),
    noMonth: Count,
    /** The leads of the period: of the agency's excursion tours, and of the hotels. */
    excursion: Count,
    hotel: Count,
    /** The countries the bot searched, by customers, and how many of them it found nothing for. */
    empty: z.array(z.object({ country: z.string(), searched: Count, empty: Count })),
  }),
});
export type AnalyticsOverview = z.infer<typeof AnalyticsOverviewSchema>;

/**
 * The numbers a list of customers stands behind (`GET /api/analytics/items`). With a value: the
 * stage of the funnel (`stage`), the reason (`lost`), the manager (`manager_open`, `manager_paid`;
 * `waiting` — or `none`), the place (`destination`), the month `YYYY-MM` (`month`), the country
 * (`empty`).
 */
export const ANALYTICS_METRICS = [
  'customers',
  'customers_whatsapp',
  'customers_instagram',
  'deals',
  'leads',
  'booked',
  'paid',
  'stage',
  'lost',
  'bot_leads',
  'bot_handoffs',
  'manager_open',
  'manager_paid',
  'waiting',
  'destination',
  'month',
  'excursion',
  'hotel',
  'empty',
] as const;
export type AnalyticsMetric = (typeof ANALYTICS_METRICS)[number];

/** What the value of each metric with one must be. */
const VALUES: Partial<Record<AnalyticsMetric, z.ZodType>> = {
  stage: z.enum(ANALYTICS_FUNNEL),
  lost: z.enum(DEAL_LOST_REASONS),
  manager_open: z.uuid(),
  manager_paid: z.uuid(),
  waiting: z.union([z.uuid(), z.literal('none')]),
  destination: z.string().min(1).max(100),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  empty: z.string().min(1).max(100),
};

export const AnalyticsItemsQuerySchema = z
  .object({
    from: Day,
    to: Day,
    metric: z.enum(ANALYTICS_METRICS),
    value: z.string().max(100).optional(),
  })
  .refine((query) => inOrder(query.from, query.to), {
    message: `From before to, at most ${ANALYTICS_MAX_DAYS} days`,
  })
  .refine(
    (query) => {
      const value = VALUES[query.metric];
      return value === undefined ? query.value === undefined : value.safeParse(query.value).success;
    },
    { message: 'A value of its kind where the metric has one, none otherwise', path: ['value'] },
  );
export type AnalyticsItemsQuery = z.infer<typeof AnalyticsItemsQuerySchema>;

export const AnalyticsItemSchema = z.object({
  customer: DealCustomerSchema,
  dealId: z.uuid().nullable(),
  /** When it happened: the customer came, the deal began, the payment, the wait began. */
  at: Iso,
  /** The sum of a payment, of a deal; null — none. */
  amount: z.number().nullable(),
  currency: z.string().nullable(),
});
export type AnalyticsItem = z.infer<typeof AnalyticsItemSchema>;

export const AnalyticsItemsResponseSchema = z.object({
  /** Newest first, at most ANALYTICS_ITEMS_MAX. */
  items: z.array(AnalyticsItemSchema),
  total: Count,
});
export type AnalyticsItemsResponse = z.infer<typeof AnalyticsItemsResponseSchema>;
