import { describe, expect, it } from 'vitest';
import { jpegSize } from './jpeg-size.js';

/** A JPEG's head: SOI, an APP0 segment, a SOF0 of `width` × `height`, the scan. */
function jpeg(width: number, height: number, frame = 0xc0): Uint8Array {
  return Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0x00,
    0x06,
    0x4a,
    0x46,
    0x49,
    0x46,
    0xff,
    frame,
    0x00,
    0x0b,
    0x08,
    height >> 8,
    height & 0xff,
    width >> 8,
    width & 0xff,
    0x01,
    0x01,
    0x11,
    0x00,
    0xff,
    0xda,
    0x00,
    0x02,
  ]);
}

describe('the size of a JPEG (stage 10, part 61)', () => {
  it('reads the width and the height of the frame header, baseline or progressive', () => {
    expect(jpegSize(jpeg(1280, 853))).toEqual({ width: 1280, height: 853 });
    expect(jpegSize(jpeg(640, 1280, 0xc2))).toEqual({ width: 640, height: 1280 });
  });

  it('refuses what is no JPEG: another file, no frame header, a segment cut short, a size of nought', () => {
    // A PNG.
    expect(
      jpegSize(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBeUndefined();
    expect(jpegSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02]))).toBeUndefined();
    expect(jpegSize(jpeg(1280, 853).slice(0, 14))).toBeUndefined();
    expect(jpegSize(jpeg(0, 853))).toBeUndefined();
    expect(jpegSize(new Uint8Array())).toBeUndefined();
  });
});
