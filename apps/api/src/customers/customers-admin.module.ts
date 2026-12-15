import { Module } from '@nestjs/common';
import { fileStorageProvider } from '../files/file-storage.provider.js';
import { CrmTagsController } from './crm-tags.controller.js';
import { CustomerHolders } from './customer-holders.js';
import { CustomerMerge } from './customer-merge.js';
import { CustomerMergeController } from './customer-merge.controller.js';
import { CustomerMergeReader } from './customer-merge-reader.js';
import { CustomersController } from './customers.controller.js';
import { CustomersList } from './customers-list.js';
import { CustomersReader } from './customers-reader.js';
import { CustomersStore } from './customers-store.js';
import { NotCustomers } from './not-customers.js';

/**
 * The card of a customer (stage 8, part 8) and the merge of two customers (part 9), in the web role
 * only. The name stays in `customer-name.controller.ts`, the erasure in `customer-erasure.ts`: they
 * belong to the conversations, this is what the CRM adds. The database comes from its global module;
 * the storage is for the picture of a merged customer.
 */
@Module({
  controllers: [CustomersController, CrmTagsController, CustomerMergeController],
  providers: [
    CustomersReader,
    CustomersList,
    CustomersStore,
    CustomerHolders,
    CustomerMerge,
    CustomerMergeReader,
    // «Не клиент» (stage 10, part 106).
    NotCustomers,
    fileStorageProvider,
  ],
})
export class CustomersAdminModule {}
