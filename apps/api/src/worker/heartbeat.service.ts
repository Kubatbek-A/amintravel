import {
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';

/**
 * Proof of life for the worker process. The interval is also what keeps the process
 * running: the worker opens no port, so without an active timer Node.js would exit.
 */
@Injectable()
export class HeartbeatService implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private beats = 0;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(HeartbeatService.name) private readonly logger: PinoLogger,
  ) {}

  /** Number of heartbeats since start. */
  get beatCount(): number {
    return this.beats;
  }

  onApplicationBootstrap(): void {
    this.logger.info({ heartbeatMs: this.config.WORKER_HEARTBEAT_MS }, 'worker started');
    this.timer = setInterval(() => {
      this.beats += 1;
      this.logger.debug({ beats: this.beats }, 'heartbeat');
    }, this.config.WORKER_HEARTBEAT_MS);
  }

  onApplicationShutdown(signal?: string): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.logger.info({ signal, beats: this.beats }, 'worker stopped');
  }
}
