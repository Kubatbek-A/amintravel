import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { QueueService } from '../queue/queue.module.js';
import { KGS_RATES_KEY, kgsRatesQueue } from '../queue/queues.js';

/**
 * At the start of the worker — after a release or a restart — the job `kgs.rates` is put in the
 * queue at once (stage 10, part 59: «после выкладки и после перезапуска — сразу, если сегодняшнего
 * курса ещё нет»); the job itself reads Kompas only when today's rates are not taken. Not in the
 * tests: they share one database and Kompas is not there.
 */
@Injectable()
export class KgsRateStart implements OnApplicationBootstrap {
  constructor(
    private readonly queue: QueueService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @InjectPinoLogger(KgsRateStart.name) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.NODE_ENV === 'test') return;
    try {
      await this.queue.enqueue(kgsRatesQueue, {}, { singletonKey: KGS_RATES_KEY });
    } catch (error) {
      this.logger.warn({ err: error }, 'kgs rates not queued at start; the schedule will run them');
    }
  }
}
