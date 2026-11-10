import { Module } from '@nestjs/common';
import { CrmTagsController } from './crm-tags.controller.js';
import { CustomersController } from './customers.controller.js';
import { CustomersReader } from './customers-reader.js';
import { CustomersStore } from './customers-store.js';

/**
 * The card of a customer (stage 8, part 8), in the web role only. The name stays in
 * `customer-name.controller.ts`, the erasure in `customer-erasure.ts`: they belong to the
 * conversations, this is what the CRM adds. The database comes from its global module.
 */
@Module({
  controllers: [CustomersController, CrmTagsController],
  providers: [CustomersReader, CustomersStore],
})
export class CustomersAdminModule {}
