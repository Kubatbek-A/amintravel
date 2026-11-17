import { Module } from '@nestjs/common';
import { PriorityHotelsStore } from './priority-hotels-store.js';
import { PriorityHotelsController } from './priority-hotels.controller.js';

/**
 * The agency's list of hotels of the «AI» section (stage 10, part 1), in the web role only. The
 * search and the AI read the list through PriorityHotels (SearchCoreModule). The database comes
 * from its global module.
 */
@Module({
  controllers: [PriorityHotelsController],
  providers: [PriorityHotelsStore],
})
export class PriorityHotelsAdminModule {}
