import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { HotelMatches } from './hotel-matches.js';

/**
 * The hotels across the suppliers (stage 6, part 5c): the pairs of hotels (HotelMatches). The
 * search and the descriptions of hotels read them (SearchCoreModule imports this module: web and
 * worker alike); the worker runs the matching (`hotel.sync`).
 */
@Module({
  imports: [SuppliersModule],
  providers: [HotelMatches],
  exports: [HotelMatches],
})
export class HotelsModule {}
