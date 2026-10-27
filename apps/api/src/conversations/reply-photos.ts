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
}
