import { describe, expect, it } from 'vitest';
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
import { INSTAGRAM_LIST_PART_MAX_BYTES } from './offer-list.js';
import {
  EXCURSION_POSTER_CLOSE,
  EXCURSION_POSTER_DATES_HEAD,
  excursionPosterList,
  NOTHING_SENT,
  posterOf,
  posterSending,
  posterText,
  programOf,
  sentFromTexts,
  tourPosterList,
} from './excursion-posters.js';
import {
  datesShown,
  excursionListShown,
  excursionWindow,
  withoutPartner,
} from './excursion-tours-for-ai.js';

/** The owner's template 2 («Великолепный век», January–March), as he sent it. */
const VEK_WINTER = `*РАСПИСАНИЕ НА 2027* 🤩

Актуальные даты и цены на *тур "ВЕЛИКОЛЕПНЫЙ ВЕК"*
на ☀️ *ЯНВАРЬ, ФЕВРАЛЬ, МАРТ* ☀️

С вылетом✈️ из *Бишкека*🇰🇬

Участники тура посетят *города*
_Стамбул ➡️ Троя ➡️ Айдын ➡️ Памуккале ➡️ Анталия_

Между городами трансфер на *комфортабельном автобусе*🚌

*ВКЛЮЧЕНО В СТОИМОСТЬ*
🛫АВИАПЕРЕЛЕТЫ
🛏️ПРОЖИВАНИЕ
🥘ЗАВТРАКИ
🛣️ТРАНСФЕР
🕌ЭКСКУРСИИ
🩺МЕДИЦИНСКАЯ СТРАХОВКА

💵Сумма _обязательной доплаты 300$_ в туре (за ужины и входные билеты в музеи)

❗Цена указана *на человека* при DBL размещении`;
const VEK_NEW_YEAR = VEK_WINTER.replace(
  '*РАСПИСАНИЕ НА 2027* 🤩',
  '🎄 *НОВОГОДНЯЯ ДАТА* 🥳',
).replace('*ЯНВАРЬ, ФЕВРАЛЬ, МАРТ*', '*ДЕКАБРЬ*');
const FEE =
  '300 USD с человека, оплачивается гиду в первый день по приезду: ужины и входные билеты';
const url = (id: string) => `https://amin.example/api/excursion-files/${id}`;

const dates = (rows: [string, number][]) =>
  rows.map(([departsOn, price]) => ({ departsOn, price, currency: 'USD' as const }));

const VEK: ExcursionTourData = {
  id: 'vek',
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: 'Авиаперелёты\nПроживание',
  arrivalFee: FEE,
  singleFee: '200 USD',
  program: 'День 1. Стамбул.',
  partner: 'Наследие Турции',
  note: null,
  facts: 'Группа обычно 30-35 человек.',
  dates: dates([
    ['2026-12-26', 499],
    ['2027-01-02', 599],
    ['2027-02-13', 529],
    ['2027-04-10', 649],
  ]),
  posters: [
    {
      id: 'vek-ny',
      title: 'Новогодняя дата',
      text: VEK_NEW_YEAR,
      facts: 'Авиакомпания Turkish Airlines',
      startsOn: '2026-12-20',
      endsOn: '2026-12-31',
      photos: [{ id: 'p-ny', url: url('p-ny'), mimeType: 'image/jpeg' }],
    },
    {
      id: 'vek-winter',
      title: 'Январь–март',
      text: VEK_WINTER,
      facts: 'Авиакомпания AJet',
      startsOn: '2027-01-01',
      endsOn: '2027-03-31',
      photos: [{ id: 'p-w', url: url('p-w'), mimeType: 'image/png' }],
    },
  ],
  programFile: { id: 'pdf-vek', url: url('pdf-vek'), mimeType: 'application/pdf' },
};
const KOMBI: ExcursionTourData = {
  ...VEK,
  id: 'kombi',
  name: 'Бест-комби',
  arrivalFee: null,
  dates: dates([['2027-01-03', 899]]),
  posters: [
    {
      id: 'kombi-winter',
      title: 'Январь–март',
      text: '*БЕСТ КОМБИ*\n\n❌Обязательных доплат нет',
      facts: null,
      startsOn: '2027-01-01',
      endsOn: '2027-03-31',
      photos: [],
    },
  ],
  programFile: null,
};
/** A tour without a poster: the block of part 97. */
const KAPPA: ExcursionTourData = {
  ...VEK,
  id: 'kappa',
  name: 'Стамбул - Каппадокия',
  dates: dates([['2027-01-19', 529]]),
  posters: [],
  programFile: null,
};

const shownOf = (tour: ExcursionTourData, window: { from: string; to: string } | null = null) => ({
  tour,
  ...datesShown(tour.dates, window),
});

describe('the posters of the excursion tours (stage 10, part 99)', () => {
  it('takes the poster of the first date shown: December — the New Year one, February — January–March', () => {
    expect(posterOf(shownOf(VEK))?.poster.id).toBe('vek-ny');
    expect(posterOf(shownOf(VEK, { from: '2027-02-01', to: '2027-02-28' }))?.poster.id).toBe(
      'vek-winter',
    );
    // The poster's own dates, every one after today, whatever the window.
    expect(
      posterOf(shownOf(VEK, { from: '2027-02-01', to: '2027-02-28' }))?.dates.map(
        (one) => one.departsOn,
      ),
    ).toEqual(['2027-01-02', '2027-02-13']);
    // April: no poster holds it — the block of part 97.
    expect(posterOf(shownOf(VEK, { from: '2027-04-01', to: '2027-04-30' }))).toBeNull();
    expect(posterOf(shownOf(KAPPA))).toBeNull();
  });

  it('writes the poster as the owner wrote it, then its dates, the prices of a person, the manager', () => {
    const picked = posterOf(shownOf(VEK, { from: '2027-02-01', to: '2027-02-28' }))!;
    expect(posterText(VEK, picked.poster, picked.dates)).toBe(
      [
        VEK_WINTER,
        '',
        EXCURSION_POSTER_DATES_HEAD,
        '📅 02.01.2027 - 599 $',
        '📅 13.02.2027 - 529 $',
        EXCURSION_POSTER_CLOSE,
      ].join('\n'),
    );
    expect(EXCURSION_POSTER_CLOSE).toBe('Точную сумму и наличие мест подтвердит менеджер');
  });

  it('adds the fee on arrival when the poster does not tell it, never to a tour without one', () => {
    const silent = { ...VEK.posters![1]!, text: '*РАСПИСАНИЕ НА 2027* 🤩\n\nСтамбул и Анталия' };
    const text = posterText(VEK, silent, VEK.dates.slice(1, 3));
    expect(text).toContain(`❗ Обязательная доплата по прилёте: ${FEE}`);
    expect(text.indexOf('❗ Обязательная')).toBeLessThan(text.indexOf(EXCURSION_POSTER_CLOSE));
    // «Обязательных доплат нет» of a poster of a tour with a fee: the sum is not there — added.
    const denied = { ...silent, text: '❌Обязательных доплат нет' };
    expect(posterText(VEK, denied, VEK.dates.slice(1, 3))).toContain('❗ Обязательная доплата');
    // Told by the poster with its sum: not twice.
    expect(posterText(VEK, VEK.posters![1]!, VEK.dates.slice(1, 3))).not.toContain(
      '❗ Обязательная доплата',
    );
    expect(posterText(KOMBI, KOMBI.posters![0]!, KOMBI.dates)).not.toContain('❗ Обязательная');
  });

  it('cuts the partner out of a poster, and passes the owner’s templates as they are', () => {
    expect(withoutPartner(VEK_WINTER, 'Наследие Турции')).toBe(VEK_WINTER);
    expect(withoutPartner(VEK_NEW_YEAR, 'Наследие Турции')).toBe(VEK_NEW_YEAR);
    const named = { ...VEK.posters![1]!, text: `${VEK_WINTER}\n\nОрганизатор - «Наследие Турции»` };
    expect(posterText(VEK, named, VEK.dates.slice(1, 3))).not.toMatch(/Наследи/u);
  });

  it('sends the posters, their photos after each, the block of a tour without one; no PDF of three tours', () => {
    const made = excursionPosterList(
      'Турция',
      [shownOf(VEK), shownOf(KAPPA), shownOf(KOMBI)],
      'whatsapp',
      NOTHING_SENT,
      { again: false, queued: new Set() },
    );
    const list = made.list!;
    expect(list.kind).toBe('excursions');
    expect(list.parts).toHaveLength(3);
    expect(list.parts![0]).toContain('🎄 *НОВОГОДНЯЯ ДАТА* 🥳');
    expect(list.parts![0]).toContain('📅 26.12.2026 - 499 $');
    expect(list.parts![0]).not.toContain('02.01.2027');
    expect(list.parts![1]).toMatch(/^🗺️ Экскурсионные туры: Турция\n/u);
    expect(list.parts![1]).toContain('🚌 Стамбул - Каппадокия');
    expect(list.parts![2]).toContain('*БЕСТ КОМБИ*');
    expect(list.files).toEqual([
      {
        after: 1,
        file: {
          kind: 'image',
          url: url('p-ny'),
          mimeType: 'image/jpeg',
          fileName: 'Великолепный век - Новогодняя дата.jpg',
          caption: null,
        },
      },
    ]);
    expect(
      made.showings.map((one) => [one.poster?.id ?? null, one.posterSent, one.program]),
    ).toEqual([
      ['vek-ny', 'now', 'not_sent'],
      [null, null, null],
      ['kombi-winter', 'now', null],
    ]);
    // The context reads the list as shown: the consent to a tour is checked after it.
    expect(excursionListShown(list.parts![0])).toBe(true);
  });

  it('sends the PDF of the one tour shown after its photo, once; not to Instagram', () => {
    const queued = new Set<string>();
    const one = excursionPosterList('Турция', [shownOf(VEK)], 'whatsapp', NOTHING_SENT, {
      again: false,
      queued,
    });
    expect(
      one.list!.files!.map((file) => [file.after, file.file.kind, file.file.fileName]),
    ).toEqual([
      [1, 'image', 'Великолепный век - Новогодняя дата.jpg'],
      [1, 'document', 'Великолепный век - программа.pdf'],
    ]);
    expect(one.list!.files![1]!.file.caption).toBe('Программа тура «Великолепный век»');
    expect(one.showings[0]!.program).toBe('sent_now');
    // The same pass asks of the tour again: the PDF is queued already.
    expect(programOf(VEK, 'whatsapp', NOTHING_SENT, { again: false, queued })).toEqual({
      status: 'sent_before',
    });

    const instagram = excursionPosterList('Турция', [shownOf(VEK)], 'instagram', NOTHING_SENT, {
      again: false,
      queued: new Set(),
    });
    expect(instagram.list!.files!.map((file) => file.file.kind)).toEqual(['image']);
    expect(instagram.showings[0]!.program).toBe('not_in_instagram');
  });

  it('writes Instagram’s poster without the marks, in parts of 950 bytes at most, no line cut', () => {
    const tour = {
      ...VEK,
      posters: [{ ...VEK.posters![1]!, text: `${VEK_WINTER}\n\nкод a_b_c и 5* отель` }],
    };
    const made = excursionPosterList(
      'Турция',
      [shownOf(tour, { from: '2027-01-01', to: '2027-03-31' })],
      'instagram',
      NOTHING_SENT,
      { again: false, queued: new Set() },
    );
    const parts = made.list!.parts!;
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(INSTAGRAM_LIST_PART_MAX_BYTES);
      // No mark around a word: `*РАСПИСАНИЕ`, `МАРТ*`, `_Стамбул`, `Анталия_`.
      expect(part).not.toMatch(/\*[А-ЯЁA-Z]|[А-ЯЁ]\*|(?:^|\s)_\p{L}|\p{L}_(?:\s|$)/mu);
    }
    const joined = parts.join('\n');
    expect(joined).toContain('РАСПИСАНИЕ НА 2027 🤩');
    expect(joined).toContain(
      '💵Сумма обязательной доплаты 300$ в туре (за ужины и входные билеты в музеи)',
    );
    expect(joined).toContain('код a_b_c и 5* отель');
    expect(joined).toContain('📅 13.02.2027 - 529 $');
    expect(joined).toContain(EXCURSION_POSTER_CLOSE);
    // Every line of the poster is in a part whole.
    for (const line of VEK_WINTER.replace(/[*_]/gu, '')
      .split('\n')
      .filter((one) => one !== '')) {
      expect(parts.some((part) => part.includes(line))).toBe(true);
    }
  });

  it('sends no poster and no PDF the dialogue has, unless asked again', () => {
    const sent = sentFromTexts([
      `🖼️ Фото «Великолепный век - Новогодняя дата.jpg»: ${url('p-ny')}`,
      `📄 PDF «Великолепный век - программа.pdf»: ${url('pdf-vek')}`,
      // A poster without a photo, sent in Instagram: its text without the marks, in parts.
      'БЕСТ КОМБИ',
      '❌Обязательных доплат нет\n\n🗓️ Даты вылета:',
    ]);
    expect([...sent.urls]).toEqual([url('p-ny'), url('pdf-vek')]);
    const again = excursionPosterList('Турция', [shownOf(VEK), shownOf(KOMBI)], 'whatsapp', sent, {
      again: false,
      queued: new Set(),
    });
    expect(again.list).toBeNull();
    expect(again.showings.map((one) => one.posterSent)).toEqual(['before', 'before']);
    expect(programOf(VEK, 'whatsapp', sent, { again: false, queued: new Set() })).toEqual({
      status: 'sent_before',
    });

    const asked = excursionPosterList('Турция', [shownOf(VEK)], 'whatsapp', sent, {
      again: true,
      queued: new Set(),
    });
    expect(asked.showings[0]!.posterSent).toBe('now');
    expect(asked.list!.files!.map((file) => file.file.kind)).toEqual(['image', 'document']);
  });
});

/**
 * A poster by its own files (stage 10, part 100; the owner, 13.12.2026: «Отправляет теперь документ
 * а фото нет» — the posters were shown as texts before their photos were uploaded).
 */
describe('a poster by its own files, its photo asked, the poster of a tour named (stage 10, part 100)', () => {
  const [NY, WINTER] = VEK.posters!;
  /** The dialogue got the New Year poster as a text, before its photo was uploaded. */
  const textOnly = sentFromTexts([posterText(VEK, NY!, [VEK.dates[0]!])]);

  it('sends only the photos of a poster whose text went without them; nothing once its photo went', () => {
    const made = excursionPosterList('Турция', [shownOf(VEK)], 'whatsapp', textOnly, {
      again: false,
      queued: new Set(),
    });
    expect(made.showings[0]!.posterSent).toBe('photos');
    expect(made.list!.parts).toEqual([]);
    expect(made.list!.files!.map((one) => [one.after, one.file.kind, one.file.fileName])).toEqual([
      [0, 'image', 'Великолепный век - Новогодняя дата.jpg'],
      [0, 'document', 'Великолепный век - программа.pdf'],
    ]);

    const photoToo = sentFromTexts([
      posterText(VEK, NY!, [VEK.dates[0]!]),
      `🖼️ Фото «Великолепный век - Новогодняя дата.jpg»: ${url('p-ny')}`,
    ]);
    expect(posterSending(VEK, NY!, photoToo, { again: false })).toBe('before');
    expect(posterSending(VEK, NY!, NOTHING_SENT, { again: false })).toBe('now');
    // No photo uploaded: the text went — nothing.
    const kombiText = sentFromTexts([KOMBI.posters![0]!.text]);
    expect(posterSending(KOMBI, KOMBI.posters![0]!, kombiText, { again: false })).toBe('before');
  });

  it('sends the photo asked: alone after its text or its photo, the whole poster before them, once a pass', () => {
    expect(posterSending(VEK, NY!, textOnly, { again: false, photo: true })).toBe('photos');
    expect(posterSending(VEK, NY!, NOTHING_SENT, { again: false, photo: true })).toBe('now');
    const photoSent = sentFromTexts([`🖼️ Фото «x.jpg»: ${url('p-ny')}`]);
    expect(posterSending(VEK, NY!, photoSent, { again: false, photo: true })).toBe('photos');
    const queued = new Set([url('p-ny')]);
    expect(posterSending(VEK, NY!, NOTHING_SENT, { again: false, photo: true, queued })).toBe(
      'before',
    );
  });

  it('sends the poster of a tour named for the customer’s dates once; the photo asked without dates — of the nearest', () => {
    const queued = new Set<string>();
    const window = excursionWindow('2027-01-02', null);
    expect(window).toEqual({ from: '2027-01-02', to: '2027-01-02' });
    const winter = tourPosterList(VEK, window, 'whatsapp', NOTHING_SENT, {
      again: false,
      photo: false,
      queued,
    });
    expect(winter!.showing).toMatchObject({ poster: { id: WINTER!.id }, sent: 'now' });
    expect(winter!.list!.kind).toBe('excursions');
    expect(winter!.list!.parts![0]).toContain('*РАСПИСАНИЕ НА 2027*');
    expect(winter!.list!.parts![0]).toContain('📅 02.01.2027 - 599 $');
    expect(winter!.list!.files!.map((one) => one.file.fileName)).toEqual([
      'Великолепный век - Январь-март.png',
    ]);
    // Asked again in the pass: nothing twice.
    const twice = tourPosterList(VEK, window, 'whatsapp', NOTHING_SENT, {
      again: false,
      photo: false,
      queued,
    });
    expect(twice!.list).toBeNull();
    expect(twice!.showing.sent).toBe('before');

    expect(
      tourPosterList(VEK, null, 'whatsapp', NOTHING_SENT, { again: false, photo: false }),
    ).toBeNull();
    const nearest = tourPosterList(VEK, null, 'whatsapp', NOTHING_SENT, {
      again: false,
      photo: true,
    });
    expect(nearest!.showing).toMatchObject({ poster: { id: NY!.id }, sent: 'now' });
    // A poster without a photo: the photo asked is told missing, nothing goes.
    const bare = tourPosterList(KOMBI, null, 'whatsapp', NOTHING_SENT, {
      again: false,
      photo: true,
    });
    expect(bare!.list).toBeNull();
    expect(bare!.showing.sent).toBe('no_photo');
  });
});
