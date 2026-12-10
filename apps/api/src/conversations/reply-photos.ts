/**
 * The photos of a hotel the AI sends with its reply (stage 6, part 5c; the owner's addition of
 * 2026-10-28): the addresses of the photos of the page of the hotel at Kompas, at most
 * HOTEL_PHOTOS_TO_SEND, and the caption of the first (the hotel's name and stars). Each goes as a
 * message of its own (`messages.type` = 'image') with an attachment that has an address and no
 * file of ours (`attachments.status` = 'linked', `source_url`); the channel fetches the file.
 */
export interface ReplyPhotos {
  caption: string;
  urls: string[];
  /**
   * The caption of each photo when they show different things (stage 10, part 93: the hotel, its
   * room, its beach), by the place of its url; a photo gets its caption when it differs from the
   * one before. None — `caption` under the first only.
   */
  captions?: string[];
}

/**
 * The text of the message of the photo `index` (stage 10, part 93): its own caption when it differs
 * from the one before; without `captions` — `caption` under the first only, as before.
 */
export function photoCaption(photos: ReplyPhotos, index: number): string | null {
  if (photos.captions === undefined) return index === 0 ? photos.caption : null;
  const own = photos.captions[index] ?? null;
  return index > 0 && own === (photos.captions[index - 1] ?? null) ? null : own;
}
