import { Module } from '@nestjs/common';
import { fileStorageProvider } from '../files/file-storage.provider.js';
import { ExcursionFilesController } from './excursion-files.controller.js';
import { ExcursionPostersStore } from './excursion-posters-store.js';
import { ExcursionToursStore } from './excursion-tours-store.js';
import { ExcursionToursController } from './excursion-tours.controller.js';

/**
 * The section «Экскурсионные туры» (stage 10, part 97), in the web role only. The AI reads the tours
 * through ExcursionTours (AiTurnModule). The database comes from its global module. Stage 10, part
 * 99: the posters and the files of the tours, kept in the storage of MEDIA_DIR (the volume `media`
 * web and worker share), served to the channels by ExcursionFilesController.
 */
@Module({
  controllers: [ExcursionToursController, ExcursionFilesController],
  providers: [ExcursionToursStore, ExcursionPostersStore, fileStorageProvider],
})
export class ExcursionsAdminModule {}
