import { Module } from '@nestjs/common';
import { SettingsAdmin } from './settings-admin.service.js';
import { SettingsController } from './settings.controller.js';

/**
 * The «Настройки» section, for administrators: web only. The store comes from SettingsModule,
 * which both processes have.
 */
@Module({
  controllers: [SettingsController],
  providers: [SettingsAdmin],
})
export class SettingsAdminModule {}
