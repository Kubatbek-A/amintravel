import { describe, expect, it } from 'vitest';
import {
  HOTEL_ADDRESS_MAX,
  HOTEL_AMENITIES_MAX,
  HOTEL_AMENITY_NAME_MAX,
  HOTEL_AMENITY_VALUE_MAX,
  readHotelDetails,
} from './samo-hotel-details.js';

const never = () => false;

/** Crystal Bay's answer for its hotel 1117 (2026-10-16): no texts, no photos; an address, a mark. */
const SHERATON = {
  id: 1117,
  name: 'Sheraton Phu Quoc Long Beach Resort',
  url: '',
  starKey: 5,
  star: '5*',
  regionKey: 2256,
  region: 'Фукуок',
  townKey: 1938,
  town: 'Фукуок',
  stateKey: 43,
  state: 'Вьетнам',
  address: 'Bai Dai Area, Ganh Dau commune, Phu Quoc city, Kien Giang Province1',
  phone: '',
  phprefix: '',
  fax: '',
  email: '',
  latitude: '',
  longitude: '',
  groupStarKey: 3,
  groupStar: '5*',
  districtKey: '',
  district: '',
  registry_code: '',
  registry_url: '',
  description: '',
  location: '',
  transfer: '',
  note: '',
  attributes: [{ groupKey: 2, group: 'Вид', id: 1000006, name: 'Гарантия', type: 5, value: '1' }],
  rooms: [],
  photos: [],
};

/** A feature as Crystal Bay lists it: a mark (type 5) the hotel has (value "1"). */
const mark = (group: string, name: string) => ({
  groupKey: 1,
  group,
  id: 1000001,
  name,
  type: 5,
  value: '1',
});

/** The 15 features Crystal Bay gave for its hotel 1109 (2026-10-16), in its order. */
const FEATURES_1109: [string, string][] = [
  ['Бассейн', 'Открытый бассейн'],
  ['Бассейн', 'Детский бассейн'],
  ['Вид', 'Рекомендуем'],
  ['Вид', 'Семейный'],
  ['Вид', 'Гарантия'],
  ['Описание', 'Пляжная гостиница'],
  ['Описание', 'Главный корпус'],
  ['Описание', 'Апартаменты'],
  ['Описание', 'Ресторан'],
  ['Описание', 'Бар'],
  ['Описание', 'Халяльная еда'],
  ['Пляж', 'Песчаный пляж'],
  ['Спорт', 'Спортинвенитарь'],
  ['Спорт', 'Гимнастический зал'],
  ['Услуги', 'Автостоянка'],
];

describe('readHotelDetails: what Kompas and Crystal Bay give (stage 5, part 6b)', () => {
  it('answers undefined for the empty string both suppliers give for a hotel they say nothing of', () => {
    expect(readHotelDetails('', never)).toBeUndefined();
    expect(readHotelDetails(' \n', never)).toBeUndefined();
    expect(readHotelDetails([''], never)).toBeUndefined();
  });

  it('keeps the address and the features of a hotel of Crystal Bay without texts and photos', () => {
    expect(readHotelDetails(SHERATON, never)).toEqual({
      externalId: '1117',
      name: 'Sheraton Phu Quoc Long Beach Resort',
      address: 'Bai Dai Area, Ganh Dau commune, Phu Quoc city, Kien Giang Province1',
      amenities: [{ group: 'Вид', name: 'Гарантия' }],
      photos: [],
      skippedPhotos: 0,
    });
  });

  it('keeps every mark the hotel has, in the order of the supplier', () => {
    const details = readHotelDetails(
      {
        ...SHERATON,
        id: 1109,
        attributes: FEATURES_1109.map(([group, name]) => mark(group, name)),
      },
      never,
    );

    expect(details?.amenities).toEqual(FEATURES_1109.map(([group, name]) => ({ group, name })));
  });

  it('leaves out a mark the hotel has not, and keeps a number or a short text of another type as its value', () => {
    const details = readHotelDetails(
      {
        attributes: [
          { group: 'Общее', name: 'Wi-Fi', type: 5, value: '0' },
          { group: 'Общее', name: 'Фен', type: 5, value: '' },
          { group: 'Общее', name: 'Сейф', type: 5, value: 1 },
          { name: 'Мини-бар', type: '5', value: true },
          { group: 'Расстояния', name: 'до аэропорта (км)', type: 3, value: 35 },
          { group: 'Расстояния', name: 'до пляжа (м)', type: 3, value: '0' },
          { name: 'Wi-Fi в номере', type: 4, value: ' платный ' },
          { name: 'Парковка', type: 6, value: true },
          { name: 'Правила', type: 4, value: 'а'.repeat(HOTEL_AMENITY_VALUE_MAX + 1) },
          { name: 'Пусто', type: 4, value: '' },
          { name: 'Ничего', type: 4, value: null },
          { name: 'Нет', type: 6, value: false },
          { name: 'Список', type: 4, value: ['a'] },
          { group: 'Общее', type: 5, value: '1' },
          { name: '  ', type: 5, value: '1' },
          'Бассейн',
        ],
      },
      never,
    );

    expect(details?.amenities).toEqual([
      { group: 'Общее', name: 'Сейф' },
      { name: 'Мини-бар' },
      { group: 'Расстояния', name: 'до аэропорта (км)', value: '35' },
      { group: 'Расстояния', name: 'до пляжа (м)', value: '0' },
      { name: 'Wi-Fi в номере', value: 'платный' },
      { name: 'Парковка' },
    ]);
  });

  it('reads the features in the wrapper of the XML form, without markup, each once, at most HOTEL_AMENITIES_MAX; cuts the address', () => {
    const many = Array.from({ length: HOTEL_AMENITIES_MAX + 10 }, (_, index) =>
      mark('Разное', `Удобство ${index}`),
    );
    const details = readHotelDetails(
      {
        address: `${'а'.repeat(HOTEL_ADDRESS_MAX)} дом 5`,
        attributes: {
          attribute: [
            mark('<b>Пляж</b>', 'Песчаный\nпляж'),
            mark('Пляж', 'песчаный пляж'),
            ...many,
          ],
        },
      },
      never,
    );

    expect(details?.amenities?.[0]).toEqual({ group: 'Пляж', name: 'Песчаный пляж' });
    expect(details?.amenities?.[1]).toEqual({ group: 'Разное', name: 'Удобство 0' });
    expect(details?.amenities).toHaveLength(HOTEL_AMENITIES_MAX);
    expect([...(details?.address ?? '')]).toHaveLength(HOTEL_ADDRESS_MAX);
    expect(details?.address?.endsWith('…')).toBe(true);
  });

  it('cuts a long name of a feature, and keeps no feature whose token is past the cut', () => {
    const details = readHotelDetails(
      {
        attributes: [
          mark('Разное', 'б'.repeat(HOTEL_AMENITY_NAME_MAX + 20)),
          mark('Разное', `${'в'.repeat(HOTEL_AMENITY_NAME_MAX + 20)} SECRET`),
        ],
      },
      (text) => text.includes('SECRET'),
    );

    expect(details?.amenities).toHaveLength(1);
    expect([...(details?.amenities?.[0]?.name ?? '')]).toHaveLength(HOTEL_AMENITY_NAME_MAX);
    expect(details?.amenities?.[0]?.name.endsWith('…')).toBe(true);
  });

  it('keeps no address and no feature in which the credentials are seen', () => {
    const details = readHotelDetails(
      {
        address: 'ул. SECRET, 5',
        attributes: [
          mark('Пляж', 'Песчаный пляж'),
          mark('Пляж', 'Пляж SECRET'),
          mark('SECRET', 'Бар'),
          { group: 'Общее', name: 'Код', type: 4, value: 'SECRET' },
        ],
      },
      (text) => text.includes('SECRET'),
    );

    expect(details).toEqual({
      amenities: [{ group: 'Пляж', name: 'Песчаный пляж' }],
      photos: [],
      skippedPhotos: 0,
    });
  });
});
