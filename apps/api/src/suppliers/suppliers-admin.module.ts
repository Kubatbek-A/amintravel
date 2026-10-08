import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SuppliersAdmin } from './suppliers-admin.service.js';
import { SuppliersController } from './suppliers.controller.js';

/** The «Поставщики» section, for administrators: web only. */
@Module({
  imports: [CatalogModule],
  controllers: [SuppliersController],
  providers: [SuppliersAdmin],
})
export class SuppliersAdminModule {}
