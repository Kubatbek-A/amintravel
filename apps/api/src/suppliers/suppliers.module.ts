import { Module } from '@nestjs/common';
import { SuppliersService } from './suppliers.service.js';

/**
 * Suppliers and their adapters, for the web role (search, the admin panel) and the worker
 * (catalog sync) alike. No routes yet: the «Поставщики» section comes in part 5.
 */
@Module({
  providers: [SuppliersService],
  exports: [SuppliersService],
})
export class SuppliersModule {}
