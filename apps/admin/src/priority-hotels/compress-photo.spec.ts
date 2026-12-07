import { describe, expect, it } from 'vitest';
import { compressPhoto, fitted, PhotoFileError } from './compress-photo.js';

describe('a photo of a hotel made ready to go (stage 10, part 61)', () => {
  it('fits the longer side into 1280 points, never enlarging a smaller photo', () => {
    expect(fitted(4032, 3024)).toEqual({ width: 1280, height: 960 });
    expect(fitted(3024, 4032)).toEqual({ width: 960, height: 1280 });
    expect(fitted(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('refuses a file of another type, or too large, before any work', async () => {
    await expect(
      compressPhoto(new File(['x'], 'photo.heic', { type: 'image/heic' })),
    ).rejects.toEqual(new PhotoFileError('type'));
    const huge = new File(['x'], 'photo.jpg', { type: 'image/jpeg' });
    Object.defineProperty(huge, 'size', { value: 26 * 1024 * 1024 });
    await expect(compressPhoto(huge)).rejects.toEqual(new PhotoFileError('size'));
  });
});
