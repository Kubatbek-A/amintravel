import { Module } from '@nestjs/common';
import { LeadsController } from './leads.controller.js';
import { LeadsStore } from './leads-store.js';

/**
 * The «Заявки» section (stage 4, part 3), in the web role only: the queue of leads, the card of one,
 * a manager's change. The AI makes leads in the worker (AiLeads). The database comes from its
 * global module.
 */
@Module({
  controllers: [LeadsController],
  providers: [LeadsStore],
})
export class LeadsAdminModule {}
