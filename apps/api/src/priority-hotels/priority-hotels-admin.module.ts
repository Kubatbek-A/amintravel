import { Module } from '@nestjs/common';
import { fileStorageProvider } from '../files/file-storage.provider.js';
import { SearchCoreModule } from '../search/search-core.module.js';
import { BookingLinkHotels } from './booking-link-hotels.js';
import { BookingPhotoHotels } from './booking-photo-hotels.js';
import { BookingPhotoNights } from './booking-photo-nights.js';
import { BookingPhotoReading } from './booking-photo-reading.js';
import { BookingReadingStates } from './booking-reading-states.js';
import { HotelPhotosStore } from './hotel-photos-store.js';
import { HotelPhotosController } from './hotel-photos.controller.js';
import { PriorityHotelsStore } from './priority-hotels-store.js';
import { PriorityHotelsController } from './priority-hotels.controller.js';

/**
 * The agency's list of hotels of the «AI» section (stage 10, part 1), in the web role only, and the
 * agency's own photos of its hotels (stage 10, part 61: HotelPhotosStore, the files of the volume
 * of the files of messages). The search and the AI read the list through PriorityHotels
 * (SearchCoreModule). The database comes from its global module.
 */
@Module({
  imports: [SearchCoreModule],
  controllers: [PriorityHotelsController, HotelPhotosController],
  providers: [
    PriorityHotelsStore,
    HotelPhotosStore,
    fileStorageProvider,
    // The numbers of the nights of Booking.com (stage 10, part 70).
    BookingPhotoHotels,
    BookingPhotoNights,
    BookingPhotoReading,
    // The searches of the pages at Booking.com of the hotels of the list (stage 10, part 76).
    BookingLinkHotels,
    // The state of the reading of each hotel of the list, kept a minute (stage 10, part 82).
    BookingReadingStates,
  ],
})
export class PriorityHotelsAdminModule {}
