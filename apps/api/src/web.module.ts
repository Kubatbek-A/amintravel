import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { DestinationStream } from 'pino';
import { AiAdminModule } from './ai/ai-admin.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { ChannelsWebModule } from './channels/channels-web.module.js';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { ConversationsAdminModule } from './conversations/conversations-admin.module.js';
import { ConversationsModule } from './conversations/conversations.module.js';
import { CustomersAdminModule } from './customers/customers-admin.module.js';
import { DatabaseModule } from './db/database.module.js';
import { DealsAdminModule } from './deals/deals-admin.module.js';
import { ErrorLogModule } from './error-log/error-log.module.js';
import { ExcursionsAdminModule } from './excursions/excursions-admin.module.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { AllExceptionsFilter } from './http/all-exceptions.filter.js';
import { KnowledgeAdminModule } from './knowledge/knowledge-admin.module.js';
import { KgsRatesAdminModule } from './kgs-rates/kgs-rates.controller.js';
import { PriorityHotelsAdminModule } from './priority-hotels/priority-hotels-admin.module.js';
import { LeadsAdminModule } from './leads/leads-admin.module.js';
import { loggerModule } from './logging/logger.js';
import { ManagersModule } from './managers/managers.module.js';
import { PrivacyModule } from './privacy/privacy.module.js';
import { QueueModule } from './queue/queue.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { SearchModule } from './search/search.module.js';
import { SettingsAdminModule } from './settings/settings-admin.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SuppliersAdminModule } from './suppliers/suppliers-admin.module.js';
import { SuppliersModule } from './suppliers/suppliers.module.js';

export interface WebModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
}

/** Root module of the web role: the HTTP API and the WebSocket of the admin panel. */
@Module({})
export class WebModule {
  static forRoot(config: AppConfig, options: WebModuleOptions = {}): DynamicModule {
    return {
      module: WebModule,
      imports: [
        ConfigModule.forRoot(config),
        loggerModule(config, options.logDestination),
        // QueueModule must stay after DatabaseModule, so it shuts down before the pool closes.
        DatabaseModule.forRoot('amin-web'),
        QueueModule.forRoot('web'),
        SettingsModule,
        AuthModule,
        ManagersModule,
        SettingsAdminModule,
        SuppliersModule,
        // The som rates of Kompas (stage 10, part 59): the block «Курс сома».
        KgsRatesAdminModule,
        CatalogModule,
        SuppliersAdminModule,
        SearchModule,
        ErrorLogModule,
        ConversationsModule,
        ChannelsWebModule,
        ConversationsAdminModule,
        RealtimeModule,
        AiAdminModule,
        KnowledgeAdminModule,
        PriorityHotelsAdminModule,
        // The agency's excursion tours (stage 10, part 97).
        ExcursionsAdminModule,
        LeadsAdminModule,
        DealsAdminModule,
        CustomersAdminModule,
        // The page of the privacy policy (stage 6, part 4): public, outside `/api`.
        PrivacyModule,
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
