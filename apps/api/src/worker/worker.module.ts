import { type DynamicModule, Module } from '@nestjs/common';
import type { DestinationStream } from 'pino';
import { AiReplies } from '../ai/ai-replies.js';
import { AiTurnModule } from '../ai/ai-turn.module.js';
import { AiTurns } from '../ai/ai-turns.js';
import { AiModule } from '../ai/ai.module.js';
import { TestChatRunner } from '../ai/test-chat/test-chat-runner.js';
import { EvalRunRunner } from '../ai/eval/eval-run-runner.js';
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
import { APP_CONFIG, ConfigModule } from '../config/config.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { HotelJobs } from '../hotels/hotel-jobs.js';
import { HotelSync } from '../hotels/hotel-sync.js';
import { HotelsModule } from '../hotels/hotels.module.js';
import { DatabaseModule } from '../db/database.module.js';
import { KgsRateStart } from '../kgs-rates/kgs-rate-start.js';
import { KgsRateUpdater } from '../kgs-rates/kgs-rate-updater.js';
import { KgsRatesModule } from '../kgs-rates/kgs-rates.module.js';
import { DealSweep } from '../deals/deal-sweep.service.js';
import { FollowUpSweep } from '../follow-ups/follow-up-sweep.js';
import { DestinationCalendar } from '../destinations/destination-calendar.js';
import { DestinationsModule } from '../destinations/destinations.module.js';
import { loggerModule } from '../logging/logger.js';
import { OpenAiSpeechToText } from '../media/openai-speech-to-text.js';
import { PhotoDescriber } from '../media/photo-describer.js';
import {
  BOOKING_BROWSER_CONNECT,
  type BookingBrowserConnect,
  playwrightBookingBrowser,
} from '../priority-hotels/booking-browser.js';
import {
  BOOKING_NIGHT_OPTIONS,
  BookingNight,
  type BookingNightOptions,
  DEFAULT_BOOKING_NIGHT_OPTIONS,
} from '../priority-hotels/booking-night.js';
import { BookingLinkHotels } from '../priority-hotels/booking-link-hotels.js';
import { BookingPhotoHotels } from '../priority-hotels/booking-photo-hotels.js';
import { BookingPhotoNights } from '../priority-hotels/booking-photo-nights.js';
import { BookingPhotoStart } from '../priority-hotels/booking-photo-start.js';
import { BookingPhotosIngest } from '../priority-hotels/booking-photos-ingest.js';
import {
  HOTEL_PHOTO_LABELER,
  OpenAiHotelPhotoLabeler,
} from '../priority-hotels/hotel-photo-labeler.js';
import { NoKeySpeechToText, SPEECH_TO_TEXT, type SpeechToText } from '../media/speech-to-text.js';
import { VoiceTranscriber } from '../media/voice-transcriber.js';
import { QUEUE_POLL_SECONDS } from '../queue/pg-boss.js';
import { QueueModule } from '../queue/queue.module.js';
import { SearchCoreModule } from '../search/search-core.module.js';
import {
  aiEvalRunQueue,
  aiReplyQueue,
  aiTestTurnQueue,
  bookingPhotosQueue,
  catalogSyncAllQueue,
  catalogSyncQueue,
  channelReconcileQueue,
  channelWatchdogQueue,
  cleanupQueue,
  conversationRefreshQueue,
  dealSweepQueue,
  destinationSyncQueue,
  hotelLinkQueue,
  hotelPageQueue,
  hotelSyncQueue,
  kgsRatesQueue,
  mediaDescribeQueue,
  mediaFetchQueue,
  mediaTranscribeQueue,
  messageSendQueue,
  systemWatchQueue,
  webhookProcessQueue,
  whatsappContactsQueue,
} from '../queue/queues.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { MonitorPinger } from '../system/monitor-pinger.js';
import { SystemAlertsStore } from '../system/system-alerts-store.js';
import { SystemReadings } from '../system/system-readings.js';
import { SystemWatch } from '../system/system-watch.js';
import {
  SYSTEM_WATCH_OPTIONS,
  type SystemWatchOptions,
  systemWatchOptions,
} from '../system/system-watch-options.js';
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
import { NightlySupplierSyncs } from './nightly-supplier-syncs.js';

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
  /** The recognition of speech instead of OpenAI's: tests' own (ScriptedSpeechToText). */
  speechToText?: SpeechToText;
  /** What the alerts of the platform watch, over the configuration's: tests' own addresses. */
  systemWatch?: Partial<SystemWatchOptions>;
  /**
   * Whether the job `deal.sweep` does its work. By default everywhere but in tests: every worker
   * test file shares one database, and a sweep would open deals on its rows and hold them against
   * its cleanup. The test of the job itself has a database of its own and turns it on.
   */
  dealSweep?: boolean;
  /**
   * The browser of the night of Booking.com instead of the one at BOOKING_BROWSER_WS, and its pause
   * and time: tests' own.
   */
  bookingBrowser?: BookingBrowserConnect | null;
  bookingNight?: Partial<BookingNightOptions>;
}

/** The services behind the channels' jobs and the AI's. */
interface ChannelWork {
  events: ChannelEventProcessor;
  media: MediaFetcher;
  sender: MessageSender;
  contacts: WhatsAppContactsSync;
  watchdog: WhatsAppWatchdog;
  reconcile: WhatsAppReconciler;
  refresher: ConversationRefresher;
  replies: AiReplies;
  voice: VoiceTranscriber;
  photos: PhotoDescriber;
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
  system: SystemWatch,
  testChat: TestChatRunner,
  evalRuns: EvalRunRunner,
  hotels: HotelJobs,
  destinations: DestinationCalendar,
  sweep: DealSweep,
  sweepEnabled: boolean,
  kgsRates: KgsRateUpdater,
  bookingNight: BookingNight,
  followUpSweep: FollowUpSweep,
  nightly: NightlySupplierSyncs,
): JobHandler[] {
  return [
    jobHandler(cleanupQueue, async () => {
      await cleanup.run();
    }),
    jobHandler(catalogSyncQueue, (job) => catalog.runSync(job)),
    // Stage 10, part 108: the nightly jobs that ask the suppliers run while `suppliers.nightlySync`
    // is on (NightlySupplierSyncs); a sync asked in «Поставщики» (`catalog.sync` above) always.
    jobHandler(catalogSyncAllQueue, () =>
      nightly.run(catalogSyncAllQueue.name, () => catalog.requestAll()),
    ),
    jobHandler(webhookProcessQueue, (job) =>
      channels.events.process(job.data.eventId, isLastAttempt(job)),
    ),
    jobHandler(mediaFetchQueue, (job) => channels.media.fetch(job.data, isLastAttempt(job))),
    // The transcript of a voice message (stage 5, part 4); its outcome (a code) is the job's output.
    jobHandler(mediaTranscribeQueue, (job) =>
      channels.voice.transcribe(job.data.attachmentId, isLastAttempt(job), job.signal),
    ),
    // The description of a photo (stage 5, part 5); its outcome is the job's output too.
    jobHandler(mediaDescribeQueue, (job) =>
      channels.photos.describe(job.data.attachmentId, isLastAttempt(job), job.signal),
    ),
    jobHandler(messageSendQueue, (job) =>
      channels.sender.send(
        job.data.messageId,
        isLastAttempt(job),
        job.data.guard === true,
        dateOf(job.data.typingSince),
        job.data.rateLimitWaits ?? 0,
        job.data.listPart === true,
      ),
    ),
    jobHandler(whatsappContactsQueue, () => channels.contacts.run()),
    jobHandler(channelWatchdogQueue, () => channels.watchdog.run()),
    jobHandler(channelReconcileQueue, () => channels.reconcile.run()),
    // Its counts are the job's output: the panel reads them (stage 3, part 4c).
    jobHandler(conversationRefreshQueue, (job) =>
      channels.refresher.refresh(job.data, new Date(), job.signal),
    ),
    // The AI's turn (stage 4, part 4); its outcome (a code) is the job's output.
    jobHandler(aiReplyQueue, (job) => channels.replies.reply(job.data.conversationId, job.signal)),
    // The alerts of the platform (stage 6, part 2); the counts of the run are the job's output.
    jobHandler(systemWatchQueue, () => system.run()),
    // The stages of the deals (stage 8, part 2); the counts of the run are the job's output.
    // Stage 10, part 107: after the deals, the follow-ups the code keeps (FollowUpSweep).
    jobHandler(dealSweepQueue, async (job) =>
      sweepEnabled
        ? { ...(await sweep.run({ signal: job.signal })), followUps: await followUpSweep.run() }
        : { skipped: true },
    ),
    // A turn of the test chat of the «AI» section (stage 6, part 5b); its outcome is the job's output.
    jobHandler(aiTestTurnQueue, (job) => testChat.run(job.data.turnId, job.signal)),
    // A run of the check from the panel (stage 10, part 10); its outcome is the job's output.
    jobHandler(aiEvalRunQueue, (job) => evalRuns.run(job.data.runId, job.signal)),
    // The page of a hotel at Kompas (stage 6, part 5c); its status is the job's output.
    jobHandler(hotelPageQueue, (job) => hotels.readPage(job.data)),
    // The search of the link of a hotel at Booking.com (stage 6, part 5c); its outcome is the output.
    jobHandler(hotelLinkQueue, (job) => hotels.searchLink(job.data, job.signal)),
    // The daily sync of the hotels (stage 6, part 5c); its counts are the job's output. Kompas is
    // asked only while the nightly syncs are on (stage 10, part 108: HotelJobs).
    jobHandler(hotelSyncQueue, (job) => hotels.sync(job.signal)),
    // The tours and days of departure of the directions (stage 6, part 5k); its counts are the output.
    jobHandler(destinationSyncQueue, (job) =>
      nightly.run(destinationSyncQueue.name, () => destinations.sync(job.signal)),
    ),
    // The som rates of Kompas (stage 10, part 59); the outcome is the job's output.
    jobHandler(kgsRatesQueue, (job) => kgsRates.daily(new Date(), job.signal)),
    // The night of the photos of Booking.com (stage 10, part 70); its numbers are the job's output.
    jobHandler(bookingPhotosQueue, (job) => bookingNight.run(job.signal)),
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
        // The AI's turn (stage 4), run by the job ai.reply (part 4).
        AiModule,
        AiTurnModule.forRoot(
          options.modelClient === undefined ? {} : { modelClient: options.modelClient },
        ),
        // The hotels across the suppliers (stage 6, part 5c): the pages, the pairs, the links.
        SearchCoreModule,
        HotelsModule,
        // What the directions sell and when (stage 6, part 5k): the night's read.
        DestinationsModule,
        // The som rates of Kompas (stage 10, part 59).
        KgsRatesModule,
      ],
      providers: [
        HeartbeatService,
        CleanupService,
        AiTurns,
        AiReplies,
        {
          // The recognition of speech (stage 5, part 4): the worker's alone, with the key of OpenAI.
          provide: SPEECH_TO_TEXT,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): SpeechToText =>
            options.speechToText ??
            (config.OPENAI_API_KEY === undefined
              ? new NoKeySpeechToText()
              : new OpenAiSpeechToText({ apiKey: config.OPENAI_API_KEY })),
        },
        VoiceTranscriber,
        // The description of photos (stage 5, part 5): the worker's model, with the key of OpenAI.
        PhotoDescriber,
        // The photos of the hotels of the list from Booking.com (stage 10, part 69): what the night
        // of part 70 reads and takes in; the model looks at a photo without a caption.
        OpenAiHotelPhotoLabeler,
        { provide: HOTEL_PHOTO_LABELER, useExisting: OpenAiHotelPhotoLabeler },
        BookingPhotoHotels,
        BookingPhotosIngest,
        // The searches of the pages at Booking.com of the hotels of the list (stage 10, part 76): at
        // night (HotelJobs.sync) and at the start of the worker (BookingPhotoStart).
        BookingLinkHotels,
        // The night that reads the pages (stage 10, part 70): the browser at BOOKING_BROWSER_WS (none:
        // the night reads nothing), the nights and their numbers.
        {
          provide: BOOKING_BROWSER_CONNECT,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): BookingBrowserConnect | null =>
            options.bookingBrowser !== undefined
              ? options.bookingBrowser
              : config.BOOKING_BROWSER_WS === undefined
                ? null
                : playwrightBookingBrowser(config.BOOKING_BROWSER_WS),
        },
        {
          provide: BOOKING_NIGHT_OPTIONS,
          useValue: { ...DEFAULT_BOOKING_NIGHT_OPTIONS, ...options.bookingNight },
        },
        BookingPhotoNights,
        BookingNight,
        // The first reading at the start of the worker while no night has opened a page (part 72).
        BookingPhotoStart,
        {
          // The alerts of the platform (stage 6, part 2): what is watched here, by the configuration.
          provide: SYSTEM_WATCH_OPTIONS,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): SystemWatchOptions => ({
            ...systemWatchOptions(config),
            ...options.systemWatch,
          }),
        },
        SystemReadings,
        SystemAlertsStore,
        MonitorPinger,
        SystemWatch,
        DealSweep,
        FollowUpSweep,
        HotelSync,
        HotelJobs,
        KgsRateStart,
        // The nightly jobs of the suppliers, while `suppliers.nightlySync` is on (stage 10, part 108).
        NightlySupplierSyncs,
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
            AiReplies,
            VoiceTranscriber,
            PhotoDescriber,
            SystemWatch,
            TestChatRunner,
            EvalRunRunner,
            HotelJobs,
            DestinationCalendar,
            DealSweep,
            KgsRateUpdater,
            BookingNight,
            FollowUpSweep,
            NightlySupplierSyncs,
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
            replies: AiReplies,
            voice: VoiceTranscriber,
            photos: PhotoDescriber,
            system: SystemWatch,
            testChat: TestChatRunner,
            evalRuns: EvalRunRunner,
            hotels: HotelJobs,
            destinations: DestinationCalendar,
            sweep: DealSweep,
            kgsRates: KgsRateUpdater,
            bookingNight: BookingNight,
            followUpSweep: FollowUpSweep,
            nightly: NightlySupplierSyncs,
          ): JobHandler[] => [
            ...appJobHandlers(
              cleanup,
              catalog,
              {
                events,
                media,
                sender,
                contacts,
                watchdog,
                reconcile,
                refresher,
                replies,
                voice,
                photos,
              },
              system,
              testChat,
              evalRuns,
              hotels,
              destinations,
              sweep,
              options.dealSweep ?? config.NODE_ENV !== 'test',
              kgsRates,
              bookingNight,
              followUpSweep,
              nightly,
            ),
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
