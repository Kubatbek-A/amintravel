import type { Queue } from 'pg-boss';

/** Options of a queue as `createQueue`/`updateQueue` take them: everything but the name. */
export type QueueSettings = Omit<Queue, 'name'>;

/**
 * A job that fails after all its retries is copied here, with the name of the queue it came from
 * (`sourceName`) and the error (`sourceOutput`). The admin panel shows this queue (part 6) and a
 * fixed job can be sent back with `redrive`.
 */
export const DEAD_LETTER_QUEUE = 'dead-letter';
/**
 * How long a job stays in the dead-letter queue. Nothing ever works that queue, so its jobs stay
 * `created` and pg-boss deletes them once `retentionSeconds` has passed (default 14 days, too
 * short to notice a failure over a holiday). `deleteAfterSeconds` applies to completed jobs only.
 */
export const DEAD_LETTER_RETENTION_SECONDS = 365 * 24 * 60 * 60;
/** Removes expired sessions and old login attempts; scheduled by the worker. */
export const CLEANUP_QUEUE = 'cleanup.run';
/** Every 15 minutes, UTC: as often as the login window, so the attempts table stays small. */
export const CLEANUP_CRON = '*/15 * * * *';

/**
 * What every application queue gets unless it says otherwise: three retries with growing,
 * randomised delays (5–10 s, 10–20 s, 20–40 s), a job that runs longer than five minutes is taken
 * back and retried, and whatever still fails lands in the dead-letter queue.
 */
export const QUEUE_DEFAULTS = {
  retryLimit: 3,
  retryDelay: 5,
  retryBackoff: true,
  expireInSeconds: 300,
  deadLetter: DEAD_LETTER_QUEUE,
} as const satisfies QueueSettings;

/**
 * A queue and the shape of its job data. `TData` is never stored at runtime: it is what
 * `QueueService.enqueue` and the worker's handler agree on at compile time.
 */
export interface QueueDefinition<TData extends object = object> {
  name: string;
  options: QueueSettings;
  /**
   * The migration may delete the queue, with its jobs and schedules, and create it again when its
   * policy changed (ensureQueues): only for a queue whose jobs carry nothing that is lost with them.
   */
  recreateOnPolicyChange?: boolean;
  /**
   * How many jobs of the queue one worker runs at once (pg-boss `localConcurrency`); one when
   * unset. Only for jobs that mostly wait on the network (the AI's turns, stage 4, part 4).
   */
  concurrency?: number;
  /**
   * How many jobs one fetch takes (pg-boss `batchSize`); one when unset (stage 5, part 6c). The
   * jobs of a batch run one after another in the order they were sent, a failed one is retried
   * alone, and while batches come full the next is fetched at once (JobRunner). Only for a queue
   * of many short jobs that run one at a time (`concurrency` unset).
   */
  batchSize?: number;
  /** Phantom marker for `TData`; always undefined. */
  readonly data?: TData;
}

/** Declares a queue with the defaults, overridden by whatever `options` names. */
export function defineQueue<TData extends object>(
  name: string,
  options: QueueSettings,
): QueueDefinition<TData> {
  return { name, options: { ...QUEUE_DEFAULTS, ...options } };
}

/** The cleanup job carries no data. */
export const cleanupQueue = defineQueue<Record<string, never>>(CLEANUP_QUEUE, {});

/** Syncs one supplier's catalog (spec, section 10): daily and when an administrator asks. */
export const CATALOG_SYNC_QUEUE = 'catalog.sync';
/**
 * Daily: puts a `catalog.sync` job in the queue for every enabled, configured supplier — while the
 * nightly syncs at the suppliers are on (`suppliers.nightlySync`, stage 10, part 108; on by default
 * again since part 110; off, the job asks nothing, NightlySupplierSyncs). Its schedule stays.
 */
export const CATALOG_SYNC_ALL_QUEUE = 'catalog.sync-all';
/**
 * 22:00 UTC: 04:00 in Bishkek, 01:00 in Moscow — the night of the managers and of the suppliers'
 * own load. Spec, section 5: once a day.
 */
export const CATALOG_SYNC_CRON = '0 22 * * *';
/**
 * The longest a sync may run before pg-boss takes it back and retries it. A sync is about
 * 1 + D + 3·R requests (D departure cities, R routes), two at a time; it stops at the first request
 * that runs out of time, so this bounds a slow but healthy sync. A large supplier — 10 departure
 * cities selling 40 countries each — makes 1 211 requests: 20–30 minutes at the usual 2–3 s, about
 * 70 minutes if each hotel directory takes 15 s and the rest 3 s. Three hours leave a margin of
 * 2.5; a dead worker does not hold the supplier that long, because the job's heartbeat
 * (CATALOG_SYNC_HEARTBEAT_SECONDS) gives it away sooner.
 */
export const CATALOG_SYNC_EXPIRE_SECONDS = 3 * 60 * 60;
/**
 * The worker running a sync confirms it every 30 s (half of this); a job not confirmed for a
 * minute — its worker killed, out of memory, cut off from the database — is failed by the
 * supervisor and retried, instead of holding the supplier's one place in the queue for hours.
 */
export const CATALOG_SYNC_HEARTBEAT_SECONDS = 60;

export interface CatalogSyncJob {
  supplierId: string;
}

/**
 * One job per supplier at a time: the policy `exclusive` with the supplier's id as the
 * `singletonKey` refuses a second job while one is queued, waiting for its retry or running (a
 * second request then gets `null` from `enqueue`), and syncs of different suppliers are
 * independent. Retries are for passing failures (a lasting one goes to the dead-letter queue at
 * once, see CatalogJobs): three, 5–10, 10–20 and 20–40 minutes apart, so a supplier down for a
 * while is not hammered.
 */
export const catalogSyncQueue = defineQueue<CatalogSyncJob>(CATALOG_SYNC_QUEUE, {
  policy: 'exclusive',
  expireInSeconds: CATALOG_SYNC_EXPIRE_SECONDS,
  heartbeatSeconds: CATALOG_SYNC_HEARTBEAT_SECONDS,
  retryDelay: 300,
});

/** The daily job carries no data; it only enqueues, so the defaults fit it. */
export const catalogSyncAllQueue = defineQueue<Record<string, never>>(CATALOG_SYNC_ALL_QUEUE, {});

/** Reads one stored channel event (`channel_events`) into the conversations (stage 3, part 2). */
export const WEBHOOK_PROCESS_QUEUE = 'webhook.process';
/** Sends one outgoing message through its channel. */
export const MESSAGE_SEND_QUEUE = 'message.send';
/** Copies the file of one attachment from the channel to our storage. */
export const MEDIA_FETCH_QUEUE = 'media.fetch';
/** Transcribes one voice message of the customer (stage 5, part 4). */
export const MEDIA_TRANSCRIBE_QUEUE = 'media.transcribe';
/** Describes one photo of the customer (stage 5, part 5). */
export const MEDIA_DESCRIBE_QUEUE = 'media.describe';

/**
 * The data of the channel jobs: ids of our rows only. A job's data is stored by pg-boss and its keys
 * and ids are shown in «Ошибки» (stage 2, part 6): never a number, a chat, an id of the channel or
 * a text.
 */
export interface WebhookProcessJob {
  /** `channel_events.id`. */
  eventId: string;
}
export interface MessageSendJob {
  /** `messages.id` of an outgoing message. */
  messageId: string;
  /** The job left for the end of a lease: it never sends, it only fails a message left hanging. */
  guard?: boolean;
  /**
   * An AI reply: when its turn began to show the customer "typing…" (ISO 8601, stage 4, part 4).
   * The first claim types only what is left of the typing time; a later job types it whole.
   */
  typingSince?: string;
  /**
   * How many times the message waited out the channel's limit of messages (stage 9, part 3):
   * the next wait is RATE_LIMIT_WAITS_MS of it; after the last the message fails.
   */
  rateLimitWaits?: number;
  /**
   * A part of a list after its first (stage 10, part 32b): it goes after the short pause of a list
   * (listPartPace), without typing.
   */
  listPart?: boolean;
}
export interface MediaFetchJob {
  /** `attachments.id`. */
  attachmentId: string;
  /** `channel_events.id` of the event that brought the file: where the channel said it is. */
  eventId: string;
}
export interface MediaTranscribeJob {
  /** `attachments.id` of a stored voice message of the customer. */
  attachmentId: string;
}
export interface MediaDescribeJob {
  /** `attachments.id` of a stored photo of the customer. */
  attachmentId: string;
}

/**
 * The events one fetch of `webhook.process` takes (stage 5, part 6c): a restart of the session of
 * WhatsApp brings hundreds of receipts at once (351 on 2026-10-15), and one event every 2 s held
 * the messages behind them for 12 minutes. An event takes 3–12 ms: a batch is far within the minute
 * pg-boss gives it (the longest `expireInSeconds` of its jobs).
 */
export const WEBHOOK_PROCESS_BATCH = 25;

/**
 * An event is read once the web role stored it, a minute at most per attempt (no call outside the
 * database). Three retries, 5–10, 10–20 and 20–40 s apart (the defaults): an event whose message
 * is in a transaction of another event waits it out; one that keeps failing goes to «Ошибки».
 * WEBHOOK_PROCESS_BATCH at a time, one after another in the order they came (one worker, one
 * batch at a time): two events of a chat never overtake each other; a failed one is retried alone.
 */
export const webhookProcessQueue: QueueDefinition<WebhookProcessJob> = {
  ...defineQueue<WebhookProcessJob>(WEBHOOK_PROCESS_QUEUE, { expireInSeconds: 60 }),
  batchSize: WEBHOOK_PROCESS_BATCH,
};

/**
 * Up to five retries (spec, section 8), 10–20 s to 160–320 s apart, then the message is `failed`
 * and the job is in «Ошибки». A minute at most per attempt: the calls to the channel have their
 * own, shorter timeout. A message has more than one job over its life — the send after the pause of
 * typing, a later one when the pace holds it back, a guard when the lease of a send ends — and two
 * of them may run at once: the lease (`messages.sending_until`, MessageSender) lets only one send.
 * An exclusive queue does not fit: it would refuse the job of a pause while the current one runs.
 */
export const messageSendQueue = defineQueue<MessageSendJob>(MESSAGE_SEND_QUEUE, {
  retryLimit: 5,
  retryDelay: 10,
  expireInSeconds: 60,
});

/**
 * One job per attachment at a time (the attachment's id is the `singletonKey`): a repeated event
 * does not fetch a file twice at once. The channel keeps a file for minutes only, so the retries
 * are the defaults' — 5 s to 40 s apart.
 */
export const mediaFetchQueue = defineQueue<MediaFetchJob>(MEDIA_FETCH_QUEUE, {
  policy: 'exclusive',
  expireInSeconds: 60,
});

/**
 * Transcriptions one worker runs at once: they wait on OpenAI, and each holds its file in memory
 * (25 MB at most).
 */
export const MEDIA_TRANSCRIBE_CONCURRENCY = 2;
/**
 * `media.transcribe` (spec, section 10; stage 5, part 4): the transcript of one voice message of the
 * customer, queued by media.fetch once its file is stored. One job per attachment at a time
 * (`exclusive`, its id the `singletonKey`); two retries, 3–6 and 6–12 s apart — a turn waits for the
 * transcript 20 s at most (`media.waitSeconds`); two minutes per attempt (a request has one).
 */
export const mediaTranscribeQueue: QueueDefinition<MediaTranscribeJob> = {
  ...defineQueue<MediaTranscribeJob>(MEDIA_TRANSCRIBE_QUEUE, {
    policy: 'exclusive',
    retryLimit: 2,
    retryDelay: 3,
    expireInSeconds: 120,
  }),
  concurrency: MEDIA_TRANSCRIBE_CONCURRENCY,
};

/**
 * Descriptions one worker runs at once: they wait on OpenAI, and each holds its photo in memory
 * (5 MiB at most, a third more in base64).
 */
export const MEDIA_DESCRIBE_CONCURRENCY = 2;
/**
 * `media.describe` (spec, section 10; stage 5, part 5): the description of one photo of the
 * customer, queued by media.fetch once its file is stored. One job per attachment at a time
 * (`exclusive`, its id the `singletonKey`); two retries, 3–6 and 6–12 s apart — a turn waits for
 * the description 20 s at most (`media.waitSeconds`); a minute per attempt (a request has 25 s).
 */
export const mediaDescribeQueue: QueueDefinition<MediaDescribeJob> = {
  ...defineQueue<MediaDescribeJob>(MEDIA_DESCRIBE_QUEUE, {
    policy: 'exclusive',
    retryLimit: 2,
    retryDelay: 3,
    expireInSeconds: 60,
  }),
  concurrency: MEDIA_DESCRIBE_CONCURRENCY,
};

/**
 * Learns from WAHA what the listed WhatsApp numbers need (stage 3, part 3): the LID of each, and
 * whether the owner's account talked to it before the platform was connected. Every ten minutes,
 * when the session starts working and when the allow-list changes. One runs and one waits at most
 * (`stately`, one key for the schedule and for the code): a change of the list while a run is under
 * way is learnt right after it, not ten minutes later (stage 3, part 5; it was `exclusive` in part
 * 3 — the migration creates the queue again). The job carries no data: it reads the list.
 */
export const WHATSAPP_CONTACTS_QUEUE = 'whatsapp.contacts';
export const WHATSAPP_CONTACTS_CRON = '*/10 * * * *';
/** The `singletonKey` of every job of the queue, scheduled or put in by the code. */
export const WHATSAPP_CONTACTS_KEY = 'whatsapp';
export const whatsappContactsQueue: QueueDefinition<Record<string, never>> = {
  ...defineQueue<Record<string, never>>(WHATSAPP_CONTACTS_QUEUE, {
    policy: 'stately',
    expireInSeconds: 60,
  }),
  recreateOnPolicyChange: true,
};

/**
 * The jobs of the watchdog and the reconcile of a channel (stage 3, part 5): one of each waits or
 * runs at a time (`exclusive`, this `singletonKey`). WhatsApp is the only channel; the jobs carry no
 * data.
 */
export const CHANNEL_JOB_KEY = 'whatsapp';

/**
 * `channel.watchdog` (spec, sections 8 and 10): once a minute, without retries — the next minute is
 * the retry. A run asks WAHA for 15 s at most.
 */
export const CHANNEL_WATCHDOG_QUEUE = 'channel.watchdog';
export const CHANNEL_WATCHDOG_CRON = '* * * * *';
export const channelWatchdogQueue = defineQueue<Record<string, never>>(CHANNEL_WATCHDOG_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 60,
});

/**
 * `channel.reconcile` (spec, sections 8 and 10): the latest messages of the listed chats, every few
 * minutes (`watchdog.reconcileMinutes`: the watchdog asks for it) and once the session works again.
 * Retried with the defaults; a minute at most per attempt.
 */
export const CHANNEL_RECONCILE_QUEUE = 'channel.reconcile';
export const channelReconcileQueue = defineQueue<Record<string, never>>(CHANNEL_RECONCILE_QUEUE, {
  policy: 'exclusive',
  expireInSeconds: 60,
});

/**
 * `conversation.refresh` (stage 3, part 4c): «Обновить» of the «Диалоги» section — one
 * conversation (`conversationId`) or all the listed ones (no data). The stored events of its chats
 * that brought no message are read again, its chats are reconciled over the last day, its failed
 * files are fetched again and the customer's profile is asked about (ConversationRefresher). One
 * job per key at a time (`exclusive`: the conversation's id, or CONVERSATION_REFRESH_ALL_KEY); the
 * web role allows one per conversation every 30 s and one for all every 2 minutes, and answers a
 * second press with the job under way. No retry: the button is the retry. Its result (counts only)
 * is the job's output, read by the panel while the job is kept (a day).
 */
export const CONVERSATION_REFRESH_QUEUE = 'conversation.refresh';
/** The `singletonKey` of a refresh of all the conversations. */
export const CONVERSATION_REFRESH_ALL_KEY = 'all';
/**
 * The longest one refresh may run: up to 50 conversations, each ~8 s of reconcile, up to 5 × 15 s
 * of files and ~8 s of profile while WAHA hangs.
 */
export const CONVERSATION_REFRESH_EXPIRE_SECONDS = 30 * 60;
export interface ConversationRefreshJob {
  /** `conversations.id`; none — every conversation of the allow-list. */
  conversationId?: string;
}
export const conversationRefreshQueue = defineQueue<ConversationRefreshJob>(
  CONVERSATION_REFRESH_QUEUE,
  {
    policy: 'exclusive',
    retryLimit: 0,
    expireInSeconds: CONVERSATION_REFRESH_EXPIRE_SECONDS,
    deleteAfterSeconds: 24 * 60 * 60,
  },
);

/**
 * `ai.reply` (spec, sections 7 and 10; stage 4, part 4): the AI's turn in one conversation. A
 * message of the customer puts the job in for when the turn is due (`conversations.ai_due_at`: the
 * silence after the series), keyed by the conversation: `stately` keeps one job waiting and one
 * running per conversation, so a series of messages is one job, and a job that comes before its
 * time puts itself off again. The turn itself is held by its row of `ai_turns` (a lease), not by
 * the queue: a job retried while the previous attempt still runs finds the lease and waits. A
 * failure of the turn is not a failure of the job (the job plans the next turn itself); the
 * retries — the defaults' — are for a failure of the database. Five minutes at most per attempt:
 * a turn has four (AiReplies).
 */
export const AI_REPLY_QUEUE = 'ai.reply';
/** Turns of different conversations one worker runs at once: they wait on the model and the suppliers. */
export const AI_REPLY_CONCURRENCY = 4;
/**
 * The worker confirms a running job every 30 s (half of this): a job not confirmed for a minute —
 * its worker killed — is failed and retried, instead of holding the conversation's one place in the
 * queue (`stately`) for the five minutes of the job, when the turn's lease is free in one.
 */
export const AI_REPLY_HEARTBEAT_SECONDS = 60;
/**
 * How long a job of a turn of the AI may run (stage 10, part 40): longer than the eight minutes of
 * the turn itself (TURN_DEADLINE_MS) — a search of 90 s a room, and the model.
 */
export const AI_TURN_EXPIRE_SECONDS = 600;
export interface AiReplyJob {
  /** `conversations.id`. */
  conversationId: string;
}
export const aiReplyQueue: QueueDefinition<AiReplyJob> = {
  ...defineQueue<AiReplyJob>(AI_REPLY_QUEUE, {
    policy: 'stately',
    heartbeatSeconds: AI_REPLY_HEARTBEAT_SECONDS,
    expireInSeconds: AI_TURN_EXPIRE_SECONDS,
  }),
  concurrency: AI_REPLY_CONCURRENCY,
};

/**
 * `ai.test-turn` (stage 6, part 5b): one turn of the test chat of the «AI» section, in the worker
 * (the only role with the key of the model). The job carries the id of its row of `ai_test_turns`
 * and nothing else: the texts are in the row, and so is the outcome. No retry — a failure of the
 * turn is written into the row (the administrator sends the message again), a failure of the
 * database goes to the dead-letter queue with the id; five minutes at most (the turn stops itself
 * after four); a finished job goes in an hour.
 */
export const AI_TEST_TURN_QUEUE = 'ai.test-turn';
export interface AiTestTurnJob {
  /** `ai_test_turns.id`. */
  turnId: string;
}
export const aiTestTurnQueue = defineQueue<AiTestTurnJob>(AI_TEST_TURN_QUEUE, {
  retryLimit: 0,
  deleteAfterSeconds: 60 * 60,
  expireInSeconds: AI_TURN_EXPIRE_SECONDS,
});

/**
 * `ai.eval-run` (stage 10, part 10): a run of the test dialogues of the AI started from the panel,
 * in the worker (the only role with the key of the model). The job carries the id of its row of
 * `ai_eval_runs` and nothing else. No retry — a failure is written into the row; two hours at most
 * (EVAL_RUN_WAIT_MS of @amin/contracts: the panel reads a run older as failed); one at a time (the
 * web role refuses a second, and the worker runs one job of a queue); a finished job goes in a day.
 */
export const AI_EVAL_RUN_QUEUE = 'ai.eval-run';
export interface AiEvalRunJob {
  /** `ai_eval_runs.id`. */
  runId: string;
}
export const aiEvalRunQueue = defineQueue<AiEvalRunJob>(AI_EVAL_RUN_QUEUE, {
  retryLimit: 0,
  expireInSeconds: 2 * 60 * 60,
  deleteAfterSeconds: 24 * 60 * 60,
});

/*
 * The hotels across the suppliers (stage 6, part 5c): the jobs of the worker that read the site of
 * Kompas and OpenAI's web search. Each job carries ids only (a supplier's id and the supplier's id
 * of a hotel): nothing of a customer is near.
 */
/**
 * `hotel.sync`: once a day, 23:30 UTC (05:30 in Bishkek, after the catalog syncs of 22:00) —
 * the site map of Kompas gives the pages of the hotels of its catalog that have none yet, then the
 * hotels of the other suppliers are matched with the hotels of Kompas (HotelSync). One waits or
 * runs at a time (`exclusive`, HOTEL_SYNC_KEY); no retry — the next day is the retry; half an hour
 * at most (the site map is 3 MB, the catalogs some ten thousand rows). Stage 10, part 108: Kompas
 * is asked only while `suppliers.nightlySync` is on (HotelJobs).
 */
export const HOTEL_SYNC_QUEUE = 'hotel.sync';
export const HOTEL_SYNC_CRON = '30 23 * * *';
/** The `singletonKey` of every job of the queue. */
export const HOTEL_SYNC_KEY = 'hotels';
export const hotelSyncQueue = defineQueue<Record<string, never>>(HOTEL_SYNC_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 30 * 60,
});

/**
 * `destination.sync`: once a day, 00:30 UTC (06:30 in Bishkek, after the catalog syncs and the
 * hotels) — the tours and the days of departure of every direction from the agency's departure
 * cities (stage 6, part 5k: DestinationCalendar). One at a time (`exclusive`); no retry — the next
 * night is the retry; an hour and a half at most (some 50 directions, three requests each, 5–15 s
 * a request at Kompas, one at a time). Stage 10, part 108: only while `suppliers.nightlySync` is on
 * (NightlySupplierSyncs).
 */
export const DESTINATION_SYNC_QUEUE = 'destination.sync';
export const DESTINATION_SYNC_CRON = '30 0 * * *';
export const DESTINATION_SYNC_KEY = 'destinations';
export const destinationSyncQueue = defineQueue<Record<string, never>>(DESTINATION_SYNC_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 90 * 60,
});

/** A hotel a job is about: the supplier and the supplier's id of it. */
export interface HotelJob {
  supplierId: string;
  externalId: string;
}
/** The `singletonKey` of a job about a hotel: one job per hotel at a time. */
export const hotelJobKey = (hotel: HotelJob): string => `${hotel.supplierId}:${hotel.externalId}`;

/**
 * `hotel.page`: the page of one hotel at Kompas, read into `supplier_hotel_details` (KompasPages),
 * asked by the web role when the card of a tour needs a description it does not have. One job per
 * hotel at a time (`exclusive`, `hotelJobKey`); no retry (the next card asks again); a minute at
 * most (a request has 15 s); a finished job goes in an hour.
 */
export const HOTEL_PAGE_QUEUE = 'hotel.page';
export type HotelPageJob = HotelJob;
export const hotelPageQueue = defineQueue<HotelPageJob>(HOTEL_PAGE_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 60,
  deleteAfterSeconds: 60 * 60,
});

/**
 * `hotel.link`: the search of the page of one hotel with reviews at Booking.com
 * (HotelLinkSearch: a web search of OpenAI, the page chosen by the code) — asked when the hotel is
 * shown to a customer, and at night for the hotels of the recent searches (part 5h). One job per
 * hotel at a time (`exclusive`, `hotelJobKey`), five hotels at once — the hotels of a list are
 * searched side by side while the turn waits (part 5h); no retry — a hotel left `pending` is asked
 * for again when it is shown again; two minutes at most (two requests of 25 s); a finished job
 * goes in an hour.
 */
export const HOTEL_LINK_QUEUE = 'hotel.link';
/** The hotels searched at once: a list has five. */
export const HOTEL_LINK_CONCURRENCY = 5;
/**
 * `list` (stage 10, part 76): set on the jobs put for the hotels of the list, not for a hotel shown
 * to a customer — such a search runs only while the day's AI spend is under half of
 * `ai.dailyBudgetUsd`. Optional: jobs queued before it have none (the budget as before); not part
 * of `hotelJobKey`.
 */
export type HotelLinkJob = HotelJob & { list?: true };
export const hotelLinkQueue: QueueDefinition<HotelLinkJob> = {
  ...defineQueue<HotelLinkJob>(HOTEL_LINK_QUEUE, {
    policy: 'exclusive',
    retryLimit: 0,
    expireInSeconds: 120,
    deleteAfterSeconds: 60 * 60,
  }),
  concurrency: HOTEL_LINK_CONCURRENCY,
};

/**
 * `system.watch` (stage 6, part 2): the alerts of the platform, once a minute — the rules of the
 * map of stage 6 (section 3б) over counts of the database, the disk, the status of the backups and
 * the panel from outside — and the pings of the external monitor. One waits or runs at a time
 * (`exclusive`, SYSTEM_WATCH_KEY); no retry — the next minute is the retry; a minute at most (the
 * reads take milliseconds, the requests out 10 s at most each, side by side).
 */
export const SYSTEM_WATCH_QUEUE = 'system.watch';
export const SYSTEM_WATCH_CRON = '* * * * *';
/** The `singletonKey` of every job of the queue. */
export const SYSTEM_WATCH_KEY = 'system';
export const systemWatchQueue = defineQueue<Record<string, never>>(SYSTEM_WATCH_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 60,
});

/**
 * `deal.sweep` (stage 8, part 2; the spec of the CRM, section 5.1): what AI, the channels and the
 * managers wrote becomes the stages of the deals, once a minute. One waits or runs at a time
 * (`exclusive`, DEAL_SWEEP_KEY); no retry — the next minute is the retry, the job catches up by the
 * facts; a minute at most (it stops itself at 45 s and 500 pieces of work).
 */
export const DEAL_SWEEP_QUEUE = 'deal.sweep';
export const DEAL_SWEEP_CRON = '* * * * *';
/** The `singletonKey` of every job of the queue. */
export const DEAL_SWEEP_KEY = 'deals';
export const dealSweepQueue = defineQueue<Record<string, never>>(DEAL_SWEEP_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 60,
});

/**
 * `kgs.rates` (stage 10, part 59): the som rates of Kompas — every hour at :05 UTC, it reads Kompas
 * only while today's rates (Bishkek) are not taken yet: so once a day, from 00:05 in Bishkek (the
 * night), the next hours retrying a Kompas that did not answer; and at the start of the worker. One
 * waits or runs at a time (`exclusive`, KGS_RATES_KEY); no retry — the next hour is the retry; two
 * minutes at most (three requests of 15 s at most).
 */
export const KGS_RATES_QUEUE = 'kgs.rates';
export const KGS_RATES_CRON = '5 * * * *';
/** The `singletonKey` of every job of the queue. */
export const KGS_RATES_KEY = 'kgs';
export const kgsRatesQueue = defineQueue<Record<string, never>>(KGS_RATES_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 120,
});

/**
 * `booking.photos` (stage 10, part 70; task 12, items 8 and 9): the night of the photos of the
 * hotels of «Отели турфирмы» from their pages at Booking.com (BookingNight) — once a day, 19:00 UTC
 * (01:00 in Bishkek). One waits or runs at a time (`exclusive`, BOOKING_PHOTOS_KEY); no retry — the next
 * night is the retry; it stops itself at 7 hours (BOOKING_NIGHT_LIMIT_MS: the owner, 2026-12-08,
 * «давай сразу все отели» — every hotel due in one night, so it runs through the backup and the
 * catalog syncs), pg-boss takes it back 10 minutes later. A job not confirmed for a minute (heartbeat) is failed at once.
 */
export const BOOKING_PHOTOS_QUEUE = 'booking.photos';
export const BOOKING_PHOTOS_CRON = '0 19 * * *';
/** The `singletonKey` of every job of the queue. */
export const BOOKING_PHOTOS_KEY = 'booking';
export const bookingPhotosQueue = defineQueue<Record<string, never>>(BOOKING_PHOTOS_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 7 * 60 * 60 + 10 * 60,
  // The worker confirms the job every 30 s; one killed hard does not hold the night for 7 hours.
  heartbeatSeconds: 60,
});

/**
 * Every queue the application uses, created by the migration step (`dist/migrate.js`) so that
 * neither role depends on the other having started first. A new queue is added here and nowhere
 * else; the next deployment creates it.
 */
export const APP_QUEUES: readonly QueueDefinition[] = [
  // Failed jobs are kept for inspection, never retried on their own and never dead-lettered again.
  // It comes first: every other queue names it as its dead-letter queue (a foreign key).
  {
    name: DEAD_LETTER_QUEUE,
    options: { retryLimit: 0, retentionSeconds: DEAD_LETTER_RETENTION_SECONDS },
  },
  cleanupQueue,
  catalogSyncQueue,
  catalogSyncAllQueue,
  webhookProcessQueue,
  messageSendQueue,
  mediaFetchQueue,
  mediaTranscribeQueue,
  mediaDescribeQueue,
  whatsappContactsQueue,
  channelWatchdogQueue,
  channelReconcileQueue,
  conversationRefreshQueue,
  aiReplyQueue,
  aiTestTurnQueue,
  aiEvalRunQueue,
  systemWatchQueue,
  dealSweepQueue,
  hotelSyncQueue,
  hotelPageQueue,
  hotelLinkQueue,
  destinationSyncQueue,
  kgsRatesQueue,
  bookingPhotosQueue,
];

export interface ScheduleDefinition {
  queue: string;
  /** Cron expression, evaluated in UTC. */
  cron: string;
  /**
   * The `singletonKey` of every job the schedule creates: the same key as a job put in the queue
   * by the code, so the queue's policy counts both as one.
   */
  key?: string;
}

/**
 * Recurring jobs. The worker writes them into pg-boss's schedule table at start (an upsert, so
 * every worker may do it); pg-boss then creates a job per occurrence.
 */
export const APP_SCHEDULES: readonly ScheduleDefinition[] = [
  { queue: CLEANUP_QUEUE, cron: CLEANUP_CRON },
  { queue: CATALOG_SYNC_ALL_QUEUE, cron: CATALOG_SYNC_CRON },
  { queue: WHATSAPP_CONTACTS_QUEUE, cron: WHATSAPP_CONTACTS_CRON, key: WHATSAPP_CONTACTS_KEY },
  { queue: CHANNEL_WATCHDOG_QUEUE, cron: CHANNEL_WATCHDOG_CRON, key: CHANNEL_JOB_KEY },
  { queue: SYSTEM_WATCH_QUEUE, cron: SYSTEM_WATCH_CRON, key: SYSTEM_WATCH_KEY },
  { queue: DEAL_SWEEP_QUEUE, cron: DEAL_SWEEP_CRON, key: DEAL_SWEEP_KEY },
  { queue: HOTEL_SYNC_QUEUE, cron: HOTEL_SYNC_CRON, key: HOTEL_SYNC_KEY },
  { queue: DESTINATION_SYNC_QUEUE, cron: DESTINATION_SYNC_CRON, key: DESTINATION_SYNC_KEY },
  { queue: KGS_RATES_QUEUE, cron: KGS_RATES_CRON, key: KGS_RATES_KEY },
  { queue: BOOKING_PHOTOS_QUEUE, cron: BOOKING_PHOTOS_CRON, key: BOOKING_PHOTOS_KEY },
];

export function queueByName(name: string): QueueDefinition | undefined {
  return APP_QUEUES.find((queue) => queue.name === name);
}
