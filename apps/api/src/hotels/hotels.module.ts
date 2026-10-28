import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { HotelLinks } from './hotel-links.js';
import { HotelMatches } from './hotel-matches.js';
import { KOMPAS_PAGES_DEFAULTS, KOMPAS_PAGES_OPTIONS, KompasPages } from './kompas-pages.js';

/**
 * The hotels across the suppliers (stage 6, part 5c): the pairs of hotels (HotelMatches), the
 * pages of the hotels at Kompas (KompasPages) and the links for the customer (HotelLinks). The search and the descriptions of hotels read
 * them (SearchCoreModule imports this module: web and worker alike); only the worker reads a page
 * (HotelDetails, mode `read`; the job `hotel.page`) and runs the matching (`hotel.sync`).
 */
@Module({
  imports: [SuppliersModule],
  providers: [
    HotelMatches,
    { provide: KOMPAS_PAGES_OPTIONS, useValue: KOMPAS_PAGES_DEFAULTS },
    KompasPages,
    HotelLinks,
  ],
  exports: [HotelMatches, KompasPages, HotelLinks],
})
export class HotelsModule {}
