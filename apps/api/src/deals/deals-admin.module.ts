import { Module } from '@nestjs/common';
import { AnalyticsController } from '../analytics/analytics.controller.js';
import { AnalyticsReader } from '../analytics/analytics-reader.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { CustomerHolders } from '../customers/customer-holders.js';
import { FollowUpsController } from '../follow-ups/follow-ups.controller.js';
import { FollowUpsReader } from '../follow-ups/follow-ups-reader.js';
import { FollowUpsStore } from '../follow-ups/follow-ups-store.js';
import { CrmController } from './crm.controller.js';
import { CrmReader } from './crm-reader.js';
import { DealCardReader } from './deal-card-reader.js';
import { DealFiltersController } from './deal-filters.controller.js';
import { DealFiltersStore } from './deal-filters-store.js';
import { DealNotesController } from './deal-notes.controller.js';
import { DealsController } from './deals.controller.js';
import { DealsReader } from './deals-reader.js';
import { DealsStore } from './deals-store.js';
import { TodayController } from './today.controller.js';
import { TodayReader } from './today-reader.js';
import { AiIdleSource } from './today-sources/ai-idle.source.js';
import { AiQuestionSource } from './today-sources/ai-question.source.js';
import { CustomerWaitingSource } from './today-sources/customer-waiting.source.js';
import { DealStuckSource } from './today-sources/deal-stuck.source.js';
import { FailedReplySource } from './today-sources/failed-reply.source.js';
import { HandedOverSource } from './today-sources/handed-over.source.js';
import { PaymentDueSource } from './today-sources/payment-due.source.js';
import { ReminderSource } from './today-sources/reminder.source.js';
import { TODAY_SOURCES, type TodaySource } from './today-sources/today-source.js';

/** A new source of «Сегодня» — one line here, and a value in TODAY_KINDS. */
const TODAY_SOURCE_CLASSES = [
  CustomerWaitingSource,
  AiIdleSource,
  // Stage 10, part 90: a question the sources did not answer, the AI going on.
  AiQuestionSource,
  FailedReplySource,
  HandedOverSource,
  ReminderSource,
  DealStuckSource,
  PaymentDueSource,
];

/**
 * The «Сделки» section (stage 8), in the web role only: the reading and the writing of the deals,
 * the notes and the saved filters. The job `deal.sweep` lives in the worker. The database comes
 * from its global module. «Аналитика» (stage 10, part 105) is here too: it reads the queue.
 */
@Module({
  imports: [ConversationsModule],
  controllers: [
    DealsController,
    DealNotesController,
    DealFiltersController,
    TodayController,
    CrmController,
    AnalyticsController,
    // Stage 10, part 107: the calendar of the follow-ups.
    FollowUpsController,
  ],
  providers: [
    AnalyticsReader,
    FollowUpsReader,
    FollowUpsStore,
    DealsReader,
    DealCardReader,
    DealsStore,
    DealFiltersStore,
    TodayReader,
    CrmReader,
    // The list «Без ответственного» of the CRM page: the same reader as `GET /customers/unheld`.
    CustomerHolders,
    ...TODAY_SOURCE_CLASSES,
    {
      provide: TODAY_SOURCES,
      useFactory: (...sources: TodaySource[]) => sources,
      inject: TODAY_SOURCE_CLASSES,
    },
  ],
})
export class DealsAdminModule {}
