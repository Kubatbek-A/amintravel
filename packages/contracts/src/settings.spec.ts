import { describe, expect, it } from 'vitest';
import { AI_EFFORTS, AI_MODEL_IDS } from './ai-models.js';
import {
  ALLOWED_NUMBERS_MAX,
  EXCLUDED_NUMBERS_MAX,
  isSettingKey,
  KGS_RATE_CURRENCIES,
  PRIVACY_OPERATOR_MAX,
  REGULAR_NUMBERS_MAX,
  SEASON_NOTES_MAX,
  SETTING_GROUPS,
  SETTING_KEYS,
  SETTINGS,
  fallbackCities,
  namesByCommas,
  settingDefinition,
} from './settings.js';

/** The agency's words of 2026-11-04 and 2026-11-12 (stage 9, part 1). */
const SEASON_NOTES = `Ноябрь-апрель: Вьетнам (Фукуок), Китай (Хайнань), ОАЭ, Таиланд.
Март-август: Вьетнам (Нячанг, Дананг).
Весна-осень: Турция.
Осень-весна: Египет - сейчас на стопе из-за визового режима.
Хайнань: из Бишкека прилёт поздно вечером и вылет обратно рано утром - первый и последний дни отдыха теряются. Говори об этом, когда клиент выбрал Хайнань и получает список или подробности варианта; в перечне направлений не говори. Вылет из Алматы (там 8 полноценных дней отдыха) сам первым не предлагай: только если клиент сказал, что такой график не подходит, или спросил сам. Рейсы из Бишкека - с 31 декабря: скажи это, только если поиск на более ранние даты ничего не нашёл.
Таиланд: сейчас сезон, прямые рейсы из Бишкека с 17 ноября.
Клиент не знает, куда хочет, или запрос размытый - в первую очередь предлагай готовые турпакеты на блочных местах.`;

describe('the settings registry', () => {
  it('starts from the values of the stage plan', () => {
    expect(
      Object.fromEntries(SETTING_KEYS.map((key) => [key, settingDefinition(key).default])),
    ).toEqual({
      'ai.enabled': false,
      'ai.model': 'gpt-6-luna',
      'ai.effort': 'low',
      'ai.maxToolSteps': 6,
      'ai.contextMessages': 40,
      'ai.dailyBudgetUsd': 5,
      'ai.stoppedDestinations': {
        countries: 'Египет, Egypt, Мисир, Шарм-эль-Шейх, Хургада',
        reason: 'новые визовые правила и условия въезда',
      },
      'ai.seasonNotes': { notes: SEASON_NOTES },
      'ai.mandatoryHandoff': {
        cases:
          'нужно больше пяти номеров\nсоставной тур или несколько стран\nотдельные авиабилеты\nбизнес-класс\nотмена, перенос, возврат по уже купленному туру',
      },
      'ai.mealWords': {
        words:
          'AI: всё включено\nALL INCLUSIVE: всё включено\nUAI: ультра всё включено\nULTRA ALL INCLUSIVE: ультра всё включено\nHB: полупансион (завтрак и ужин)\nBB: питание на базе завтрака\nFB: полный пансион (завтрак, обед и ужин)\nRO: без питания\nOB: без питания\nROOM ONLY: без питания',
      },
      'ai.failuresBeforeHandoff': 2,
      'ai.listPriceLine': { line: '💰 цены актуальны на момент просчёта' },
      'pace.silenceSeconds': 8,
      'pace.seriesMaxSeconds': 40,
      'pace.seriesSilenceSeconds': 15,
      'pace.maxRestarts': 2,
      'media.voiceEnabled': true,
      'media.maxVoiceSeconds': 300,
      'media.waitSeconds': 20,
      'media.photoEnabled': true,
      'media.photosPerSeries': 5,
      'search.supplierTimeoutSeconds': 90,
      'search.deadlineSeconds': 90,
      'search.supplierHedgeSeconds': 7,
      'search.supplierStallSeconds': 3,
      'search.supplierStallRetries': 4,
      'search.supplierWarmup': true,
      'search.bookingCalc': true,
      'search.bookingCalcGds': false,
      'search.supplierConcurrency': 8,
      'search.supplierMaxResponseMebibytes': 32,
      'search.maxRequestsPerSearch': 80,
      'search.windowDays': 1,
      'search.cacheMinutes': 5,
      // Stage 10, part 74: the days with departures of the calendar of the form, an hour.
      'search.departureDatesMinutes': 60,
      // Stage 10, part 80 (the owner, 2026-12-09: «подними кэш до 30 минут»): the prices of the
      // days of the calendar, half an hour.
      'search.departurePricesMinutes': 30,
      'search.offersForAi': 8,
      'search.priorityPlaces': 20,
      'search.studyHotels': 12,
      'search.studyCacheMinutes': 30,
      'search.modelPicks': false,
      'search.fallbackDepartures': { cities: 'Алматы' },
      'search.defaultMeals': {
        rules: 'Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше',
      },
      'search.noDirectionCountries': {
        countries:
          'Казахстан, Маврикий, Сейшельские Острова, Грузия, Черногория, Греция, Шри-Ланка, Азербайджан',
      },
      'search.countrySuppliers': { main: 'Kompas', countries: 'Вьетнам: Crystal Bay' },
      'search.defaultDeparture': { city: 'Бишкек' },
      'search.defaultStars': 4,
      'search.preferredScore': 80,
      'search.minReviews': 20,
      'search.mealNearPercent': 10,
      'search.directionsShown': 8,
      'search.beforeNewYearPercent': 10,
      'search.nearDatesDays': 3,
      'search.nearDatesPercent': 5,
      'search.ownBedFromAge': 2,
      'search.nightFlightUntil': { time: '05:00' },
      'search.hotelVariants': 12,
      'search.lateArrivalFrom': { time: '20:00' },
      'search.earlyDepartureUntil': { time: '10:00' },
      'search.supplierSearchPages': {
        pages:
          'kompas = https://online.kz.kompastour.com/search_tour\ncrystalbay = https://booking.crystalbay.com/search_tour',
      },
      'search.directionNames': { names: '' },
      // Stage 10, part 110: none by default; migration 0134 stores «ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы».
      'search.countryDepartures': { departures: '' },
      // Stage 10, part 108: the nightly syncs at the suppliers off (the owner, 2026-12-15); part 110:
      // on again (the owner, 2026-12-19: «включи обратно синхронизацию с поставщиками ночную»).
      'suppliers.nightlySync': true,
      'hotels.kompasPages': true,
      // Stage 10, part 108: no request of the server to Booking.com (the owner, 2026-12-15).
      'hotels.bookingRequests': false,
      'hotels.bookingLinks': true,
      'hotels.bookingDailyLimit': 400,
      'hotels.bookingNightly': 50,
      'hotels.sendPhotos': true,
      // Stage 10, part 69: the photos of Booking.com, the owner's six countries.
      'hotels.bookingPhotos': true,
      'hotels.bookingPhotoCountries': {
        countries: 'Вьетнам, Таиланд, ОАЭ, Турция, Китай, Малайзия',
      },
      'hotels.bookingPhotoNightly': 400,
      'hotels.bookingPhotoFolderMb': 6000,
      'hotels.bookingPhotoAlertPercent': 80,
      'instagram.aiEnabled': true,
      'instagram.maxReplyAgeMinutes': 120,
      'business.kgsRates': {},
      // Stage 10, part 59: the som rates of Kompas by default.
      'business.kgsRatesFromKompas': true,
      // Stage 9, part 3: the agency works 10:00–18:00 (its rules and its articles say so).
      'business.workHours': { days: [1, 2, 3, 4, 5, 6], from: '10:00', to: '18:00' },
      'business.replyPromise': {
        // Stage 10, part 55: 15 minutes; the next opening by the code ({когда}).
        workHours: 'Менеджер свяжется с вами в течение 15 минут.',
        offHours: 'Сейчас нерабочее время: менеджер свяжется с вами {когда}.',
      },
      'whatsapp.allowedNumbers': [],
      'whatsapp.answerAll': false,
      'whatsapp.excludedNumbers': [],
      'whatsapp.regularNumbers': [],
      'whatsapp.maxReplyAgeMinutes': 30,
      'whatsapp.sendsPerMinute': 6,
      'whatsapp.sendsPerContactHour': 60,
      'whatsapp.pauseSeconds': 5,
      'whatsapp.pauseJitterSeconds': 5,
      'whatsapp.typingMinSeconds': 2,
      'whatsapp.typingMaxSeconds': 8,
      'watchdog.silenceMinutes': 0,
      'watchdog.reconcileMinutes': 5,
      'watchdog.sendFailuresBeforeRestart': 3,
      'storage.attachmentDays': 0,
      'storage.privacyOperator': { name: '', address: '', contact: '' },
      'crm.newDealQuietDays': 7,
      'crm.stuckDaysEarly': 5,
      'crm.stuckDaysLate': 2,
      'crm.paymentWarnDays': 2,
    });
    expect(Object.isFrozen(SETTING_KEYS)).toBe(true);
  });

  it.each(SETTING_KEYS)('names %s after its group and accepts its own default', (key) => {
    const definition = settingDefinition(key);

    expect(key.startsWith(`${definition.group}.`)).toBe(true);
    expect(definition.schema.safeParse(definition.default)).toEqual({
      success: true,
      data: definition.default,
    });
  });

  it('has a setting in every group, and lists the groups in the order of the section', () => {
    expect(SETTING_GROUPS).toEqual([
      'ai',
      'media',
      'pace',
      'search',
      'suppliers',
      'hotels',
      'business',
      'whatsapp',
      'instagram',
      'watchdog',
      'storage',
      'crm',
    ]);
    for (const group of SETTING_GROUPS) {
      expect(SETTING_KEYS.some((key) => SETTINGS[key].group === group)).toBe(true);
    }
  });

  it('pins the input of every setting, and its schema takes exactly that range', () => {
    // The ranges reach the live suppliers: changing one is a decision, not an edit in passing.
    expect(Object.fromEntries(SETTING_KEYS.map((key) => [key, SETTINGS[key].input]))).toEqual({
      'ai.enabled': { kind: 'switch' },
      'ai.model': {
        kind: 'choice',
        options: ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.1-sol', 'gpt-6.2-sol', 'gpt-6.2-astra'],
      },
      'ai.effort': {
        kind: 'choice',
        options: ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
      },
      'ai.maxToolSteps': { kind: 'integer', min: 1, max: 12, unit: 'count' },
      'ai.contextMessages': { kind: 'integer', min: 10, max: 100, unit: 'count' },
      'ai.dailyBudgetUsd': { kind: 'integer', min: 1, max: 100, unit: 'dollars' },
      'ai.stoppedDestinations': {
        kind: 'texts',
        fields: ['countries', 'reason'],
        maxLength: 300,
      },
      'ai.seasonNotes': { kind: 'texts', fields: ['notes'], maxLength: 1500 },
      'ai.mandatoryHandoff': { kind: 'texts', fields: ['cases'], maxLength: 1500 },
      'ai.mealWords': { kind: 'texts', fields: ['words'], maxLength: 1500 },
      'ai.failuresBeforeHandoff': { kind: 'integer', min: 1, max: 10, unit: 'count' },
      'ai.listPriceLine': { kind: 'texts', fields: ['line'], maxLength: 150 },
      'pace.silenceSeconds': { kind: 'integer', min: 0, max: 60, unit: 'seconds' },
      'pace.seriesMaxSeconds': { kind: 'integer', min: 5, max: 300, unit: 'seconds' },
      'pace.seriesSilenceSeconds': { kind: 'integer', min: 0, max: 60, unit: 'seconds' },
      'pace.maxRestarts': { kind: 'integer', min: 0, max: 5, unit: 'count' },
      'media.voiceEnabled': { kind: 'switch' },
      'media.maxVoiceSeconds': { kind: 'integer', min: 10, max: 600, unit: 'seconds' },
      'media.waitSeconds': { kind: 'integer', min: 0, max: 60, unit: 'seconds' },
      'media.photoEnabled': { kind: 'switch' },
      'media.photosPerSeries': { kind: 'integer', min: 1, max: 20, unit: 'count' },
      'search.supplierTimeoutSeconds': { kind: 'integer', min: 3, max: 120, unit: 'seconds' },
      'search.deadlineSeconds': { kind: 'integer', min: 10, max: 180, unit: 'seconds' },
      'search.supplierHedgeSeconds': { kind: 'integer', min: 0, max: 60, unit: 'seconds' },
      'search.supplierStallSeconds': { kind: 'integer', min: 0, max: 30, unit: 'seconds' },
      'search.supplierStallRetries': { kind: 'integer', min: 0, max: 10, unit: 'count' },
      'search.supplierWarmup': { kind: 'switch' },
      'search.bookingCalc': { kind: 'switch' },
      'search.bookingCalcGds': { kind: 'switch' },
      'search.supplierConcurrency': { kind: 'integer', min: 1, max: 10, unit: 'count' },
      'search.supplierMaxResponseMebibytes': {
        kind: 'integer',
        min: 1,
        max: 256,
        unit: 'mebibytes',
      },
      'search.maxRequestsPerSearch': { kind: 'integer', min: 1, max: 150, unit: 'count' },
      'search.windowDays': { kind: 'integer', min: 1, max: 31, unit: 'days' },
      'search.cacheMinutes': { kind: 'integer', min: 0, max: 60, unit: 'minutes' },
      'search.departureDatesMinutes': { kind: 'integer', min: 0, max: 1440, unit: 'minutes' },
      'search.departurePricesMinutes': { kind: 'integer', min: 0, max: 1440, unit: 'minutes' },
      'search.offersForAi': { kind: 'integer', min: 1, max: 20, unit: 'count' },
      'search.priorityPlaces': { kind: 'integer', min: 0, max: 20, unit: 'count' },
      'search.studyHotels': { kind: 'integer', min: 0, max: 20, unit: 'count' },
      'search.studyCacheMinutes': { kind: 'integer', min: 0, max: 240, unit: 'minutes' },
      'search.modelPicks': { kind: 'switch' },
      'search.fallbackDepartures': { kind: 'texts', fields: ['cities'], maxLength: 200 },
      'search.defaultMeals': { kind: 'texts', fields: ['rules'], maxLength: 1000 },
      'search.noDirectionCountries': { kind: 'texts', fields: ['countries'], maxLength: 300 },
      'search.countrySuppliers': { kind: 'texts', fields: ['main', 'countries'], maxLength: 1000 },
      'search.defaultDeparture': { kind: 'texts', fields: ['city'], maxLength: 60 },
      'search.defaultStars': { kind: 'integer', min: 1, max: 5, unit: 'stars' },
      'search.preferredScore': { kind: 'integer', min: 50, max: 100, unit: 'tenths' },
      'search.minReviews': { kind: 'integer', min: 0, max: 1000, unit: 'count' },
      'search.mealNearPercent': { kind: 'integer', min: 0, max: 100, unit: 'percent' },
      'search.directionsShown': { kind: 'integer', min: 2, max: 20, unit: 'count' },
      'search.beforeNewYearPercent': { kind: 'integer', min: 0, max: 90, unit: 'percent' },
      'search.nearDatesDays': { kind: 'integer', min: 0, max: 7, unit: 'days' },
      'search.nearDatesPercent': { kind: 'integer', min: 1, max: 50, unit: 'percent' },
      'search.ownBedFromAge': { kind: 'integer', min: 0, max: 17, unit: 'years' },
      'search.nightFlightUntil': { kind: 'texts', fields: ['time'], maxLength: 5 },
      'search.hotelVariants': { kind: 'integer', min: 1, max: 16, unit: 'count' },
      'search.lateArrivalFrom': { kind: 'texts', fields: ['time'], maxLength: 5 },
      'search.earlyDepartureUntil': { kind: 'texts', fields: ['time'], maxLength: 5 },
      'search.supplierSearchPages': { kind: 'texts', fields: ['pages'], maxLength: 1000 },
      'search.directionNames': { kind: 'texts', fields: ['names'], maxLength: 3000 },
      'search.countryDepartures': { kind: 'texts', fields: ['departures'], maxLength: 1000 },
      'suppliers.nightlySync': { kind: 'switch' },
      'hotels.kompasPages': { kind: 'switch' },
      'hotels.bookingRequests': { kind: 'switch' },
      'hotels.bookingLinks': { kind: 'switch' },
      'hotels.bookingDailyLimit': { kind: 'integer', min: 0, max: 1000, unit: 'count' },
      'hotels.bookingNightly': { kind: 'integer', min: 0, max: 1000, unit: 'count' },
      'hotels.sendPhotos': { kind: 'switch' },
      'hotels.bookingPhotos': { kind: 'switch' },
      'hotels.bookingPhotoCountries': { kind: 'texts', fields: ['countries'], maxLength: 300 },
      'hotels.bookingPhotoNightly': { kind: 'integer', min: 0, max: 1000, unit: 'count' },
      'hotels.bookingPhotoFolderMb': { kind: 'integer', min: 100, max: 50000, unit: 'mebibytes' },
      'hotels.bookingPhotoAlertPercent': { kind: 'integer', min: 10, max: 100, unit: 'percent' },
      'instagram.aiEnabled': { kind: 'switch' },
      'instagram.maxReplyAgeMinutes': { kind: 'integer', min: 5, max: 1440, unit: 'minutes' },
      'business.kgsRates': {
        kind: 'rates',
        currencies: [...KGS_RATE_CURRENCIES],
        min: 0.0001,
        max: 10_000,
        fractionDigits: 4,
      },
      'business.kgsRatesFromKompas': { kind: 'switch' },
      'business.workHours': { kind: 'workHours' },
      'business.replyPromise': { kind: 'texts', fields: ['workHours', 'offHours'], maxLength: 300 },
      'whatsapp.allowedNumbers': { kind: 'phones', maxItems: 20 },
      'whatsapp.answerAll': { kind: 'switch' },
      'whatsapp.excludedNumbers': { kind: 'phones', maxItems: 200 },
      'whatsapp.regularNumbers': { kind: 'phones', maxItems: 200 },
      'whatsapp.maxReplyAgeMinutes': { kind: 'integer', min: 1, max: 1440, unit: 'minutes' },
      'whatsapp.sendsPerMinute': { kind: 'integer', min: 1, max: 30, unit: 'count' },
      'whatsapp.sendsPerContactHour': { kind: 'integer', min: 1, max: 120, unit: 'count' },
      'whatsapp.pauseSeconds': { kind: 'integer', min: 0, max: 600, unit: 'seconds' },
      'whatsapp.pauseJitterSeconds': { kind: 'integer', min: 0, max: 600, unit: 'seconds' },
      'whatsapp.typingMinSeconds': { kind: 'integer', min: 0, max: 30, unit: 'seconds' },
      'whatsapp.typingMaxSeconds': { kind: 'integer', min: 0, max: 60, unit: 'seconds' },
      'watchdog.silenceMinutes': { kind: 'integer', min: 0, max: 1440, unit: 'minutes' },
      'watchdog.reconcileMinutes': { kind: 'integer', min: 1, max: 60, unit: 'minutes' },
      'watchdog.sendFailuresBeforeRestart': { kind: 'integer', min: 1, max: 20, unit: 'count' },
      'storage.attachmentDays': { kind: 'integer', min: 0, max: 3650, unit: 'days' },
      'storage.privacyOperator': {
        kind: 'texts',
        fields: ['name', 'address', 'contact'],
        maxLength: 300,
      },
      'crm.newDealQuietDays': { kind: 'integer', min: 0, max: 365, unit: 'days' },
      'crm.stuckDaysEarly': { kind: 'integer', min: 1, max: 60, unit: 'days' },
      'crm.stuckDaysLate': { kind: 'integer', min: 1, max: 60, unit: 'days' },
      'crm.paymentWarnDays': { kind: 'integer', min: 0, max: 30, unit: 'days' },
    });

    for (const key of SETTING_KEYS) {
      const { schema, input } = settingDefinition(key);
      // Only numbers have a range: the other kinds have their own tests below.
      if (input.kind !== 'integer' && input.kind !== 'rates') continue;
      // The value the schema sees: a number, or a map of one rate for every currency.
      const value = (n: number) =>
        input.kind === 'integer'
          ? n
          : Object.fromEntries(input.currencies.map((currency) => [currency, n]));
      const step = input.kind === 'integer' ? 1 : 10 ** -input.fractionDigits;
      const accepts = (n: number) => schema.safeParse(value(n)).success;

      expect(input.min, key).toBeLessThanOrEqual(input.max);
      expect([accepts(input.min), accepts(input.max)], key).toEqual([true, true]);
      expect([accepts(input.min - step), accepts(input.max + step)], key).toEqual([false, false]);
      // Nothing finer than the step the input offers.
      expect(accepts(input.min + step / 2), key).toBe(false);
    }
  });

  it('gives an integer setting the range of its schema as its input', () => {
    const { schema, input } = SETTINGS['search.supplierTimeoutSeconds'];

    expect(input).toEqual({ kind: 'integer', min: 3, max: 120, unit: 'seconds' });
    expect(schema.safeParse(3).success).toBe(true);
    expect(schema.safeParse(120).success).toBe(true);
  });

  it.each([
    ['below the range', 2],
    ['above the range', 121],
    ['a fraction', 15.5],
    ['a string', '15'],
    ['null', null],
    ['nothing', undefined],
  ])('refuses %s for an integer setting', (_name, value) => {
    expect(SETTINGS['search.supplierTimeoutSeconds'].schema.safeParse(value).success).toBe(false);
  });

  it('keeps files for good by default, and takes the details of the agency trimmed, empty or not', () => {
    expect(SETTINGS['storage.attachmentDays'].default).toBe(0);
    const { schema } = SETTINGS['storage.privacyOperator'];

    expect(
      schema.parse({ name: '  ОсОО «Тур»  ', address: '', contact: ' +996 555 000 111 ' }),
    ).toEqual({ name: 'ОсОО «Тур»', address: '', contact: '+996 555 000 111' });
    expect(
      schema.safeParse({ name: 'а'.repeat(PRIVACY_OPERATOR_MAX + 1), address: '', contact: '' })
        .success,
    ).toBe(false);
    expect(schema.safeParse({ name: 'Тур', address: '' }).success).toBe(false);
    expect(PRIVACY_OPERATOR_MAX).toBe(300);
  });

  it('stops Egypt by default, and takes the texts trimmed, empty or not (stage 6, part 5l)', () => {
    const { schema, default: value } = SETTINGS['ai.stoppedDestinations'];

    expect(value.countries).toContain('Египет');
    expect(schema.parse({ countries: ' Египет ', reason: '' })).toEqual({
      countries: 'Египет',
      reason: '',
    });
    expect(schema.safeParse({ countries: 'а'.repeat(301), reason: '' }).success).toBe(false);
    expect(schema.safeParse({ countries: 'Египет' }).success).toBe(false);
  });

  it('has the agency’s seasons and flights by default, and takes up to 1 500 characters (stage 9, part 1)', () => {
    const { schema, default: value } = SETTINGS['ai.seasonNotes'];

    expect(value.notes).toBe(SEASON_NOTES);
    expect(schema.safeParse(value).success).toBe(true);
    expect(schema.parse({ notes: ' Турция — весна–осень. ' })).toEqual({
      notes: 'Турция — весна–осень.',
    });
    expect(schema.safeParse({ notes: 'а'.repeat(1_500) }).success).toBe(true);
    expect(schema.safeParse({ notes: 'а'.repeat(1_501) }).success).toBe(false);
    expect(SEASON_NOTES_MAX).toBe(1_500);
  });

  it('allows switching the search cache off, and nothing below that', () => {
    const { schema } = SETTINGS['search.cacheMinutes'];

    expect(schema.safeParse(0).success).toBe(true);
    expect(schema.safeParse(-1).success).toBe(false);
  });

  it('takes som rates for some or all of the currencies, with up to four decimals', () => {
    const { schema, input } = SETTINGS['business.kgsRates'];

    expect(input).toEqual({
      kind: 'rates',
      currencies: [...KGS_RATE_CURRENCIES],
      min: 0.0001,
      max: 10_000,
      fractionDigits: 4,
    });
    expect(KGS_RATE_CURRENCIES).toEqual(['USD', 'EUR']);
    expect(schema.parse({ USD: 87.45 })).toEqual({ USD: 87.45 });
    expect(schema.parse({ USD: 87.45, EUR: 101.2 })).toEqual({ USD: 87.45, EUR: 101.2 });
    expect(schema.parse({ EUR: 10_000, USD: 0.0001 })).toEqual({ EUR: 10_000, USD: 0.0001 });
    expect(Object.isFrozen(SETTINGS['business.kgsRates'].default)).toBe(true);
  });

  it.each([
    ['a currency outside the list', { USD: 87.45, GBP: 110 }],
    ['a lower-case code', { usd: 87.45 }],
    ['zero', { USD: 0 }],
    ['a negative rate', { USD: -1 }],
    ['a rate over the cap', { USD: 10_000.01 }],
    ['five decimals', { USD: 87.45271 }],
    // Stage 10, part 59: roubles and tenge are no longer currencies of a rate.
    ['roubles', { USD: 87.45, RUB: 1.08 }],
    ['tenge', { KZT: 0.1727 }],
    ['a rate as a string', { USD: '87.45' }],
    ['a list instead of a map', [87.45]],
    ['null', null],
  ])('refuses som rates with %s', (_name, value) => {
    expect(SETTINGS['business.kgsRates'].schema.safeParse(value).success).toBe(false);
  });

  it('takes a list of WhatsApp numbers in the stored form, each once, up to twenty', () => {
    const { schema, input } = SETTINGS['whatsapp.allowedNumbers'];
    const numbers = (count: number) =>
      Array.from({ length: count }, (_, i) => `99655500${String(i).padStart(4, '0')}`);

    expect(input).toEqual({ kind: 'phones', maxItems: ALLOWED_NUMBERS_MAX });
    expect(schema.parse([])).toEqual([]);
    expect(schema.parse(['996555123456', '77012345678'])).toEqual(['996555123456', '77012345678']);
    expect(schema.safeParse(numbers(ALLOWED_NUMBERS_MAX)).success).toBe(true);
    expect(schema.safeParse(numbers(ALLOWED_NUMBERS_MAX + 1)).success).toBe(false);
    expect(Object.isFrozen(SETTINGS['whatsapp.allowedNumbers'].default)).toBe(true);
  });

  it('takes the exceptions of «Отвечать всем» in the same form, up to two hundred', () => {
    const { schema, input } = SETTINGS['whatsapp.excludedNumbers'];
    const numbers = (count: number) =>
      Array.from({ length: count }, (_, i) => `99655500${String(i).padStart(4, '0')}`);

    expect(input).toEqual({ kind: 'phones', maxItems: EXCLUDED_NUMBERS_MAX });
    expect(EXCLUDED_NUMBERS_MAX).toBe(200);
    expect(schema.safeParse(numbers(EXCLUDED_NUMBERS_MAX)).success).toBe(true);
    expect(schema.safeParse(numbers(EXCLUDED_NUMBERS_MAX + 1)).success).toBe(false);
    expect(schema.safeParse(['+996555123456']).success).toBe(false);
    expect(schema.safeParse(['996555123456', '996555123456']).success).toBe(false);
    expect(Object.isFrozen(SETTINGS['whatsapp.excludedNumbers'].default)).toBe(true);
    expect(SETTINGS['whatsapp.answerAll'].schema.safeParse('on').success).toBe(false);
  });

  it('takes the regular customers in the same form, up to two hundred (stage 10, part 20)', () => {
    const { schema, input, group } = SETTINGS['whatsapp.regularNumbers'];
    const numbers = (count: number) =>
      Array.from({ length: count }, (_, i) => `99655501${String(i).padStart(4, '0')}`);

    expect(group).toBe('whatsapp');
    expect(input).toEqual({ kind: 'phones', maxItems: REGULAR_NUMBERS_MAX });
    expect(REGULAR_NUMBERS_MAX).toBe(200);
    expect(schema.safeParse(numbers(REGULAR_NUMBERS_MAX)).success).toBe(true);
    expect(schema.safeParse(numbers(REGULAR_NUMBERS_MAX + 1)).success).toBe(false);
    expect(schema.safeParse(['+996555123456']).success).toBe(false);
    expect(schema.safeParse(['996555123456', '996555123456']).success).toBe(false);
    expect(Object.isFrozen(SETTINGS['whatsapp.regularNumbers'].default)).toBe(true);
  });

  it.each([
    ['a number with its plus sign', ['+996555123456']],
    ['a number with spaces', ['996 555 123 456']],
    ['a local number', ['0555123456']],
    ['a chat id', ['996555123456@c.us']],
    ['the same number twice', ['996555123456', '996555123456']],
    ['a number as a number', [996555123456]],
    ['a single number instead of a list', '996555123456'],
    ['null', null],
  ])('refuses a list of WhatsApp numbers with %s', (_name, value) => {
    expect(SETTINGS['whatsapp.allowedNumbers'].schema.safeParse(value).success).toBe(false);
  });

  it('switches the AI on and off, and keeps it off until the live check', () => {
    const { schema, default: off } = SETTINGS['ai.enabled'];

    expect(off).toBe(false);
    expect(schema.safeParse(true).success).toBe(true);
    expect(schema.safeParse('true').success).toBe(false);
    expect(schema.safeParse(1).success).toBe(false);
  });

  it('takes a model and an effort of the lists of the code only', () => {
    for (const id of AI_MODEL_IDS) expect(SETTINGS['ai.model'].schema.parse(id)).toBe(id);
    for (const effort of AI_EFFORTS) {
      expect(SETTINGS['ai.effort'].schema.parse(effort)).toBe(effort);
    }
    expect(SETTINGS['ai.model'].schema.safeParse('claude-haiku-4-5').success).toBe(false);
    expect(SETTINGS['ai.model'].schema.safeParse('GPT-6-LUNA').success).toBe(false);
    expect(SETTINGS['ai.effort'].schema.safeParse('minimal').success).toBe(false);
  });

  it('takes the days and the hours of work, each day once and the end after the start', () => {
    const { schema, default: hours } = SETTINGS['business.workHours'];

    expect(schema.parse({ days: [1, 2, 3, 4, 5], from: '08:30', to: '17:00' })).toEqual({
      days: [1, 2, 3, 4, 5],
      from: '08:30',
      to: '17:00',
    });
    expect(schema.safeParse({ days: [7], from: '00:00', to: '23:59' }).success).toBe(true);
    expect(Object.isFrozen(hours)).toBe(true);
    expect(Object.isFrozen(hours.days)).toBe(true);
  });

  it.each([
    ['no day', { days: [], from: '09:00', to: '18:00' }],
    ['a day twice', { days: [1, 1], from: '09:00', to: '18:00' }],
    ['the days out of their order', { days: [2, 1], from: '09:00', to: '18:00' }],
    ['day 0', { days: [0, 1], from: '09:00', to: '18:00' }],
    ['day 8', { days: [1, 8], from: '09:00', to: '18:00' }],
    ['an hour without its leading zero', { days: [1], from: '9:00', to: '18:00' }],
    ['24:00', { days: [1], from: '09:00', to: '24:00' }],
    ['the end before the start', { days: [1], from: '18:00', to: '09:00' }],
    ['the end at the start', { days: [1], from: '09:00', to: '09:00' }],
  ])('refuses the hours of work with %s', (_name, value) => {
    expect(SETTINGS['business.workHours'].schema.safeParse(value).success).toBe(false);
  });

  it('takes both texts of the reply promise, trimmed, each up to 300 characters', () => {
    const { schema } = SETTINGS['business.replyPromise'];

    expect(schema.parse({ workHours: '  Ответим за час. ', offHours: 'Ответим утром.' })).toEqual({
      workHours: 'Ответим за час.',
      offHours: 'Ответим утром.',
    });
    expect(schema.safeParse({ workHours: 'Ответим за час.', offHours: '   ' }).success).toBe(false);
    expect(schema.safeParse({ workHours: 'Ответим за час.' }).success).toBe(false);
    expect(
      schema.safeParse({ workHours: 'я'.repeat(301), offHours: 'Ответим утром.' }).success,
    ).toBe(false);
  });

  it.each([
    ['search.supplierTimeoutSeconds', true],
    ['business.kgsRates', true],
    ['whatsapp.allowedNumbers', true],
    ['search', false],
    ['search.unknown', false],
    ['toString', false],
    ['__proto__', false],
    ['constructor', false],
  ])('knows whether %s is a setting', (key, known) => {
    expect(isSettingKey(key)).toBe(known);
  });
});

describe('the cities to search from instead (stage 9, part 3)', () => {
  it('reads the cities by commas, each once, and takes five at most', () => {
    expect(fallbackCities(' Алматы, Ош ,, алматы ')).toEqual(['Алматы', 'Ош']);
    const schema = settingDefinition('search.fallbackDepartures').schema;
    expect(schema.safeParse({ cities: 'А, Б, В, Г, Д' }).success).toBe(true);
    expect(schema.safeParse({ cities: 'А, Б, В, Г, Д, Е' }).success).toBe(false);
  });
});

describe('the meal of a list and the countries asked no direction (stage 10, part 4)', () => {
  it('takes the rules of the meal it can read, an empty text too, and refuses a wrong line with a message the panel shows', () => {
    const schema = settingDefinition('search.defaultMeals').schema;
    expect(schema.safeParse({ rules: '' }).success).toBe(true);
    expect(schema.safeParse({ rules: ' Египет: AI \n' })).toEqual({
      success: true,
      data: { rules: 'Египет: AI' },
    });
    const refused = schema.safeParse({ rules: 'Египет: AI\nТурция (Кемер): обед' });
    expect(refused.success).toBe(false);
    expect(refused.error?.issues).toMatchObject([
      {
        code: 'custom',
        path: ['rules'],
        params: { shown: true },
      },
    ]);
    expect(refused.error?.issues[0]?.message).toMatch(/^Строка 2: питание «обед» не понято/u);
    expect(schema.safeParse({ rules: 'x'.repeat(1_001) }).success).toBe(false);
  });

  it('reads the countries by commas, each once', () => {
    expect(namesByCommas(' Грузия, Шри-Ланка ,, грузия ')).toEqual(['Грузия', 'Шри-Ланка']);
    const schema = settingDefinition('search.noDirectionCountries').schema;
    expect(schema.safeParse({ countries: '' }).success).toBe(true);
    expect(schema.safeParse({ countries: 'x'.repeat(301) }).success).toBe(false);
  });
});
