import { Module } from '@nestjs/common';
import { SuppliersService } from './suppliers.service.js';

/**
 * Suppliers and their adapters, for the web role (search, the admin panel) and the worker
 * (catalog sync) alike. The routes of the «Поставщики» section are SuppliersAdminModule's (web
 * only).
 */
@Module({
  providers: [SuppliersService],
  exports: [SuppliersService],
})
export class SuppliersModule {}
