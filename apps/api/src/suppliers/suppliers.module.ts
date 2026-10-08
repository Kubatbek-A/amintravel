import { Module } from '@nestjs/common';
import { SupplierErrorLog } from './supplier-error-log.js';
import { SupplierErrorStore } from './supplier-error-store.js';
import { SuppliersService } from './suppliers.service.js';

/**
 * Suppliers and their adapters, for the web role (search, the admin panel) and the worker
 * (catalog sync) alike, with the log of their failed requests (both roles make requests). The
 * routes of the «Поставщики» section are SuppliersAdminModule's (web only); the «Ошибки» section
 * reads the log through SupplierErrorStore.
 */
@Module({
  providers: [SuppliersService, SupplierErrorStore, SupplierErrorLog],
  exports: [SuppliersService, SupplierErrorStore],
})
export class SuppliersModule {}
