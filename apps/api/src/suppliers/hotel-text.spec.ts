import { describe, expect, it } from 'vitest';
import { cutText, HOTEL_TEXT_SOURCE_MAX, hotelLine, hotelText } from './hotel-text.js';

describe('hotelText', () => {
  it('makes plain text of HTML: paragraphs and list items are lines, tags and entities are gone', () => {
    expect(
      hotelText(
        '<p>Отель на <b>первой линии</b>&nbsp;пляжа.</p>\n<ul>\n  <li>Бассейн</li>\n  <li>Аквапарк &amp; горки</li>\n</ul>',
        3_000,
      ),
    ).toBe('Отель на первой линии пляжа.\n\n• Бассейн\n• Аквапарк & горки');
    expect(hotelText('Первая<br/>вторая<BR>третья', 100)).toBe('Первая\nвторая\nтретья');
  });

  it('drops scripts, styles and comments with what is in them, an unclosed one to the end', () => {
    expect(
      hotelText(
        'До моря 200 м<script>alert("x")</script><style>p { color: red }</style><!-- скрыто -->.',
        100,
      ),
    ).toBe('До моря 200 м.');
    expect(hotelText('Пляж<script>alert(1)', 100)).toBe('Пляж');
    expect(hotelText('Пляж<!-- без конца', 100)).toBe('Пляж');
    expect(hotelText('Пляж <a href="x"', 100)).toBe('Пляж');
  });

  it('keeps a plain text as it is: its lines, and a «<» that opens no tag', () => {
    expect(hotelText('  Пляж:   песок\r\n\r\n\r\nДо моря < 200 м, 5 > 3  ', 100)).toBe(
      'Пляж: песок\n\nДо моря < 200 м, 5 > 3',
    );
  });

  it('decodes character references, and drops control and invisible characters', () => {
    expect(hotelText('&laquo;Люкс&raquo; &#8212; &#x41;&#0;​‮текст&unknown;', 100)).toBe(
      '«Люкс» — Aтекст&unknown;',
    );
  });

  it('cuts a long text at a space, with «…» within the limit', () => {
    const text = hotelText('слово '.repeat(1_000), 50)!;

    expect([...text].length).toBeLessThanOrEqual(50);
    expect(text.endsWith(' слово…')).toBe(true);
  });

  it('reads no more than HOTEL_TEXT_SOURCE_MAX characters, and nothing but a text with something in it', () => {
    expect(hotelText(`${'a'.repeat(HOTEL_TEXT_SOURCE_MAX)}b`, HOTEL_TEXT_SOURCE_MAX + 10)).toBe(
      'a'.repeat(HOTEL_TEXT_SOURCE_MAX),
    );
    for (const value of [undefined, null, 42, {}, ['текст'], '', ' <p> </p> ', '&nbsp;']) {
      expect(hotelText(value, 100)).toBeUndefined();
    }
  });

  it('reads a large answer of tags or of spaces in one pass', () => {
    const started = performance.now();

    expect(hotelText(`${' '.repeat(99_990)}x`, 100)).toBe('x');
    expect(hotelText(`${' ​'.repeat(49_990)}x`, 100)).toBe('x');
    expect(hotelText('<a '.repeat(40_000), 100)).toBeUndefined();
    expect(hotelText('<script>'.repeat(12_000), 100)).toBeUndefined();
    expect(hotelText('<p>x</p>'.repeat(12_000), 100)).toMatch(/^x\n\nx\n\n/);
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe('hotelLine', () => {
  it('is one line without markup, cut to its limit', () => {
    expect(hotelLine('  Вид\nна   море <b>и горы</b> ', 100)).toBe('Вид на море и горы');
    expect(hotelLine('Номер с видом на море', 10)).toBe('Номер с…');
    expect(hotelLine(' ', 10)).toBeUndefined();
  });
});

describe('cutText', () => {
  it('leaves a short text, and never cuts a character in two', () => {
    expect(cutText('коротко', 10)).toBe('коротко');
    expect(cutText('😀'.repeat(5), 3)).toBe('😀😀…');
  });
});
