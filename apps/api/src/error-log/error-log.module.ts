import { Module } from '@nestjs/common';
import { DeadLetterJobs } from '../queue/dead-letter-jobs.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { DeliveryFailures } from './delivery-failures.js';
import { ErrorLogController } from './error-log.controller.js';

/**
 * The «Ошибки» section, for administrators: web only. The supplier error log is written by both
 * processes (SuppliersModule); the dead-letter queue is pg-boss's, read through the web's boss,
 * which never starts but reads and moves jobs like any client; the failures of message delivery
 * are read from the messages themselves.
 */
@Module({
  imports: [SuppliersModule],
  controllers: [ErrorLogController],
  providers: [DeadLetterJobs, DeliveryFailures],
})
export class ErrorLogModule {}
