import { describe, expect, it } from 'vitest';
import { splitText } from './instagram-text.js';

const bytes = (text: string) => Buffer.byteLength(text, 'utf8');

describe('the parts of a text for Instagram', () => {
  it('keeps a short text whole', () => {
    expect(splitText('  Здравствуйте!  ')).toEqual(['Здравствуйте!']);
    expect(splitText('')).toEqual([]);
  });

  it('cuts at a paragraph first, counting the bytes of Cyrillic', () => {
    const first = 'Анталья. '.repeat(40).trim(); // 17 bytes a piece: 679 bytes
    const second = 'Шарм-эль-Шейх. '.repeat(30).trim();
    const parts = splitText(`${first}\n\n${second}`);

    expect(parts[0]).toBe(first);
    expect(parts.join(' ')).toBe(`${first} ${second}`);
    for (const part of parts) expect(bytes(part)).toBeLessThanOrEqual(1_000);
  });

  it('cuts at a line, then at a sentence, then at a space', () => {
    expect(splitText('один\nдва три', 13)).toEqual(['один', 'два три']);
    expect(splitText('Один. Два три', 16)).toEqual(['Один.', 'Два три']);
    expect(splitText('один два три', 13)).toEqual(['один', 'два три']);
  });

  it('cuts a word without spaces at a whole character, never inside one', () => {
    const word = 'я'.repeat(600); // 1200 bytes
    const parts = splitText(word);

    expect(parts).toEqual(['я'.repeat(500), 'я'.repeat(100)]);
  });

  it('never splits an emoji', () => {
    const parts = splitText('😀'.repeat(300)); // 4 bytes each

    expect(parts.map((part) => [...part].length)).toEqual([250, 50]);
    expect(parts.join('')).toBe('😀'.repeat(300));
  });

  it('keeps every part within the limit and loses no word of a long reply', () => {
    const text = Array.from(
      { length: 60 },
      (_, n) => `Предложение номер ${n} про тур в Турцию.`,
    ).join(' ');
    const parts = splitText(text);

    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(bytes(part)).toBeLessThanOrEqual(1_000);
      expect(part.endsWith('.')).toBe(true);
    }
    expect(parts.join(' ')).toBe(text);
  });
});
