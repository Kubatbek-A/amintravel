import { writeFile } from 'node:fs/promises';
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
 * When `WORKER_HEARTBEAT_FILE` is set, the start and every beat rewrite that file with the current
 * time, so a container health check can tell a live worker from a stuck one by the file's
 * modification time (not its content: a reader may catch the file mid-write). It proves the
 * process's event loop runs — not that the database answers or jobs are being taken.
 */
@Injectable()
export class HeartbeatService implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private beats = 0;
  private fileErrorLogged = false;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(HeartbeatService.name) private readonly logger: PinoLogger,
  ) {}

  /** Number of heartbeats since start. */
  get beatCount(): number {
    return this.beats;
  }

  onApplicationBootstrap(): void {
    this.logger.info(
      { heartbeatMs: this.config.WORKER_HEARTBEAT_MS, file: this.config.WORKER_HEARTBEAT_FILE },
      'worker started',
    );
    // At once, then on every beat: the health check need not wait a whole interval after start.
    this.touchFile();
    this.timer = setInterval(() => {
      this.beats += 1;
      this.logger.debug({ beats: this.beats }, 'heartbeat');
      this.touchFile();
    }, this.config.WORKER_HEARTBEAT_MS);
  }

  onApplicationShutdown(signal?: string): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.logger.info({ signal, beats: this.beats }, 'worker stopped');
  }

  /** Fire-and-forget: a slow disk must not hold the timer, and one failure is reported once. */
  private touchFile(): void {
    const file = this.config.WORKER_HEARTBEAT_FILE;
    if (file === undefined) return;
    writeFile(file, new Date().toISOString()).catch((error: unknown) => {
      if (this.fileErrorLogged) return;
      this.fileErrorLogged = true;
      this.logger.warn({ err: error }, 'heartbeat file not written');
    });
  }
}
