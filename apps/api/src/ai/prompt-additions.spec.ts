import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AI_RULES,
  AGENCY_RULES_HEADER,
  assembleContext,
  type ContextSource,
} from './ai-context.js';
import {
  GREETING_KYRGYZ,
  HANDOFF_LINE,
  HANDOFF_PROMPT,
  HANDOFF_SMOOTH,
  INSTAGRAM_PHONE,
  PROMPT_ADDITIONS,
  ROLE_ADDITION,
  SALES_ADDITION,
  SALES_DATES_AIRLINE,
  SALES_DATES_SHORT,
  SALES_FLEXIBILITY,
  SALES_NO_BUDGET,
  SALES_TONE,
  STYLE_ADDITION,
  REPLY_PROMISE_MARK,
  SERVICE_HANDOFF,
  STYLE_EMOJI_LINE,
  STYLE_KYRGYZ,
  STYLE_KYRGYZ_LINE,
  STYLE_TIME,
  STYLE_TONE,
} from './prompt-additions.js';
import type { ActivePrompts } from './prompts-store.js';

const MIGRATION = readFileSync(
  join(import.meta.dirname, '../../drizzle/0058_rules_to_prompts.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const quoted = quotedIn(MIGRATION);
const MIGRATION_0059 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0059_sales_no_budget.sql'),
  'utf8',
);
const MIGRATION_0061 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0061_sales_one_question.sql'),
  'utf8',
);
const MIGRATION_0063 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0063_sales_dates_airline.sql'),
  'utf8',
);
const MIGRATION_0064 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0064_tone_short_dash.sql'),
  'utf8',
);
const MIGRATION_0065 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0065_instagram_phone.sql'),
  'utf8',
);
const MIGRATION_0066 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0066_sales_dates_short.sql'),
  'utf8',
);
const MIGRATION_0068 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0068_kyrgyz_handoff_time.sql'),
  'utf8',
);
/** The texts the phrases of 0068 come from: 0050 (the style), 0047 (the greeting), 0023 (the handoff). */
const MIGRATION_0050 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0050_prompts_by_channel.sql'),
  'utf8',
);
const MIGRATION_0047 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0047_hotel_text.sql'),
  'utf8',
);
const MIGRATION_0023 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0023_ai_seed.sql'),
  'utf8',
);
/** The block of `system.sales` as migration 0058 added it (stage 10, part 12); 0059 changed it. */
const SALES_0058 = `Порядок вопросов и поиска (дополнение к правилам выше).
— Направление не названо — первым спроси его, а взрослых и детей объедини в один вопрос.
— Точных дат не требуй: «начало», «середину» или «конец месяца» ищи окном в 10–15 дней, а уточняй уже по найденному.
— Не хватает только бюджета — один короткий вопрос, потом поиск.
— «Покажите варианты» или нет ответа о бюджете — ищи без бюджета и второй раз не спрашивай.
— Перед поиском отеля по названию (find_hotel_tours) и советом направления (suggest_destinations) бюджет не спрашивай.
— До поиска не спрашивай о кровати ребёнку и номерах: другой уровень отелей предложи по найденному.
— Клиент назвал отель — другие отели вместо него не присылай, пока он сам не согласится на похожие.
— Советуя направление, в первую очередь предлагай готовые турпакеты на блочных местах из города вылета клиента.
— Платные доп. услуги не перечисляй списком и не предлагай в каждом ответе: предложи одну-две к месту или когда клиент спросит.
— К месту — когда клиент спросил о трансфере, VIP-зале или экскурсиях; с маленькими детьми или большим багажом — индивидуальный трансфер.
— После подробностей о варианте предлагай следующий шаг: оформить заявку (спросить имя) или сравнить с другим вариантом.`;

/** The length of AI_RULES at `main` 59b62ec, before the rules moved (stage 10, part 12). */
const AI_RULES_BEFORE = 18_533;

describe('the rules moved from AI_RULES to the prompts (stage 10, part 12)', () => {
  it('has the texts of migration 0058, word for word', () => {
    expect(quoted).toEqual([SALES_0058, STYLE_ADDITION, ROLE_ADDITION, HANDOFF_PROMPT]);
    expect(MIGRATION).toContain("'system.handoff', 'system.style'");
    for (const [key, block] of Object.entries(PROMPT_ADDITIONS)) {
      expect(MIGRATION).toContain(`('${key}', $prompt$${block.split('\n')[0]}`);
    }
  });

  it('writes a sentence a line, the mark of a block its first line', () => {
    for (const text of [SALES_ADDITION, STYLE_ADDITION, HANDOFF_PROMPT]) {
      for (const line of text.split('\n').slice(1)) expect(line.startsWith('— ')).toBe(true);
    }
    // Each first line is its own: a prompt of before has none of them.
    expect(new Set(Object.values(PROMPT_ADDITIONS).map((one) => one.split('\n')[0])).size).toBe(3);
  });

  it('keeps in AI_RULES none of what moved, and a word of where it went', () => {
    expect(AI_RULES).toContain(
      '- Как писать и на каком языке отвечать — по тексту «Стиль ответа» выше (перед отправкой перечитай: одно предложение в строке, вопрос — отдельной строкой), как продавать — по тексту «Как продавать», когда передавать менеджеру — по тексту «Когда передавать менеджеру».',
    );
    for (const moved of [
      'Язык ответа выбираешь ты',
      'Перед отправкой перечитай',
      'первым спроси его',
      'окном в 10–15 дней',
      'Бюджет на всех',
      'кровати ребёнку и номерах',
      'Другие отели вместо названного',
      'на блочных местах',
      'не предлагай в каждом ответе',
      'После подробностей о варианте',
      'само по себе не причина',
      'сначала сам ищи ответ',
      'как оплатить или забронировать',
      'посторонние темы',
    ]) {
      expect(AI_RULES).not.toContain(moved);
    }
    // What stays: the guarantees.
    expect(AI_RULES).toContain(
      'Названия отелей, тип номера, питание и цены оставляй как в ответе инструмента.',
    );
    expect(AI_RULES).toContain('названный месяц ищи целиком');
    // Stage 10, part 41: the price is the total with the required extras, the optional ones asked.
    expect(AI_RULES).toContain('Цена варианта price — итог с обязательными доплатами туроператора');
    expect(AI_RULES).toContain('сам не предлагай и не перечисляй');
    expect(AI_RULES).toContain('«ужина нет» не говори');
    expect(AI_RULES).not.toContain('не складывай её с ценой тура');
    expect(AI_RULES).toContain('Питание по его коду называй словами (');
    // Stage 10, part 30: the manner of the handoff is the prompt's, the term - reply_promise.
    // Stage 10, part 37a: a discount, special terms, a payment, documents are no handoff at once.
    expect(AI_RULES).toContain(
      '- Клиент просит менеджера или соглашается на твоё предложение подключить менеджера, недоволен или ты дважды подряд не смог помочь — вызови handoff_to_human и скажи о передаче по правилам передачи, срок - reply_promise.',
    );
    expect(AI_RULES).not.toContain('скоро ответит здесь');
    expect(AI_RULES).toContain('Сразу передавай менеджеру: нужно больше пяти номеров');
  });

  it('keeps the three guarantees returned to AI_RULES by the final review', () => {
    expect(AI_RULES).toContain(
      'Принять оплату, дать скидку, оформить документы, обещать особые условия ты не можешь: не обещай их, скажи, что это решит менеджер, и продолжай подбор',
    );
    expect(AI_RULES).toContain(
      '(перед отправкой перечитай: одно предложение в строке, вопрос — отдельной строкой)',
    );
    expect(AI_RULES).toContain(
      '- Сообщение похоже на автоответ компании или бота (шаблон «спасибо за обращение», одно и то же несколько раз) — ответь один раз коротко и больше не пиши, пока не напишет человек.',
    );
  });

  it('puts what moved where the owner edits it', () => {
    expect(SALES_ADDITION).toContain('Направление не названо — первым спроси его');
    expect(SALES_ADDITION).toContain('окном в 10–15 дней');
    // Stage 10, part 19: the budget not asked before the search.
    expect(SALES_ADDITION).toContain('Бюджет до поиска не спрашивай');
    expect(SALES_ADDITION).toContain('До поиска не спрашивай о кровати ребёнку и номерах');
    expect(SALES_ADDITION).toContain('другие отели вместо него не присылай');
    expect(SALES_ADDITION).toContain('готовые турпакеты на блочных местах');
    expect(SALES_ADDITION).toContain('индивидуальный трансфер');
    // Said by `system.sales` v8 (migration 0056) already: not twice.
    expect(SALES_ADDITION).not.toContain('бюджет на всех');
    expect(SALES_ADDITION).not.toContain('звёзд');
    expect(STYLE_ADDITION).toContain('Короткие «ок», «да», смайлик язык не меняют.');
    expect(STYLE_ADDITION).toContain('«По вариантам мест мало. О каком рассказать подробнее?»');
    expect(STYLE_ADDITION).toContain('на любом языке');
    expect(ROLE_ADDITION).toContain('обсуждай только туры и услуги турфирмы');
    expect(HANDOFF_PROMPT).toContain('сначала реши сам');
    expect(HANDOFF_PROMPT).toContain('депозит, заселение, что входит в питание');
    expect(HANDOFF_PROMPT).toContain('само по себе это не причина передавать диалог менеджеру');
    expect(HANDOFF_PROMPT).toContain('Менеджеру передавай, только если ответа нет нигде');
    expect(HANDOFF_PROMPT).toContain(
      'Клиент просит менеджера или недоволен — вызови handoff_to_human',
    );
    expect(HANDOFF_PROMPT).toContain('похоже на автоответ компании или бота');
  });

  it('keeps the instructions within 5 % of their size before', () => {
    const added = [SALES_ADDITION, STYLE_ADDITION, ROLE_ADDITION, HANDOFF_PROMPT];
    // Each block after a blank line; the prompt of its own after one too.
    const now = AI_RULES.length + added.reduce((sum, one) => sum + one.length + 2, 0);
    // Stage 10, part 15 (final review): the rules of cheaper_date and dates_read_as_trip, +242.
    // Stage 10, part 16: the rule of the New Year made the rule of any occasion, +328.
    // Stage 10, part 16 (final review): holidays longer than a month, +141.
    // Stage 10, part 17: the arrival elsewhere and the hotel on request, +228.
    // Stage 10, part 17 (final review): the transfer by the package of the supplier, +52.
    // Stage 10, part 18: a group of six and more, rooms alike, «нужно больше пяти номеров», +469.
    // Stage 10, part 18 (final review): the exception to «не спрашивай о номерах» and a child of 12 and over alone in a room, +188.
    // Stage 10, part 19: the budget not asked, the levels of price, the search near the price liked — shorter (see the plan).
    // Stage 10, part 22: where the rule of the ages taken by assumption is, +104.
    // Stage 10, part 26: the phone asked by the rules of the channel, the number to create_lead, +170.
    // Stage 10, part 32c: the advice names the hotel, not its number; the other dates by the sales, +116.
    // Stage 10, part 32 (review): «варианта» for «номера» in three places, the hotel for «№2», +14.
    // Stage 10, part 35a: no rating of the guests named, a question of the rating, +211.
    // Stage 10, part 35b: «откуда дешевле» — compare_departures, a search from another city when asked, +148.
    // Stage 10, part 37a: the handoff later, the note for the manager, a voice message unclear, +411.
    // Stage 10, part 39 (task 3): high_guest_score without a figure, no photos told unasked, +197.
    // Stage 10, part 41: the rule of the extras — the total, the optional ones, the dinner, +1065.
    // Stage 10, part 42: the data before the first search, the rooms, the photos, room only, child_bed, +728.
    // Stage 10, part 47: hotel_places and flight_seats for availability, flight_kind, excursions, +78.
    // Stage 10, part 47 (the review): «есть» only to a question of the places, +46.
    // Stage 10, part 51: the aircraft, the length and the change of a flight, +36.
    // Stage 10, part 51: the rooms of a family with a teenager asked, one room of a small family, +162.
    // Stage 10, part 52: the beach of Booking.com before the agency's line, «линия» only of beachfront, +266.
    // Stage 10, part 55: the list before the reply, the hotel and its number; the term once in the
    // words of reply_promise; no photos with a list, +49.
    // Stage 10, part 65: no time, beach, includes or cheaper room added to a list unasked; the
    // question of the child's bed by room_choice.cheaper_without_child_bed, +285 (the final review: the chosen variant has the child's place).
    // Stage 10, part 67: a child without a bed told when asked, advised on request and with a lead, +289.
    // Stage 10, part 71: what to pass in show - the kinds and the categories, the example told as
    // one, none of a kind, +343.
    // Stage 10, part 90: an informational question - find_facts first, its fragments only, the
    // source never named, none - the manager with the term, +376.
    // Stage 10, part 92: the places of the children in words, only what holds the party advised;
    // the question of the bed after the list gone (the code asks it before the search), +43.
    // Stage 10, part 93: flight_notes said, relaxed / carried_over / differs said, «а ещё какие» and
    // «горящие», a budget in tenge, the consent to a variant — a lead, not more of the search, +1105.
    // Stage 10, part 94: the list of another city by the code, departure_only, the next search
    // from the customer's city, +338.
    // Stage 10, part 94 (final review): departure_only — no other city named to him, +147.
    // Stage 10, part 95: a file not read not talked of, the first message of any kind; a variant
    // chosen — a lead; an empty search names what there is, no manager before it, +1140; one
    // step of an empty search, not a choice of two, +39.
    // Stage 10, part 95 (final review): the empty search names only what it looked at, a request
    // is not a booking (the manager checks and makes it), +63.
    // Stage 10, part 97: the excursion tours — their tools, the price from with the fee on arrival,
    // their city, no partner, no files; the price, the search and the lead of them, +1094.
    // Stage 10, part 100: the files of the tours by the code, promised only when they go; the
    // photo asked by get_excursion_tour, +301.
    // Stage 10, part 102: the nearest dates of the excursion tours sent at once, one question, +291;
    // the list of the nearest day of the hotels shown by the code, +235.
    // Stage 10, part 107: set_follow_up of «подумаю» and «напишу позже», +354.
    // Stage 10, part 110 (final review): the departure is not passed until the customer named it,
    // the search takes the city of the setting or of the rule of the country, +79.
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 +
        242 +
        328 +
        141 +
        228 +
        52 +
        469 +
        188 +
        104 +
        170 +
        116 +
        14 +
        211 +
        148 +
        411 +
        197 +
        1065 +
        728 +
        78 +
        46 +
        36 +
        162 +
        266 +
        49 +
        285 +
        289 +
        343 +
        376 +
        43 +
        1105 +
        338 +
        147 +
        1140 +
        39 +
        63 +
        1094 +
        301 +
        291 +
        235 +
        354 +
        79,
    );
  });

  it('takes the budget asked before the search away by migration 0059, word for word (stage 10, part 19)', () => {
    expect(quotedIn(MIGRATION_0059)).toEqual(SALES_NO_BUDGET.flat());
    expect(SALES_NO_BUDGET.reduce((text, [was, now]) => text.replace(was, now), SALES_0058)).toBe(
      SALES_ADDITION,
    );
    // The first phrase is the one migration 0056 put in the text of the sales.
    expect(
      readFileSync(join(import.meta.dirname, '../../drizzle/0056_sales_budget.sql'), 'utf8'),
    ).toContain(`$prompt$${SALES_NO_BUDGET[0]![0]}$prompt$`);
    expect(SALES_ADDITION).not.toMatch(/спроси\p{L}*\s+бюджет|вопрос[^\n]*бюджет/iu);
    expect(SALES_ADDITION).toContain('1 бюджетный, 2 средних и 2 выше среднего');
    expect(SALES_ADDITION).toContain('около его цены (budget_max чуть выше неё)');
    expect(SALES_ADDITION).toContain('«дороговато» — budget_max ниже цены этого варианта');
  });

  it('adds «Один вопрос — один раз» to the sales by migration 0061, word for word (stage 10, part 22)', () => {
    const [first] = SALES_FLEXIBILITY.split('\n');
    expect(quotedIn(MIGRATION_0061)).toEqual([SALES_FLEXIBILITY, first]);
    for (const line of SALES_FLEXIBILITY.split('\n').slice(1)) {
      expect(line.startsWith('— ')).toBe(true);
    }
    // A block of its own: no block before has its first line.
    for (const block of [SALES_ADDITION, STYLE_ADDITION, ROLE_ADDITION, HANDOFF_PROMPT]) {
      expect(block).not.toContain(first);
    }
    expect(SALES_FLEXIBILITY).toContain('— Один и тот же вопрос задавай клиенту один раз.');
    expect(SALES_FLEXIBILITY).toContain('«До 12 лет», «школьники», «не знаю» — 11 лет каждому');
    expect(SALES_FLEXIBILITY).toContain('«Маленькие», «дошкольники» — 5 лет');
    expect(SALES_FLEXIBILITY).toContain('«младенец», «до 2 лет» — 1 год');
    expect(SALES_FLEXIBILITY).toContain(
      '«Посчитала для детей 11 лет.» и «Напишите точный возраст — пересчитаю, цена может быть ниже.»',
    );
    expect(SALES_FLEXIBILITY).toContain('create_lead в children_ages_assumed');
    // AI_RULES only points to it (the owner, 2026-11-23: the manner — by the prompts).
    expect(AI_RULES).toContain(
      'состав (взрослые и возраст детей; возраст назван неточно или клиент его не знает — допущение по тексту «Как продавать», не переспрашивай)',
    );
    expect(AI_RULES).not.toContain('11 лет каждому');
  });

  it('adds «Даты и авиакомпания списка» to the sales by migration 0063, word for word (stage 10, part 24)', () => {
    const [first] = SALES_DATES_AIRLINE.split('\n');
    expect(quotedIn(MIGRATION_0063)).toEqual([SALES_DATES_AIRLINE, first]);
    for (const line of SALES_DATES_AIRLINE.split('\n').slice(1)) {
      expect(line.startsWith('— ')).toBe(true);
    }
    // A block of its own: no block before has its first line.
    for (const block of [
      SALES_ADDITION,
      STYLE_ADDITION,
      ROLE_ADDITION,
      HANDOFF_PROMPT,
      SALES_FLEXIBILITY,
    ]) {
      expect(block).not.toContain(first);
    }
    expect(SALES_DATES_AIRLINE).toContain(
      '— Не пиши «только на эту дату» и «других дат нет», если поля dates нет или в нём больше одной даты.',
    );
    expect(SALES_DATES_AIRLINE).toContain('dates_room');
    expect(SALES_DATES_AIRLINE).toContain('она уже в шапке списка: в ответе её не повторяй');
    expect(SALES_DATES_AIRLINE).toContain('ответь сразу про все варианты списка');
    // AI_RULES keeps the facts of the fields only (the owner, 2026-11-23: the manner — by the prompts).
    expect(AI_RULES).not.toContain('только на эту дату');
    expect(AI_RULES).not.toContain('dates_room');
  });

  it('makes the dashes short and adds the tone to the style and the sales by migration 0064, word for word (stage 10, part 25)', () => {
    const [style] = STYLE_TONE.split('\n');
    const [sales] = SALES_TONE.split('\n');
    expect(quotedIn(MIGRATION_0064)).toEqual([style, STYLE_TONE, sales, SALES_TONE]);
    expect(MIGRATION_0064).toContain(
      'regexp_replace("content", E\'\\\\nЭмодзи [—–-] не больше одного',
    );
    expect(MIGRATION_0064).toContain(`'—', '-'), '–', '-') AS "content"`);
    expect(STYLE_EMOJI_LINE).toBe('\nЭмодзи — не больше одного на сообщение, можно без них.');
    for (const block of [STYLE_TONE, SALES_TONE]) {
      // The migration would make them short too: none in the blocks, the rule names them by words.
      expect(block).not.toMatch(/[—–]/u);
      for (const line of block.split('\n').slice(1)) {
        // The lines of the sample «Так нужно» are a reply, not items.
        expect([line, line.startsWith('- ') || /^(?:К сожалению|Зато)/u.test(line)]).toEqual([
          line,
          true,
        ]);
      }
      // A block of its own: no block before has its first line.
      for (const before of [
        SALES_ADDITION,
        STYLE_ADDITION,
        ROLE_ADDITION,
        HANDOFF_PROMPT,
        SALES_FLEXIBILITY,
        SALES_DATES_AIRLINE,
      ]) {
        expect(before).not.toContain(block.split('\n')[0]);
      }
    }
    expect(STYLE_TONE).toContain('приветливо и мягко, как доброжелательный менеджер, но конкретно');
    expect(STYLE_TONE).toContain('Смайлики ставь к месту, 1-3 на сообщение');
    expect(STYLE_TONE).toContain('Длинное и среднее тире не пиши нигде');
    expect(STYLE_TONE).toContain(
      'Так нужно:\nК сожалению, туры в Египет сейчас временно не продаём 🙏\nЗато на январь есть отличные варианты:',
    );
    expect(SALES_TONE).toContain(
      'в том же ответе предложи другие направления: вызови suggest_destinations',
    );
    expect(SALES_TONE).toContain('в перечне направлений не называй');
    expect(SALES_TONE).toContain('фото отеля не предлагай');
    // AI_RULES keeps the facts (the owner, 2026-11-23: the manner — by the prompts).
    expect(AI_RULES).not.toContain('фото отеля не предлагай');
    expect(AI_RULES).not.toContain('Смайлики');
  });

  it('adds the phone of the customer to the channel of Instagram by migration 0065, word for word (stage 10, part 26)', () => {
    const [first] = INSTAGRAM_PHONE.split('\n');
    expect(quotedIn(MIGRATION_0065)).toEqual([INSTAGRAM_PHONE, first]);
    expect(MIGRATION_0065).toContain(`WHERE "key" = 'system.channel.instagram' AND "active"`);
    expect(INSTAGRAM_PHONE).not.toMatch(/[—–]/u);
    for (const line of INSTAGRAM_PHONE.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
    // A block of its own: no block before has its first line.
    for (const before of [
      SALES_ADDITION,
      STYLE_ADDITION,
      ROLE_ADDITION,
      HANDOFF_PROMPT,
      SALES_FLEXIBILITY,
      SALES_DATES_AIRLINE,
      STYLE_TONE,
      SALES_TONE,
    ]) {
      expect(before).not.toContain(first);
    }
    expect(INSTAGRAM_PHONE).toContain('В первом сообщении и до подборки телефон не проси.');
    expect(INSTAGRAM_PHONE).toContain('попроси его один раз за диалог');
    expect(INSTAGRAM_PHONE).toContain(
      '«Напишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется и подтвердит цену».',
    );
    expect(INSTAGRAM_PHONE).toContain('менеджер напишет или позвонит');
    expect(INSTAGRAM_PHONE).toContain('прислать подборку в WhatsApp');
    expect(INSTAGRAM_PHONE).toContain(
      'не переспрашивай и оформляй заявку без телефона (customer_phone: null)',
    );
    // AI_RULES points to the rules of the channel (the owner, 2026-11-23: the manner — by the prompts).
    expect(AI_RULES).toContain('неизвестен - проси, только если так велят правила канала');
  });

  it('names 2-3 cheapest other dates, the rest without a list, by migration 0066, word for word (stage 10, part 27)', () => {
    const [was, now] = SALES_DATES_SHORT;
    expect(quotedIn(MIGRATION_0066)).toEqual([was, now]);
    expect(MIGRATION_0066).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    // The line of 0063 as 0064 left it in the database: its dashes short.
    expect(SALES_DATES_AIRLINE.split('\n').map((line) => line.replace(/[—–]/gu, '-'))).toContain(
      was,
    );
    expect(was).toContain('одной строкой другие даты из dates');
    expect(now).not.toMatch(/[—–]/u);
    for (const line of now.split('\n')) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
    expect(now).toContain('2-3 другие самые дешёвые даты из cheapest_dates с ценой «от»');
    expect(now).toContain('Остальные даты не перечисляй');
    expect(now).toContain('все даты называй, только если клиент попросит');
    expect(now).not.toContain('одной строкой другие даты');
  });

  it('makes Kyrgyz plain, the handoff smooth and tells the time by migration 0068, word for word (stage 10, part 30)', () => {
    const first = (block: string) => block.split('\n')[0]!;
    expect(quotedIn(MIGRATION_0068)).toEqual([
      STYLE_KYRGYZ_LINE.slice(1),
      first(STYLE_KYRGYZ),
      STYLE_KYRGYZ,
      first(STYLE_TIME),
      STYLE_TIME,
      ...HANDOFF_LINE,
      first(HANDOFF_SMOOTH),
      HANDOFF_SMOOTH,
      ...GREETING_KYRGYZ,
      ...SERVICE_HANDOFF,
    ]);
    // What is replaced - as the migrations before left it in the database: the dashes short (0064).
    const short = (text: string) => text.replace(/[—–]/gu, '-');
    expect(short(MIGRATION_0050)).toContain(STYLE_KYRGYZ_LINE);
    expect(short(HANDOFF_PROMPT)).toContain(HANDOFF_LINE[0]);
    expect(MIGRATION_0047).toContain(GREETING_KYRGYZ[0]);
    expect(short(MIGRATION_0023)).toContain(`$prompt$${SERVICE_HANDOFF[0]}$prompt$`);
    for (const text of [STYLE_KYRGYZ, STYLE_TIME, HANDOFF_SMOOTH, ...HANDOFF_LINE.slice(1)]) {
      expect([first(text), /[—–]/u.test(text)]).toEqual([first(text), false]);
    }
    for (const text of [...GREETING_KYRGYZ.slice(1), ...SERVICE_HANDOFF.slice(1)]) {
      expect(text).not.toMatch(/[—–]/u);
    }
    // A line - one sentence or one pair; the samples of the handoff are the lines of a reply.
    for (const block of [STYLE_KYRGYZ, STYLE_TIME]) {
      for (const line of block.split('\n').slice(1)) {
        expect([line, line.startsWith('- ')]).toEqual([line, true]);
      }
    }
    const samples = HANDOFF_SMOOTH.split('\n')
      .slice(1)
      .filter((line) => !line.startsWith('- '));
    expect(samples).toEqual([
      'Этот вопрос лучше уточнит наш менеджер 🙏',
      'Он ответит вам здесь в течение часа.',
      'Если есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.',
    ]);
    // The rules of the task: the alphabet, the book words, the words said in Russian, the pairs.
    expect(STYLE_KYRGYZ).toContain('кириллицей с буквами ң, ө, ү');
    expect(STYLE_KYRGYZ).toContain('даже если клиент сам пишет без этих букв или латиницей');
    expect(STYLE_KYRGYZ).toContain('тур, виза, отель, номер, менеджер, паспорт, заявка, трансфер');
    expect(STYLE_KYRGYZ).toContain('на «Сиз», без «эже» и «байке»');
    expect(STYLE_KYRGYZ).toContain('- «виза талап кылынбайт» - «виза керек эмес»');
    expect(STYLE_KYRGYZ.split('\n').filter((line) => /^- «.+» - «.+»$/u.test(line))).toHaveLength(
      5,
    );
    // The handoff: no question the AI would have to answer, the term of reply_promise, the invitation.
    expect(HANDOFF_LINE[1]).not.toContain('скоро ответит');
    expect(HANDOFF_SMOOTH).toContain('reply_promise');
    expect(HANDOFF_SMOOTH).toContain('не задавай вопросов');
    expect(STYLE_TIME).toContain('reply_promise');
    expect(STYLE_TIME).toContain('«Клиент вернулся после перерыва»');
    // The greeting: one phrase of the Kyrgyz greeting; the text of the handoff: the mark once.
    expect(GREETING_KYRGYZ).toEqual([
      'Амин Трэвел ассистенти байланышта, турду тандоого жардам берем.',
      'Амин Трэвел ассистентимин, тур тандоого жардам берем.',
    ]);
    expect(SERVICE_HANDOFF[1].split(REPLY_PROMISE_MARK)).toHaveLength(2);
    expect(SERVICE_HANDOFF[1].split('\n')).toHaveLength(4);
  });

  it('puts the prompt of the handoff after the sales, before the style', () => {
    const prompts: ActivePrompts = new Map([
      ['system.role', { version: 3, content: 'Роль' }],
      ['system.sales', { version: 5, content: 'Продажи' }],
      ['system.handoff', { version: 1, content: 'Передача' }],
      ['system.style', { version: 2, content: 'Стиль' }],
      ['system.channel.whatsapp', { version: 4, content: 'Канал' }],
      ['system.agency', { version: 1, content: 'Агентство' }],
    ]);
    const source: ContextSource = {
      conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
      customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
      channel: 'whatsapp',
      phoneKnown: true,
      language: null,
      consentAt: null,
      aiReplied: false,
      prompts,
      history: [],
      offers: [],
    } as unknown as ContextSource;
    const context = assembleContext(source);
    expect(context.instructions).toBe(
      [
        'Роль',
        'Продажи',
        'Передача',
        'Стиль',
        'Канал',
        `${AGENCY_RULES_HEADER}\nАгентство`,
        AI_RULES,
      ].join('\n\n'),
    );
    expect(context.promptVersions).toMatchObject({ 'system.handoff': 1 });
  });
});
