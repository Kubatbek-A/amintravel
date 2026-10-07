import { Global, Module } from '@nestjs/common';
import { SettingsStore } from './settings-store.js';
import { SettingsService } from './settings.service.js';

/**
 * The settings for every module of the process, web and worker alike (global, like the database):
 * one SettingsService per process, so its cache is shared by everything that reads a setting.
 */
@Global()
@Module({
  providers: [SettingsStore, SettingsService],
  exports: [SettingsStore, SettingsService],
})
export class SettingsModule {}
