import { type DynamicModule, Module } from '@nestjs/common';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { HealthController } from './health/health.controller.js';

/** Root module of the web role: the HTTP API. */
@Module({})
export class WebModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: WebModule,
      imports: [ConfigModule.forRoot(config)],
      controllers: [HealthController],
    };
  }
}
