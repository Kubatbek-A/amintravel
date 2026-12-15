import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { SettingsService } from '../settings/settings.service.js';

/** The output of a nightly job of the suppliers that did nothing: the nightly syncs are off. */
export interface NightlySyncsOff {
  skipped: 'nightly_syncs_off';
}

/** Where it writes its line. PinoLogger fits it. */
export interface NightlySyncsLogger {
  info(fields: Record<string, unknown>, message: string): void;
}

/**
 * The nightly jobs that ask the suppliers (stage 10, part 108 — the owner, 2026-12-15: «Выключи
 * ночные синхронизации с поставщиками»): `catalog.sync-all` and `destination.sync` do their work
 * only while `suppliers.nightlySync` is on; off — a line of the log, nothing asked, the job done.
 * Their schedules stay in pg-boss (a schedule taken off APP_SCHEDULES stays in its table): the
 * setting is read when the job runs. `hotel.sync` reads it itself (HotelJobs): its searches at
 * Booking.com go on. A sync of a catalog asked in «Поставщики» (`catalog.sync`) is not one of them.
 */
@Injectable()
export class NightlySupplierSyncs {
  constructor(
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(NightlySupplierSyncs.name) private readonly logger: NightlySyncsLogger,
  ) {}

  /** `work` while the nightly syncs are on, its output the job's; off — nothing but a line. */
  async run<T>(queue: string, work: () => Promise<T>): Promise<T | NightlySyncsOff> {
    if (await this.settings.get('suppliers.nightlySync')) return work();
    this.logger.info({ queue }, `${queue} skipped: nightly syncs are off`);
    return { skipped: 'nightly_syncs_off' };
  }
}
