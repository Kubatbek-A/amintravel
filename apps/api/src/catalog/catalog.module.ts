import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { CatalogJobs } from './catalog-jobs.js';
import { CatalogStore } from './catalog-store.js';
import { CatalogSync } from './catalog-sync.js';

/**
 * The suppliers' catalogs: the sync (worker) and the request for one (web: the admin panel's
 * button in part 5; worker: the daily job). Reading the catalog for search comes with part 4.
 */
@Module({
  imports: [SuppliersModule],
  providers: [CatalogStore, CatalogSync, CatalogJobs],
  exports: [CatalogJobs],
})
export class CatalogModule {}
