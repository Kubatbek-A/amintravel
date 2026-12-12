import { Module } from '@nestjs/common';
import { ExcursionToursStore } from './excursion-tours-store.js';
import { ExcursionToursController } from './excursion-tours.controller.js';

/**
 * The section «Экскурсионные туры» (stage 10, part 97), in the web role only. The AI reads the tours
 * through ExcursionTours (AiTurnModule). The database comes from its global module.
 */
@Module({
  controllers: [ExcursionToursController],
  providers: [ExcursionToursStore],
})
export class ExcursionsAdminModule {}
