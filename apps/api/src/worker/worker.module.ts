import { type DynamicModule, Module } from '@nestjs/common';
import type { DestinationStream } from 'pino';
import { AiTurnModule } from '../ai/ai-turn.module.js';
import type { ModelClient } from '../ai/model-client.js';
import { CatalogJobs } from '../catalog/catalog-jobs.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ChannelEventProcessor } from '../channels/channel-event-processor.js';
import type { ChannelGateway } from '../channels/channel-gateway.js';
import { ChannelsWorkerModule } from '../channels/channels-worker.module.js';
import { MediaFetcher } from '../channels/media-fetcher.js';
import { MessageSender } from '../channels/message-sender.js';
import { ConversationRefresher } from '../channels/whatsapp/conversation-refresh.js';
import { WhatsAppContactsSync } from '../channels/whatsapp/whatsapp-contacts-sync.js';
import { WhatsAppReconciler } from '../channels/whatsapp/whatsapp-reconcile.js';
import { WhatsAppWatchdog } from '../channels/whatsapp/whatsapp-watchdog.js';
import type { AppConfig } from '../config/config.js';
import { ConfigModule } from '../config/config.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { DatabaseModule } from '../db/database.module.js';
import { loggerModule } from '../logging/logger.js';
import { QUEUE_POLL_SECONDS } from '../queue/pg-boss.js';
import { QueueModule } from '../queue/queue.module.js';
import {
  catalogSyncAllQueue,
  catalogSyncQueue,
  channelReconcileQueue,
  channelWatchdogQueue,
  cleanupQueue,
  conversationRefreshQueue,
  mediaFetchQueue,
  messageSendQueue,
  webhookProcessQueue,
  whatsappContactsQueue,
} from '../queue/queues.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { CleanupService } from './cleanup.service.js';
import { HeartbeatService } from './heartbeat.service.js';
import {
  isLastAttempt,
  JOB_HANDLERS,
  JOB_RUNNER_OPTIONS,
  type JobHandler,
  jobHandler,
  JobRunner,
} from './job-runner.js';

export interface WorkerModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
  /** Handlers a test adds to the application's own. */
  extraJobHandlers?: readonly JobHandler[];
  /** Between polls of an idle queue, in seconds; tests shorten it. */
  queuePollSeconds?: number;
  /** The channels' gateways instead of WAHA's (none while it is not configured): tests' own. */
  channelGateways?: readonly ChannelGateway[];
  /** The model instead of OpenAI's: tests' own (ScriptedModelClient). */
  modelClient?: ModelClient;
}

/** The services behind the channels' jobs. */
interface ChannelWork {
  events: ChannelEventProcessor;
  media: MediaFetcher;
  sender: MessageSender;
  contacts: WhatsAppContactsSync;
  watchdog: WhatsAppWatchdog;
  reconcile: WhatsAppReconciler;
  refresher: ConversationRefresher;
}

/** A time a job carries (ISO 8601); undefined for none, or one that is not a time. */
function dateOf(value: string | undefined): Date | undefined {
  if (value === undefined) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** The handlers every worker runs. Later parts add theirs here. */
function appJobHandlers(
  cleanup: CleanupService,
  catalog: CatalogJobs,
  channels: ChannelWork,
): JobHandler[] {
  return [
    jobHandler(cleanupQueue, async () => {
      await cleanup.run();
    }),
    jobHandler(catalogSyncQueue, (job) => catalog.runSync(job)),
    jobHandler(catalogSyncAllQueue, async () => {
      await catalog.requestAll();
    }),
    jobHandler(webhookProcessQueue, (job) =>
      channels.events.process(job.data.eventId, isLastAttempt(job)),
    ),
    jobHandler(mediaFetchQueue, (job) => channels.media.fetch(job.data, isLastAttempt(job))),
    jobHandler(messageSendQueue, (job) =>
      channels.sender.send(
        job.data.messageId,
        isLastAttempt(job),
        job.data.guard === true,
        dateOf(job.data.typingSince),
      ),
    ),
    jobHandler(whatsappContactsQueue, () => channels.contacts.run()),
    jobHandler(channelWatchdogQueue, () => channels.watchdog.run()),
    jobHandler(channelReconcileQueue, () => channels.reconcile.run()),
    // Its counts are the job's output: the panel reads them (stage 3, part 4c).
    jobHandler(conversationRefreshQueue, (job) =>
      channels.refresher.refresh(job.data, new Date(), job.signal),
    ),
  ];
}

/** Root module of the worker role: background jobs. No controllers, no HTTP. */
@Module({})
export class WorkerModule {
  static forRoot(config: AppConfig, options: WorkerModuleOptions = {}): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        ConfigModule.forRoot(config),
        loggerModule(config, options.logDestination),
        // QueueModule must stay after DatabaseModule, so it shuts down before the pool closes.
        DatabaseModule.forRoot('amin-worker'),
        QueueModule.forRoot('worker'),
        SettingsModule,
        SuppliersModule,
        CatalogModule,
        ConversationsModule,
        ChannelsWorkerModule.forRoot(options.channelGateways),
        // The AI's turn (stage 4): the job ai.reply that runs it comes in part 4.
        AiTurnModule.forRoot(
          options.modelClient === undefined ? {} : { modelClient: options.modelClient },
        ),
      ],
      providers: [
        HeartbeatService,
        CleanupService,
        {
          provide: JOB_HANDLERS,
          inject: [
            CleanupService,
            CatalogJobs,
            ChannelEventProcessor,
            MediaFetcher,
            MessageSender,
            WhatsAppContactsSync,
            WhatsAppWatchdog,
            WhatsAppReconciler,
            ConversationRefresher,
          ],
          useFactory: (
            cleanup: CleanupService,
            catalog: CatalogJobs,
            events: ChannelEventProcessor,
            media: MediaFetcher,
            sender: MessageSender,
            contacts: WhatsAppContactsSync,
            watchdog: WhatsAppWatchdog,
            reconcile: WhatsAppReconciler,
            refresher: ConversationRefresher,
          ): JobHandler[] => [
            ...appJobHandlers(cleanup, catalog, {
              events,
              media,
              sender,
              contacts,
              watchdog,
              reconcile,
              refresher,
            }),
            ...(options.extraJobHandlers ?? []),
          ],
        },
        {
          provide: JOB_RUNNER_OPTIONS,
          useValue: { queuePollSeconds: options.queuePollSeconds ?? QUEUE_POLL_SECONDS },
        },
        JobRunner,
      ],
    };
  }
}
