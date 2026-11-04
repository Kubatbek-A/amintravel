import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { DestinationCalendar } from './destination-calendar.js';

/**
 * What the directions sell and when (stage 6, part 5k): the worker's night read
 * (`destination.sync`) and the AI's tool `suggest_destinations` (AiTurnModule) share it.
 */
@Module({
  imports: [SuppliersModule],
  providers: [DestinationCalendar],
  exports: [DestinationCalendar],
})
export class DestinationsModule {}
