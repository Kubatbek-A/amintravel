import { describe, expect, it } from 'vitest';
import { photoCaption } from './reply-photos.js';

describe('the caption of each photo of a reply (stage 10, part 93)', () => {
  it('writes the caption of the first only without captions, as before', () => {
    const photos = { caption: 'Sea Breeze 5*', urls: ['a', 'b', 'c'] };
    expect([0, 1, 2].map((at) => photoCaption(photos, at))).toEqual(['Sea Breeze 5*', null, null]);
  });

  it('writes each its own caption, none where it is the one before', () => {
    const photos = {
      caption: 'Sea Breeze 5*',
      urls: ['a', 'b', 'c'],
      captions: ['Sea Breeze 5*', 'Sea Breeze 5* - Номер: Deluxe', 'Sea Breeze 5* - Номер: Deluxe'],
    };
    expect([0, 1, 2].map((at) => photoCaption(photos, at))).toEqual([
      'Sea Breeze 5*',
      'Sea Breeze 5* - Номер: Deluxe',
      null,
    ]);
  });
});
