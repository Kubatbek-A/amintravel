import {
  EXCURSION_FILE_NAME_MAX,
  type EXCURSION_PHOTO_TYPES,
  type EXCURSION_PROGRAM_TYPE,
} from '@amin/contracts';

/*
 * The files of an excursion tour (stage 10, part 99): what a file uploaded is by its first bytes —
 * the kind the browser names is never trusted — and the name it is kept under. Pure functions.
 */

/** A kind of a file of a tour: a photo of a poster, or the PDF of the program. */
export type ExcursionFileType =
  (typeof EXCURSION_PHOTO_TYPES)[number] | typeof EXCURSION_PROGRAM_TYPE;

const startsWith = (bytes: Uint8Array, at: number, expected: readonly number[]): boolean =>
  bytes.length >= at + expected.length && expected.every((byte, i) => bytes[at + i] === byte);
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));

/**
 * What a file is by its first bytes: a JPEG (`FF D8 FF`), a PNG (its eight bytes), a WebP (`RIFF`,
 * then `WEBP` at 8), a PDF (`%PDF-`); null — none of them.
 */
export function excursionFileTypeOf(bytes: Uint8Array): ExcursionFileType | null {
  if (startsWith(bytes, 0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(bytes, 0, ascii('RIFF')) && startsWith(bytes, 8, ascii('WEBP'))) {
    return 'image/webp';
  }
  if (startsWith(bytes, 0, ascii('%PDF-'))) return 'application/pdf';
  return null;
}

/** The extension of a kind of a file. */
export const extensionOf = (type: ExcursionFileType): string =>
  ({
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'application/pdf': 'pdf',
  })[type];

/** The characters a name of a file may not have on a phone or a computer. */
const FORBIDDEN = /[\p{Cc}\p{Cf}\\/:*?"<>|]+/gu;

/**
 * A name of a file as kept and as the customer gets it: no folder, none of FORBIDDEN, one space
 * between the words, EXCURSION_FILE_NAME_MAX characters at most (the extension kept); `fallback`
 * when nothing is left.
 */
export function excursionFileName(name: string | null | undefined, fallback: string): string {
  const base = (name ?? '').split(/[\\/]/u).at(-1) ?? '';
  const clean = base.normalize('NFC').replace(FORBIDDEN, ' ').replace(/\s+/gu, ' ').trim();
  if (clean === '' || clean === '.' || clean === '..') return fallback;
  const chars = [...clean];
  if (chars.length <= EXCURSION_FILE_NAME_MAX) return clean;
  const dot = clean.lastIndexOf('.');
  const extension = dot > 0 && clean.length - dot <= 6 ? clean.slice(dot) : '';
  return `${chars
    .slice(0, EXCURSION_FILE_NAME_MAX - [...extension].length)
    .join('')
    .trimEnd()}${extension}`;
}
