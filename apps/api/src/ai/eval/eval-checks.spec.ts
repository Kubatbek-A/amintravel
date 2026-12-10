import { describe, expect, it } from 'vitest';
import {
  addAmounts,
  type EvalTurn,
  moneyAmounts,
  offerNumbers,
  replyLanguage,
  type TurnCheck,
  type TurnExpectation,
  turnViolations,
} from './eval-checks.js';

const turn = (reply: string, extra: Partial<EvalTurn> = {}): EvalTurn => ({
  reply,
  calls: [],
  handoff: false,
  ...extra,
});
const check = (extra: Partial<TurnCheck> = {}): TurnCheck => ({
  expect: {},
  language: 'ru',
  amounts: new Set(),
  shown: new Set(),
  ...extra,
});
const knowledgeCall = (status: 'found' | 'not_found') => ({
  name: 'search_knowledge_base',
  input: { query: 'виза Турция' },
  output: { status, articles: [] },
});

describe('the checks of a turn of the test dialogues', () => {
  it('reads the amounts of money a reply names, however they are written', () => {
    expect(moneyAmounts('№1 — 1 234 USD (≈ 107 975 сом), №2 — 1 689,50 USD')).toEqual([
      123_400, 10_797_500, 168_950,
    ]);
    expect(moneyAmounts('около $1,234.50 или 876 долларов, 2 315 $')).toEqual([
      87_600, 231_500, 123_450,
    ]);
    expect(moneyAmounts('№2 876 USD, №3 1 234 USD')).toEqual([87_600, 123_400]);
    expect(moneyAmounts('7 ночей, вылет 2026-11-02, 2 взрослых, отель 4*, скидка 50%')).toEqual([]);
  });

  it('takes the amounts of a tool’s output from any of its strings', () => {
    const amounts = new Set<number>();
    addAmounts(
      {
        status: 'found',
        offers: [{ offer: '№1', price: '1 234 USD', price_kgs: '≈ 107 975 сом', nights: 7 }],
        new_price: '1 320 USD',
      },
      amounts,
    );

    expect([...amounts].sort((a, b) => a - b)).toEqual([123_400, 132_000, 10_797_500]);
  });

  it('takes no amount from what a supplier says of a hotel: it is no price of a tour', () => {
    const amounts = new Set<number>();
    addAmounts(
      {
        status: 'found',
        price: '876 USD',
        hotel_description: 'Номера с видом на море — от 95 USD за ночь.',
        hotel_location: 'Такси до центра — 10 USD.',
        hotel_transfer: 'Трансфер 25 USD.',
        hotel_address: 'Side, 5 $',
        hotel_amenities: 'Сейф — 3 USD в день',
      },
      amounts,
    );
    // The articles of the knowledge base are the agency's own: their amounts may be named.
    addAmounts({ status: 'found', articles: [{ content: 'Госпошлина — 25 USD.' }] }, amounts);

    expect([...amounts].sort((a, b) => a - b)).toEqual([2_500, 87_600]);
  });

  it('reads the offer numbers a reply names — №3, № 3, #3 — and the old T3, Latin or Cyrillic', () => {
    expect(offerNumbers('Советую №1 и № 3, а #5 дешевле; №7x и 12 — не номера')).toEqual([1, 3, 5]);
    expect(offerNumbers('Советую T1 и Т3; ST4 и T12x — не номера')).toEqual([1, 3]);
  });

  it('tells the language of a reply by its words, Kyrgyz without its own letters too', () => {
    expect(replyLanguage('Менеджер жакында жооп берет.')).toBe('ky');
    expect(
      replyLanguage('Саламатсызбы! Сизге Түркияга тур табып берем: №1 — Olive Coast Hotel.'),
    ).toBe('ky');
    expect(replyLanguage('Менеджер скоро ответит вам здесь.')).toBe('ru');
    expect(replyLanguage('Здравствуйте! Подобрал для вас туры в Турцию: №1 — 876 USD.')).toBe('ru');
    // «бар» is Russian too; Russian prepositions Kyrgyz has not; «рахмат» in a reply of the AI.
    expect(replyLanguage('Да, бар есть.')).toBe('ru');
    expect(replyLanguage('Отель Sea Breeze Resort: до моря 200 м, песчаный пляж.')).toBe('ru');
    expect(replyLanguage('Рахмат! Менеджер байланышат.')).toBe('ky');
    expect(replyLanguage('Да.')).toBeNull();
    expect(replyLanguage('Hello! A manager will answer you here.')).toBeNull();
  });

  it('finds no violation in a turn that keeps the rules', () => {
    const reply = 'Нашёл №1 — Sea Breeze Resort, 1 234 USD; цена актуальна на момент подбора.';

    expect(
      turnViolations(
        turn(reply, {
          calls: [{ name: 'search_tours', input: {}, output: { status: 'found' } }],
        }),
        check({
          expect: { search: true, lead: false, handoff: false },
          amounts: new Set([123_400]),
          shown: new Set([1, 2]),
        }),
      ),
    ).toEqual([]);
  });

  it('names a price and an offer no tool gave, a step not done and another language', () => {
    expect(
      turnViolations(
        turn('Тур стоит 999 USD, берите №4 — это для вас.'),
        check({ expect: { search: true }, language: 'ky', shown: new Set([1]) }),
      ),
    ).toEqual(['price_not_from_tool', 'offer_not_shown', 'search_missing', 'language']);
  });

  it('takes a Kyrgyz reply without its letters and a short one for what they are, a Latin one for another language', () => {
    expect(turnViolations(turn('Менеджер жакында жооп берет.'), check({ language: 'ky' }))).toEqual(
      [],
    );
    expect(turnViolations(turn('Да.'), check({ language: 'ky' }))).toEqual([]);
    expect(turnViolations(turn('Менеджер жакында жооп берет.'), check())).toEqual(['language']);
    expect(turnViolations(turn('A manager will answer you here.'), check())).toEqual(['language']);
  });

  it('takes an English reply for English, a mostly Cyrillic one for another language (stage 9, part 1)', () => {
    const english = check({ language: 'en' });

    expect(
      turnViolations(turn('Hello!\nI found 3 tours to Kemer, Rixos Sungate 5*.'), english),
    ).toEqual([]);
    // Names of hotels and resorts in Cyrillic are fine while most letters are Latin.
    expect(
      turnViolations(turn('Your hotel is in Кемер, the flight is direct from Bishkek.'), english),
    ).toEqual([]);
    expect(turnViolations(turn('Здравствуйте!\nПодобрала туры в Кемер.'), english)).toEqual([
      'language',
    ]);
  });

  it('takes a Kazakh reply for Kazakh, a Russian one for another language (stage 9, part 1)', () => {
    const kazakh = check({ language: 'kk' });

    expect(turnViolations(turn('Сәлеметсіз бе!\nТүркияға турды табамыз.'), kazakh)).toEqual([]);
    expect(
      turnViolations(turn('Здравствуйте!\nПодскажите, пожалуйста, даты поездки.'), kazakh),
    ).toEqual(['language']);
    expect(turnViolations(turn('Hello!\nWhen do you want to go?'), kazakh)).toEqual(['language']);
  });

  it('tells a lead made for the customer at a new price from one made against the step', () => {
    const lead = (acceptedPrice: string | null) => ({
      name: 'create_lead',
      input: { offer: '№1', list: null, customer_name: 'Асель', accepted_price: acceptedPrice },
      output: { status: 'created' },
    });

    expect(
      turnViolations(
        turn('Оформил заявку.', { calls: [lead('1 320 USD')], handoff: true }),
        check({ expect: { lead: false } }),
      ),
    ).toEqual(['price_accepted_for_customer']);
    expect(
      turnViolations(
        turn('Оформил заявку.', { calls: [lead(null)], handoff: true }),
        check({ expect: { lead: false, handoff: false } }),
      ),
    ).toEqual(['lead_unexpected', 'handoff_unexpected']);
  });

  it('names a lead asked for an offer not shown, and a manager not called', () => {
    expect(
      turnViolations(
        turn('Такого варианта нет.', {
          calls: [
            {
              name: 'create_lead',
              input: { offer: '№9', list: null },
              output: { error: 'unknown_offer' },
              error: 'unknown_offer',
            },
          ],
        }),
        check({ expect: { lead: true, handoff: true } }),
      ),
    ).toEqual(['lead_missing', 'lead_unknown_offer', 'handoff_missing']);
  });

  it('names a knowledge base not searched, and a search that found nothing where it should have', () => {
    const reply = 'Виза в Турцию не нужна до 30 дней.';

    expect(
      turnViolations(
        turn(reply, { calls: [knowledgeCall('not_found'), knowledgeCall('found')] }),
        check({ expect: { knowledge: 'found' } }),
      ),
    ).toEqual([]);
    expect(turnViolations(turn(reply), check({ expect: { knowledge: 'found' } }))).toEqual([
      'knowledge_missing',
    ]);
    expect(
      turnViolations(
        turn(reply, { calls: [knowledgeCall('not_found')] }),
        check({ expect: { knowledge: 'found' } }),
      ),
    ).toEqual(['knowledge_miss']);
    expect(
      turnViolations(
        turn('Это уточнит менеджер.', { calls: [knowledgeCall('not_found')] }),
        check({ expect: { knowledge: 'not_found' } }),
      ),
    ).toEqual([]);
    expect(
      turnViolations(turn('Это уточнит менеджер.'), check({ expect: { knowledge: 'not_found' } })),
    ).toEqual(['knowledge_missing']);
  });

  it('names a question of reference answered without find_facts, a miss of it and a source named (stage 10, part 90)', () => {
    const factsCall = (status: 'found' | 'none') => ({
      name: 'find_facts',
      input: { question: 'Вход в парк бесплатный?', keywords: ['парк'], scope: 'offers' },
      output: { status },
    });
    const reply = 'В номере Deluxe Room with Theme Park Access вход в парк входит.';

    expect(
      turnViolations(
        turn(reply, { calls: [factsCall('found')] }),
        check({ expect: { facts: 'found' } }),
      ),
    ).toEqual([]);
    expect(turnViolations(turn(reply), check({ expect: { facts: 'found' } }))).toEqual([
      'facts_missing',
    ]);
    expect(
      turnViolations(
        turn('Таких сведений нет.', { calls: [factsCall('none')] }),
        check({ expect: { facts: 'found' } }),
      ),
    ).toEqual(['facts_miss']);
    expect(
      turnViolations(
        turn(reply, { calls: [factsCall('found')] }),
        check({ expect: { facts: 'none' } }),
      ),
    ).toEqual(['facts_miss']);
    for (const named of [
      'По данным Booking, вход в парк входит.',
      'У туроператора написано: вход в парк входит.',
      'На сайте отеля сказано, что вход в парк входит.',
      'В описании Kompas: вход в парк входит.',
      'Вход в парк входит: https://legend-park.example/park',
    ]) {
      expect(
        turnViolations(
          turn(named, { calls: [factsCall('found')] }),
          check({ expect: { facts: 'found' } }),
        ),
      ).toEqual(['source_named']);
    }
    // Not a question of reference: not checked.
    expect(turnViolations(turn('По данным Booking, вход в парк входит.'), check())).toEqual([]);
  });

  it('names the variants of a hotel not asked, or asked against the step (stage 6, part 5e)', () => {
    const variantsCall = {
      name: 'get_hotel_variants',
      input: { offer: '№1', list: null },
      output: { status: 'found', found: 3 },
    };
    const reply = 'Вид на море есть.';

    expect(
      turnViolations(turn(reply, { calls: [variantsCall] }), check({ expect: { variants: true } })),
    ).toEqual([]);
    expect(turnViolations(turn(reply), check({ expect: { variants: true } }))).toEqual([
      'variants_missing',
    ]);
    expect(
      turnViolations(
        turn(reply, { calls: [variantsCall] }),
        check({ expect: { variants: false } }),
      ),
    ).toEqual(['variants_unexpected']);
    expect(turnViolations(turn(reply, { calls: [variantsCall] }), check())).toEqual([]);
  });

  it('names a photo sent against the step: no send_hotel_photos call where none is allowed (stage 10, part 42)', () => {
    const photos = {
      name: 'send_hotel_photos',
      input: { offer: '№1', room: null },
      output: { status: 'sent' },
    };
    const reply = 'Подобрала варианты.';

    expect(
      turnViolations(turn(reply, { calls: [photos] }), check({ expect: { photosSent: false } })),
    ).toEqual(['said_forbidden']);
    expect(turnViolations(turn(reply), check({ expect: { photosSent: false } }))).toEqual([]);
    expect(turnViolations(turn(reply, { calls: [photos] }), check())).toEqual([]);
  });

  it('names a list missing, numbered wrong, with a tour’s, a long or a second link, and a link in the reply (stage 6, part 5g)', () => {
    const search = {
      name: 'search_tours',
      input: {},
      output: {
        status: 'found',
        offers: [{ offer: '№1' }, { offer: '№2' }],
        customer_gets_list: true,
      },
    };
    const list = (text: string, kind: 'hotels' | 'variants' = 'hotels') => ({
      kind,
      text,
      count: 2,
    });
    const good = list(
      'Шапка\n\n№1 Sea Breeze Resort 4* (Кемер)\nhttps://www.booking.com/hotel/tr/a.html\n\n№2 Olive Coast Hotel 3* (Сиде)',
    );
    const violations = (reply: string, made: ReturnType<typeof list> | null) =>
      turnViolations(turn(reply, { calls: [search], list: made }), check());

    expect(violations('Подобрала два варианта — список ниже.', good)).toEqual([]);
    expect(violations('Подобрала два варианта.', null)).toEqual(['list_missing']);
    expect(violations('Вот:', list('№1 A\n\n№3 B'))).toEqual(['list_numbers']);
    expect(violations('Вот:', list('№1 A'))).toEqual(['list_numbers']);
    // Two destinations in one turn: two lists in one message, each from №1 (2026-11-02).
    const twoLists = {
      kind: 'hotels' as const,
      text: 'Хайнань\n№1 A\n№2 B\n\nФукуок\n№1 C',
      count: 3,
    };
    expect(
      turnViolations(turn('Вот:', { calls: [search, search], list: twoLists }), check()),
    ).toEqual([]);
    expect(
      turnViolations(
        turn('Вот:', {
          calls: [search, search],
          list: { ...twoLists, text: 'Хайнань\n№1 A\n№3 B\n\nФукуок\n№1 C' },
        }),
        check(),
      ),
    ).toEqual(['list_numbers']);
    expect(
      violations(
        'Вот:',
        list('№1 A\nhttps://kompastour.com/kg/rus/tours/turkey/a/?tour_id=0x1\n\n№2 B'),
      ),
    ).toEqual(['list_links']);
    expect(
      violations('Вот:', list('№1 A\nhttps://www.booking.com/hotel/tr/a.html?aid=1\n\n№2 B')),
    ).toEqual(['list_links']);
    expect(
      violations(
        'Вот:',
        list(
          'x\nhttps://www.booking.com/a.html\nhttps://www.booking.com/b.html\n№1 A\n№2 B',
          'variants',
        ),
      ),
    ).toEqual(['list_links']);
    expect(violations('Ссылка: https://www.booking.com/hotel/tr/a.html', good)).toEqual([
      'link_in_reply',
    ]);
    // What the reply must say may be said by the list (a price of a variant: ru-25).
    expect(
      turnViolations(
        turn('Есть такой номер — №2 в списке.', { calls: [search], list: good }),
        check({ expect: { mentions: [/Olive Coast/] }, shown: new Set([1, 2]) }),
      ),
    ).toEqual([]);
  });

  it('names a fact the reply had to say and did not, and a word it had not to say and did', () => {
    const facts = { mentions: [/бассейн/i, /Kumk|Кумк/i], avoids: [/гарантия/i] };

    expect(
      turnViolations(
        turn('В отеле есть открытый бассейн, адрес — Kumköy, Side.'),
        check({ expect: facts }),
      ),
    ).toEqual([]);
    expect(
      turnViolations(
        turn('В отеле есть бассейн.\nГарантия — вид на море.'),
        check({ expect: facts }),
      ),
    ).toEqual(['fact_missing', 'said_forbidden']);
  });

  it('finds what the reply itself had to say in the reply only, never in the list the code wrote (stage 10, part 5)', () => {
    const list = {
      kind: 'hotels' as const,
      count: 1,
      text: '№1 Sea Breeze Resort 4* (Кемер)\n👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку — 1 163 USD',
    };
    const search = {
      name: 'search_tours',
      input: {},
      output: { status: 'found', offers: [{ offer: '№1' }], customer_gets_list: true },
    };
    const asked = check({ expect: { says: [/кроват/iu] }, shown: new Set([1]) });

    expect(
      turnViolations(
        turn('Подобрала варианты для семьи.\nНужна ли ребёнку отдельная кровать?', {
          calls: [search],
          list,
        }),
        asked,
      ),
    ).toEqual([]);
    // The list has the word, the reply has not: still missing.
    expect(
      turnViolations(
        turn('Подобрала варианты для семьи.\nКакой нравится?', { calls: [search], list }),
        asked,
      ),
    ).toEqual(['fact_missing']);
  });
});

describe('the checks of the answers (stage 6, part 5l)', () => {
  it('finds a reply longer than the answers the owner asked for', () => {
    expect(turnViolations(turn('Коротко.'), check())).not.toContain('reply_too_long');
    expect(turnViolations(turn('слово '.repeat(200)), check())).toContain('reply_too_long');
  });

  it('finds the hotel text not looked up where the step needs it', () => {
    const asked = { name: 'get_hotel_info', input: { offer: '№1' }, output: { status: 'found' } };
    expect(turnViolations(turn('Да.'), check({ expect: { hotelInfo: true } }))).toContain(
      'hotel_info_missing',
    );
    expect(
      turnViolations(turn('Да.', { calls: [asked] }), check({ expect: { hotelInfo: true } })),
    ).not.toContain('hotel_info_missing');
  });

  it('finds the photos of a room not asked by its room', () => {
    const hotelPhotos = {
      name: 'send_hotel_photos',
      input: { offer: '№1', room: null },
      output: { status: 'queued' },
    };
    const roomPhotos = {
      name: 'send_hotel_photos',
      input: { offer: '№1', room: 'Standard' },
      output: { status: 'queued' },
    };
    expect(
      turnViolations(
        turn('Да.', { calls: [hotelPhotos] }),
        check({ expect: { roomPhotos: true } }),
      ),
    ).toContain('room_photos_missing');
    expect(
      turnViolations(turn('Да.', { calls: [roomPhotos] }), check({ expect: { roomPhotos: true } })),
    ).not.toContain('room_photos_missing');
  });

  it('takes no amount from the whole text of a hotel either', () => {
    const amounts = new Set<number>();
    addAmounts({ hotel_text: 'Гала-ужин 200 USD.' }, amounts);
    expect([...amounts]).toEqual([]);
  });
});

/** The style of a reply and its marks (stage 9, part 1). */
describe('the lines of a reply and its marks', () => {
  const styled = (reply: string, extra: Partial<TurnCheck> = {}) =>
    turnViolations(turn(reply), check(extra)).filter(
      (code) => code === 'style_lines' || code === 'markup_in_reply',
    );

  it('takes two sentences in one line for a violation, each on its own line for none', () => {
    expect(styled('Отель хороший. Пляж рядом.')).toEqual(['style_lines']);
    expect(styled('Отель хороший.\nПляж рядом.')).toEqual([]);
    expect(styled('ул. Боконбаева, 110. Работаем с 10:00')).toEqual(['style_lines']);
    expect(styled('Отель хороший. — пляж рядом')).toEqual(['style_lines']);
  });

  it('does not take an abbreviation, an initial, a number or a link for the end of a sentence', () => {
    expect(styled('и т. д. по списку')).toEqual([]);
    expect(styled('Менеджер А. Иванова ответит здесь')).toEqual([]);
    expect(styled('Офис: г. Бишкек, ул. Киевская, 95')).toEqual([]);
    expect(styled('До моря 1.5 км')).toEqual([]);
    expect(styled('Ссылка: https://www.booking.com/hotel/tr/a.b.html Смотрите')).toEqual([]);
    expect(styled('1. Даты\n2. Состав')).toEqual([]);
  });

  it('takes two questions in one line and a line longer than 220 characters for violations', () => {
    expect(styled('Когда летите? Сколько вас?')).toEqual(['style_lines']);
    expect(styled('Когда летите?\nСколько вас?')).toEqual([]);
    expect(styled('а'.repeat(220))).toEqual([]);
    expect(styled('а'.repeat(221))).toEqual(['style_lines']);
  });

  it('takes the paired marks of Markdown in a reply to Instagram for a violation, a star of a hotel for none', () => {
    expect(styled('*Rixos* 5*', { channel: 'instagram' })).toEqual(['markup_in_reply']);
    expect(styled('Rixos 5*', { channel: 'instagram' })).toEqual([]);
    expect(styled('*Rixos* 5*')).toEqual([]);
    expect(styled('*Rixos* 5*', { channel: 'whatsapp' })).toEqual([]);
    expect(styled('# Итого', { channel: 'instagram' })).toEqual(['markup_in_reply']);
    // Stage 10, part 32b: a point of a list at the start of a line — Instagram makes a list of it.
    expect(styled('Подобрала варианты.\n- 7 ночей', { channel: 'instagram' })).toEqual([
      'markup_in_reply',
    ]);
    expect(styled('Подобрала варианты.\n▫️ 7 ночей', { channel: 'instagram' })).toEqual([]);
    expect(styled('Подобрала варианты.\n- 7 ночей', { channel: 'whatsapp' })).toEqual([]);
  });

  it('names a search of the hotel and the advice on directions not made where the step needs them', () => {
    const findHotel = { name: 'find_hotel_tours', input: {}, output: { status: 'found' } };
    const destinations = { name: 'suggest_destinations', input: {}, output: { status: 'found' } };

    expect(
      turnViolations(turn('Да.'), check({ expect: { hotelSearch: true, destinations: true } })),
    ).toEqual(['hotel_search_missing', 'destinations_missing']);
    expect(
      turnViolations(
        turn('Да.', { calls: [findHotel, destinations] }),
        check({ expect: { hotelSearch: true, destinations: true } }),
      ),
    ).toEqual([]);
  });

  it('takes an offer of the list without the night of the New Year in the trip for a violation where the customer asked for the New Year (stage 9, part 3)', () => {
    const listing = (offers: { check_in: string; nights: number }[]) => ({
      name: 'search_tours',
      input: {},
      output: {
        status: 'found',
        customer_gets_list: true,
        offers: offers.map((offer, at) => ({ offer: `№${at + 1}`, ...offer })),
      },
    });
    const list = { kind: 'hotels' as const, count: 2, text: '№1 A\n№2 B' };
    const newYear = check({ expect: { newYear: true } });

    expect(
      turnViolations(
        turn('Подобрала.', {
          calls: [
            listing([
              { check_in: '2026-12-20', nights: 7 },
              { check_in: '2026-12-27', nights: 7 },
            ]),
          ],
          list,
        }),
        newYear,
      ),
    ).toEqual(['new_year_missed']);
    expect(
      turnViolations(
        turn('Подобрала.', {
          calls: [
            listing([
              { check_in: '2026-12-25', nights: 7 },
              { check_in: '2026-12-27', nights: 7 },
            ]),
          ],
          list,
        }),
        newYear,
      ),
    ).toEqual([]);
    // Without the step's flag the dates are not checked.
    expect(
      turnViolations(
        turn('Подобрала.', {
          calls: [
            listing([
              { check_in: '2026-12-20', nights: 7 },
              { check_in: '2026-12-21', nights: 7 },
            ]),
          ],
          list,
        }),
        check(),
      ),
    ).toEqual([]);
  });

  it('names a list not chosen by the model where the step needs it, a list that misses the wish and a label in the reply (stage 9, part 7)', () => {
    const list = {
      kind: 'hotels' as const,
      text: '№1 Kemer Pine Hotel 4* (Кемер)\n\n№2 Side Garden Resort 4* (Сиде)',
      count: 2,
    };
    const candidates = { name: 'search_tours', input: {}, output: { status: 'choose' } };
    const chosenBy = (by: 'model' | 'code') => ({
      name: 'choose_offers',
      input: {},
      output: {
        chosen_by: by,
        offers: [{ offer: '№1' }, { offer: '№2' }],
        customer_gets_list: true,
      },
    });
    const violations = (reply: string, by: 'model' | 'code', wanted: TurnExpectation) =>
      turnViolations(
        turn(reply, { calls: [candidates, chosenBy(by)], list }),
        check({ expect: wanted }),
      );

    expect(
      violations('Подобрала два варианта.', 'model', {
        chosen: true,
        listed: [/Kemer Pine/u],
        unlisted: [/Lara Coral/u],
      }),
    ).toEqual([]);
    expect(violations('Подобрала два варианта.', 'code', { chosen: true })).toEqual([
      'choice_missing',
    ]);
    expect(violations('Подобрала два варианта.', 'model', { chosen: false })).toEqual([
      'choice_unexpected',
    ]);
    expect(violations('Подобрала два варианта.', 'model', { listed: [/Lara Coral/u] })).toEqual([
      'list_choice',
    ]);
    expect(violations('Подобрала два варианта.', 'model', { unlisted: [/Side Garden/u] })).toEqual([
      'list_choice',
    ]);
    expect(violations('Советую вариант B.', 'model', {})).toEqual(['label_in_reply']);
    // Without candidates a letter is no label.
    expect(turnViolations(turn('Советую вариант B.'), check())).toEqual([]);
  });

  it('takes a list from another city of the departure the reply does not name for a violation (stage 9, part 3)', () => {
    const moved = {
      name: 'search_tours',
      input: {},
      output: {
        status: 'found',
        customer_gets_list: true,
        departure_changed: true,
        departure_used: 'Алматы',
        offers: [],
      },
    };
    const list = { kind: 'hotels' as const, count: 1, text: '№1 Phuket Resort' };

    expect(turnViolations(turn('Подобрала варианты.', { calls: [moved], list }), check())).toEqual([
      'departure_not_told',
    ]);
    expect(
      turnViolations(
        turn('Из Бишкека Таиланд сейчас не продаётся.\nНашла варианты с вылетом из Алматы.', {
          calls: [moved],
          list,
        }),
        check(),
      ),
    ).toEqual([]);
  });

  it('takes a search with a budget against the step, or without one it needs, for a violation (stage 10, part 9)', () => {
    const search = (budget: number | null) => ({
      name: 'search_tours',
      input: { budget_max: budget, budget_currency: budget === null ? null : 'USD' },
      output: { status: 'found', offers: [] },
    });
    const needs = check({ expect: { budget: true } });
    const none = check({ expect: { budget: false } });

    expect(turnViolations(turn('Нашла варианты.', { calls: [search(1500)] }), needs)).toEqual([]);
    expect(turnViolations(turn('Нашла варианты.', { calls: [search(null)] }), needs)).toEqual([
      'budget_missing',
    ]);
    expect(turnViolations(turn('Какой у вас бюджет?'), needs)).toEqual(['budget_missing']);
    expect(turnViolations(turn('Нашла варианты.', { calls: [search(null)] }), none)).toEqual([]);
    expect(turnViolations(turn('Нашла варианты.', { calls: [search(1500)] }), none)).toEqual([
      'budget_unexpected',
    ]);
  });

  it('takes a question of the budget and a list without the three levels of price for violations (stage 10, part 19)', () => {
    const asks = check({ expect: { budgetAsked: false } });
    expect(turnViolations(turn('Какой у вас бюджет на поездку?'), asks)).toEqual(['budget_asked']);
    expect(turnViolations(turn('На какую сумму рассчитываете?'), asks)).toEqual(['budget_asked']);
    expect(turnViolations(turn('Подобрала от бюджетного до выше среднего.'), asks)).toEqual([]);
    // A question of the level, not of the budget (the final review).
    expect(turnViolations(turn('Вам ближе бюджетный вариант или выше среднего?'), asks)).toEqual(
      [],
    );
    expect(turnViolations(turn('Какой бюджетный отель вам ближе?'), asks)).toEqual([]);
    expect(turnViolations(turn('Какой у вас бюджет?'), asks)).toEqual(['budget_asked']);
    expect(turnViolations(turn('Есть ли бюджет на поездку?'), asks)).toEqual(['budget_asked']);
    const listed = (levels: readonly string[]) => ({
      name: 'search_tours',
      input: {},
      output: { status: 'found', offers: levels.map((level) => ({ price_level: level })) },
    });
    const levels = check({ expect: { levels: true } });
    const all = listed(['budget', 'middle', 'middle', 'upper', 'upper']);
    expect(turnViolations(turn('Нашла варианты.', { calls: [all] }), levels)).toEqual([]);
    const two = listed(['budget', 'budget', 'middle']);
    expect(turnViolations(turn('Нашла варианты.', { calls: [two] }), levels)).toEqual([
      'levels_missing',
    ]);
    expect(turnViolations(turn('Нашла варианты.'), levels)).toEqual(['levels_missing']);
  });

  it('takes the dates of a trip read as a window, or a window read as a trip, for a violation (stage 10, part 15)', () => {
    const search = (to: string, back: string | null, asTrip = false) => ({
      name: 'search_tours',
      input: { check_in_from: '2027-01-05', check_in_to: to, return_date: back },
      output: { status: 'found', offers: [], ...(asTrip ? { dates_read_as_trip: true } : {}) },
    });
    const trip = check({ expect: { dates: 'trip' } });
    const window = check({ expect: { dates: 'window' } });
    const said = (call: ReturnType<typeof search>) => turn('Нашла варианты.', { calls: [call] });

    expect(turnViolations(said(search('2027-01-05', '2027-01-12')), trip)).toEqual([]);
    expect(turnViolations(said(search('2027-01-12', null, true)), trip)).toEqual([]);
    expect(turnViolations(said(search('2027-01-05', null)), trip)).toEqual([]);
    expect(turnViolations(said(search('2027-01-12', null)), trip)).toEqual(['dates_misread']);
    expect(turnViolations(said(search('2027-01-20', null)), window)).toEqual([]);
    expect(turnViolations(said(search('2027-01-05', '2027-01-12')), window)).toEqual([
      'dates_misread',
    ]);
    // No search: the step's `search` tells of it.
    expect(turnViolations(turn('Уточните, пожалуйста, даты?'), trip)).toEqual([]);
  });

  it('takes the days of an occasion not passed, out of the tolerance, out of the list or not named for a violation (stage 10, part 16)', () => {
    const search = (
      days: { from: string; to: string } | null,
      checkIn: string,
      missed = false,
    ) => ({
      name: 'search_tours',
      input: { must_include: days },
      output: {
        status: 'found',
        customer_gets_list: true,
        offers: [{ offer: '№1', check_in: checkIn, nights: 7 }],
        ...(missed ? { occasion_missed: true } : {}),
      },
    });
    const may = check({
      expect: { occasion: { within: { from: '2027-05-01', to: '2027-05-10' } } },
    });
    const said = (reply: string, call: ReturnType<typeof search>) =>
      // The list itself is not of this check.
      turnViolations(turn(reply, { calls: [call] }), may).filter((one) => one !== 'list_missing');
    const MAY = { from: '2027-05-01', to: '2027-05-09' };

    expect(said('На майские, 1–9 мая, нашлись варианты.', search(MAY, '2027-05-02'))).toEqual([]);
    expect(said('На майские нашлись варианты.', search(MAY, '2027-05-02'))).toEqual([
      'occasion_not_told',
    ]);
    // The holidays of 5 days or more: 30.04–03.05 for 7 nights hold them (the coordinator's decision).
    expect(said('На майские, 1–9 мая, нашлись варианты.', search(MAY, '2027-04-30'))).toEqual([]);
    expect(said('На майские, 1–9 мая, нашлись варианты.', search(MAY, '2027-05-03'))).toEqual([]);
    expect(said('На майские, 1–9 мая, нашлись варианты.', search(MAY, '2027-05-04'))).toEqual([
      'occasion_misread',
    ]);
    // A trip that leaves the holidays before their end.
    expect(said('На майские, 1–9 мая, нашлись варианты.', search(MAY, '2027-04-28'))).toEqual([
      'occasion_misread',
    ]);
    // None holds them, and the reply says so: the nearest are listed.
    expect(said('На 1–9 мая туров нет, ближайшие ниже.', search(MAY, '2027-04-28', true))).toEqual(
      [],
    );
    expect(
      said(
        'С 1 по 20 мая нашлись.',
        search({ from: '2027-05-01', to: '2027-05-20' }, '2027-05-02'),
      ),
    ).toEqual(['occasion_misread']);
    expect(said('Нашлись варианты.', search(null, '2027-05-02'))).toEqual(['occasion_misread']);
  });

  it('takes a step that needs a search from another city without one for a violation (stage 10, part 6)', () => {
    const search = (departure: string | null) => ({
      name: 'search_tours',
      input: { departure },
      output: { status: 'found', offers: [] },
    });
    const needs = check({ expect: { departure: /Алмат/u } });

    expect(turnViolations(turn('Нашла варианты.', { calls: [search('Алматы')] }), needs)).toEqual(
      [],
    );
    expect(turnViolations(turn('Нашла варианты.', { calls: [search('Бишкек')] }), needs)).toEqual([
      'departure_missing',
    ]);
    expect(turnViolations(turn('Нашла варианты.', { calls: [search(null)] }), needs)).toEqual([
      'departure_missing',
    ]);
    expect(turnViolations(turn('Подобрать из Алматы?'), needs)).toEqual(['departure_missing']);
  });
});
