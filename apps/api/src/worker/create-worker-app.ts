import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';
import { WorkerModule, type WorkerModuleOptions } from './worker.module.js';

/** Starts the worker role: the same codebase and logger as the web role, without HTTP. */
export async function createWorkerApp(
  config: AppConfig,
  options: WorkerModuleOptions = {},
): Promise<INestApplicationContext> {
  const app = await NestFactory.createApplicationContext(WorkerModule.forRoot(config, options), {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  return app;
}
