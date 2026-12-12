import { describe, expect, it } from 'vitest';
import { excursionFileName, excursionFileTypeOf, extensionOf } from './excursion-files.js';

/** The files of the excursion tours (stage 10, part 99): the kind by the first bytes, the name. */
describe('the files of the excursion tours', () => {
  const bytes = (...values: (number | string)[]) =>
    Uint8Array.from(
      values.flatMap((value) =>
        typeof value === 'number' ? [value] : [...value].map((char) => char.charCodeAt(0)),
      ),
    );

  it('reads a JPEG, a PNG, a WebP and a PDF by their first bytes, whatever the name says', () => {
    expect(excursionFileTypeOf(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10))).toBe('image/jpeg');
    expect(excursionFileTypeOf(bytes(0x89, 'PNG', 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe('image/png');
    expect(excursionFileTypeOf(bytes('RIFF', 0x24, 0, 0, 0, 'WEBPVP8 '))).toBe('image/webp');
    expect(excursionFileTypeOf(bytes('%PDF-1.7\n'))).toBe('application/pdf');
  });

  it('reads nothing else: a GIF, a text, a RIFF that is no WebP, a cut JPEG, nothing', () => {
    expect(excursionFileTypeOf(bytes('GIF89a'))).toBeNull();
    expect(excursionFileTypeOf(bytes('<html>'))).toBeNull();
    expect(excursionFileTypeOf(bytes('RIFF', 0, 0, 0, 0, 'WAVE'))).toBeNull();
    expect(excursionFileTypeOf(bytes(0xff, 0xd8))).toBeNull();
    expect(excursionFileTypeOf(bytes())).toBeNull();
    expect(extensionOf('image/webp')).toBe('webp');
  });

  it('keeps a name without its folder and the characters a phone refuses, cut with its extension', () => {
    expect(excursionFileName('C:\\Users\\a\\Великолепный век.pdf', 'program.pdf')).toBe(
      'Великолепный век.pdf',
    );
    expect(excursionFileName('a/b/афиша: "новый год"?.jpg', 'photo.jpg')).toBe(
      'афиша новый год .jpg',
    );
    expect(excursionFileName('  ', 'photo.jpg')).toBe('photo.jpg');
    expect(excursionFileName(null, 'program.pdf')).toBe('program.pdf');
    const long = excursionFileName(`${'а'.repeat(200)}.pdf`, 'program.pdf');
    expect([...long]).toHaveLength(120);
    expect(long.endsWith('а.pdf')).toBe(true);
  });
});
