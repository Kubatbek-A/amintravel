import {
  HOTEL_PHOTO_LONG_SIDE,
  HOTEL_PHOTO_MAX_BYTES,
  HOTEL_PHOTO_SOURCE_MAX_BYTES,
  HOTEL_PHOTO_TARGET_BYTES,
} from '@amin/contracts';

/*
 * A photo of a hotel made ready to go (stage 10, part 61): the browser draws it at
 * HOTEL_PHOTO_LONG_SIDE points on its longer side at most and makes a JPEG of it, lowering the
 * quality until it is HOTEL_PHOTO_TARGET_BYTES or smaller; the API checks the same limits again.
 */

/** The images the browser draws itself; HEIC and the rest are refused before any work. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const QUALITIES = [0.85, 0.75, 0.65, 0.55, 0.45];

/**
 * Why a file was not made a photo: not an image of PHOTO_TYPES, too large, not drawn; more files
 * than the hotel has room for (the rest went).
 */
export type PhotoRefusal = 'type' | 'size' | 'broken' | 'count';

export class PhotoFileError extends Error {
  override readonly name = 'PhotoFileError';
  constructor(readonly reason: PhotoRefusal) {
    super(`the photo was not made: ${reason}`);
  }
}

/** The size of an image of `width` × `height` with its longer side at `longSide` at most. */
export function fitted(
  width: number,
  height: number,
  longSide = HOTEL_PHOTO_LONG_SIDE,
): { width: number; height: number } {
  const scale = Math.min(1, longSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

/** The bytes as base64, for the body of the request. */
async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(text);
}

/** The file as the JPEG the API takes, in base64; PhotoFileError when it cannot be. */
export async function compressPhoto(file: File): Promise<string> {
  if (!PHOTO_TYPES.some((type) => type === file.type)) throw new PhotoFileError('type');
  if (file.size > HOTEL_PHOTO_SOURCE_MAX_BYTES) throw new PhotoFileError('size');
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new PhotoFileError('broken');
  }
  const size = fitted(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (context === null) throw new PhotoFileError('broken');
  // A transparent PNG on white, not on black.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(image, 0, 0, size.width, size.height);
  image.close();
  let made: Blob | null = null;
  for (const quality of QUALITIES) {
    made = await toBlob(canvas, quality);
    if (made !== null && made.size <= HOTEL_PHOTO_TARGET_BYTES) break;
  }
  if (made === null) throw new PhotoFileError('broken');
  if (made.size > HOTEL_PHOTO_MAX_BYTES) throw new PhotoFileError('size');
  return base64Of(made);
}
