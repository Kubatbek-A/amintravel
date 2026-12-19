/*
 * The texts of the settings written a line per item (stage 10, part 11: the lists moved from the
 * code to the settings): the cases the AI hands to a manager at once, the words of the meal codes,
 * the names of the directions for the customer. Each is read here, for the API and the panel
 * alike; what is wrong in a text — a message a line in Russian (`Строка 2: …`), shown as it is.
 */

import * as z from 'zod';
import { normalizeName } from './hotel-names.js';

/** An address of https (the pages of the suppliers' own search, stage 10, part 58). */
const HTTPS_URL = z.url({ protocol: /^https$/ });

/** The lines of a text that say something: trimmed, not empty, not a comment (`#`), numbered from 1. */
export function textLines(text: string): { line: string; at: number }[] {
  return text.split('\n').flatMap((raw, index) => {
    const line = raw.trim();
    return line === '' || line.startsWith('#') ? [] : [{ line, at: index + 1 }];
  });
}

/** The cases of `ai.mandatoryHandoff` at most, and the longest case. */
export const HANDOFF_CASES_MAX = 15;
export const HANDOFF_CASE_MAX = 200;

/** The cases of `ai.mandatoryHandoff`: a line each, without a «.» or «;» at the end. */
export function handoffCases(text: string): string[] {
  return textLines(text)
    .map(({ line }) => line.replace(/[.;]+$/u, '').trim())
    .filter((line) => line !== '');
}

/** What is wrong in the text of `ai.mandatoryHandoff`. */
export function handoffCaseErrors(text: string): string[] {
  const lines = textLines(text);
  const errors = lines
    .filter(({ line }) => line.length > HANDOFF_CASE_MAX)
    .map(({ at }) => `Строка ${at}: длиннее ${HANDOFF_CASE_MAX} символов`);
  if (lines.length > HANDOFF_CASES_MAX) errors.push(`Не больше ${HANDOFF_CASES_MAX} случаев`);
  return errors;
}

/** A meal code and its words (`ai.mealWords`): `BB` — «питание на базе завтрака». */
export interface MealWord {
  readonly code: string;
  readonly words: string;
}
/** The codes of the dictionary at most, and the longest words of one. */
export const MEAL_WORDS_MAX = 40;
export const MEAL_WORD_MAX = 80;
/** A code: Latin capitals and digits, words by one space (`ALL INCLUSIVE`). */
const MEAL_CODE = /^[A-Z0-9]+(?: [A-Z0-9]+)*$/u;

/** A code as the dictionary keeps it: capitals, no «+», one space between its words. */
export function mealCode(text: string): string {
  return text.toUpperCase().replace(/\+/gu, '').replace(/\s+/gu, ' ').trim();
}

/** The codes of the text of `ai.mealWords` — a line «КОД: слова» — and what is wrong in it. */
export function parseMealWords(text: string): { words: MealWord[]; errors: string[] } {
  const words: MealWord[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  for (const { line, at } of textLines(text)) {
    const fail = (why: string) => errors.push(`Строка ${at}: ${why}`);
    const colon = line.indexOf(':');
    if (colon < 0) {
      fail('нет двоеточия — пишите «КОД: слова», например «BB: завтраки»');
      continue;
    }
    const code = mealCode(line.slice(0, colon));
    const said = line.slice(colon + 1).trim();
    if (!MEAL_CODE.test(code)) {
      fail('код питания пишите латиницей и цифрами, например BB или ALL INCLUSIVE');
      continue;
    }
    if (said === '') {
      fail(`нет слов для ${code}`);
      continue;
    }
    if (said.length > MEAL_WORD_MAX) {
      fail(`слова длиннее ${MEAL_WORD_MAX} символов`);
      continue;
    }
    const before = seen.get(code);
    if (before !== undefined) {
      fail(`код ${code} уже есть в строке ${before}`);
      continue;
    }
    seen.set(code, at);
    words.push({ code, words: said });
  }
  if (errors.length === 0 && words.length === 0) {
    errors.push('Нужна хотя бы одна строка «КОД: слова»');
  }
  if (words.length > MEAL_WORDS_MAX) errors.push(`Не больше ${MEAL_WORDS_MAX} кодов`);
  return { words, errors };
}

/** A name of a supplier and the name the customer is told (`search.directionNames`). */
export interface DirectionName {
  readonly supplier: string;
  readonly customer: string;
}
/** The pairs at most, and the longest name. */
export const DIRECTION_NAMES_MAX = 100;
export const DIRECTION_NAME_MAX = 80;

/**
 * The pairs of the text of `search.directionNames` — a line «как у поставщика = как клиенту» —
 * and what is wrong in it; a name of a supplier once (without regard to case).
 */
export function parseDirectionNames(text: string): { names: DirectionName[]; errors: string[] } {
  const names: DirectionName[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  for (const { line, at } of textLines(text)) {
    const fail = (why: string) => errors.push(`Строка ${at}: ${why}`);
    const equals = line.indexOf('=');
    if (equals < 0) {
      fail('нет знака «=» — пишите «как у поставщика = как клиенту», например «Dubai = Дубай»');
      continue;
    }
    const supplier = line.slice(0, equals).trim();
    const customer = line.slice(equals + 1).trim();
    if (supplier === '' || customer === '' || customer.includes('=')) {
      fail('нужны два названия через один знак «=»: «как у поставщика = как клиенту»');
      continue;
    }
    if (supplier.length > DIRECTION_NAME_MAX || customer.length > DIRECTION_NAME_MAX) {
      fail(`название длиннее ${DIRECTION_NAME_MAX} символов`);
      continue;
    }
    const key = supplier.toLowerCase();
    const before = seen.get(key);
    if (before !== undefined) {
      fail(`«${supplier}» уже есть в строке ${before}`);
      continue;
    }
    seen.set(key, at);
    names.push({ supplier, customer });
  }
  if (names.length > DIRECTION_NAMES_MAX) errors.push(`Не больше ${DIRECTION_NAMES_MAX} пар`);
  return { names, errors };
}

/** A country and its main supplier (`search.countrySuppliers`, stage 10, part 31). */
export interface CountrySupplier {
  readonly country: string;
  readonly supplier: string;
}
/** The countries of the exceptions at most, and the longest name of a country or a supplier. */
export const COUNTRY_SUPPLIERS_MAX = 50;
export const COUNTRY_SUPPLIER_NAME_MAX = 60;

/**
 * The exceptions of `search.countrySuppliers` (stage 10, part 31) — a line «Страна: поставщик», the
 * countries of one supplier by commas («Камбоджа, Лаос: Kompas») — and what is wrong in them; a
 * country once (without regard to case).
 */
export function parseCountrySuppliers(text: string): {
  rules: CountrySupplier[];
  errors: string[];
} {
  const rules: CountrySupplier[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  for (const { line, at } of textLines(text)) {
    const fail = (why: string) => errors.push(`Строка ${at}: ${why}`);
    const colon = line.indexOf(':');
    if (colon < 0) {
      fail('нет двоеточия — пишите «Страна: поставщик», например «Вьетнам: Crystal Bay»');
      continue;
    }
    const supplier = line.slice(colon + 1).trim();
    const countries = line
      .slice(0, colon)
      .split(',')
      .map((one) => one.trim());
    if (supplier === '' || countries.some((one) => one === '')) {
      fail('нужны страна и поставщик через двоеточие: «Страна: поставщик»');
      continue;
    }
    if ([supplier, ...countries].some((one) => one.length > COUNTRY_SUPPLIER_NAME_MAX)) {
      fail(`название длиннее ${COUNTRY_SUPPLIER_NAME_MAX} символов`);
      continue;
    }
    for (const country of countries) {
      const key = country.toLowerCase();
      const before = seen.get(key);
      if (before !== undefined) {
        fail(`«${country}» уже есть в строке ${before}`);
        continue;
      }
      seen.set(key, at);
      rules.push({ country, supplier });
    }
  }
  if (rules.length > COUNTRY_SUPPLIERS_MAX) errors.push(`Не больше ${COUNTRY_SUPPLIERS_MAX} стран`);
  return { rules, errors };
}

/** A country and the city its searches depart from when the customer named none (stage 10, part 110). */
export interface CountryDeparture {
  readonly country: string;
  readonly city: string;
}
/** The countries of `search.countryDepartures` at most, and the longest name of a country or a city. */
export const COUNTRY_DEPARTURES_MAX = 50;
export const COUNTRY_DEPARTURE_NAME_MAX = 60;

/**
 * The cities of the departure by the country of `search.countryDepartures` (stage 10, part 110 —
 * the owner, 2026-12-19: the tours to the UAE first from Almaty) — a line «Страна: город», the
 * countries of one city by commas («ОАЭ, Оман: Алматы») — and what is wrong in them; a country once
 * (normalizeName: without regard to case, spaces and «ё»).
 */
export function parseCountryDepartures(text: string): {
  rules: CountryDeparture[];
  errors: string[];
} {
  const rules: CountryDeparture[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  for (const { line, at } of textLines(text)) {
    const fail = (why: string) => errors.push(`Строка ${at}: ${why}`);
    const colon = line.indexOf(':');
    if (colon < 0) {
      fail('нет двоеточия — пишите «Страна: город вылета», например «ОАЭ: Алматы»');
      continue;
    }
    const city = line.slice(colon + 1).trim();
    const countries = line
      .slice(0, colon)
      .split(',')
      .map((one) => one.trim());
    if (city === '' || countries.some((one) => one === '')) {
      fail('нужны страна и город через двоеточие: «Страна: город вылета»');
      continue;
    }
    if ([city, ...countries].some((one) => one.length > COUNTRY_DEPARTURE_NAME_MAX)) {
      fail(`название длиннее ${COUNTRY_DEPARTURE_NAME_MAX} символов`);
      continue;
    }
    for (const country of countries) {
      const key = normalizeName(country);
      const before = seen.get(key);
      if (before !== undefined) {
        fail(`«${country}» уже есть в строке ${before}`);
        continue;
      }
      seen.set(key, at);
      rules.push({ country, city });
    }
  }
  if (rules.length > COUNTRY_DEPARTURES_MAX) {
    errors.push(`Не больше ${COUNTRY_DEPARTURES_MAX} стран`);
  }
  return { rules, errors };
}

/** The city of the rule of `country` (normalizeName: case, spaces, «ё»); undefined — none. */
export function countryDepartureOf(
  rules: readonly CountryDeparture[],
  country: string,
): string | undefined {
  const key = normalizeName(country);
  return rules.find((rule) => normalizeName(rule.country) === key)?.city;
}

/** A page of a supplier's own search: the code of the supplier and the address of the page. */
export interface SupplierSearchPage {
  readonly code: string;
  readonly url: string;
}

/**
 * The pages of the suppliers' own search of `search.supplierSearchPages` (stage 10, part 58): a line
 * «код поставщика = адрес страницы поиска», the address `https://`; and what is wrong in it.
 */
export function parseSupplierPages(text: string): {
  pages: SupplierSearchPage[];
  errors: string[];
} {
  const pages: SupplierSearchPage[] = [];
  const errors: string[] = [];
  for (const { line, at } of textLines(text)) {
    const fail = (why: string) => errors.push(`Строка ${at}: ${why}`);
    const sign = line.indexOf('=');
    if (sign < 0) {
      fail('нет знака «=» — пишите «код = адрес», например «kompas = https://…/search_tour»');
      continue;
    }
    const code = line.slice(0, sign).trim().toLowerCase();
    const url = line.slice(sign + 1).trim();
    if (!/^[a-z0-9_-]{1,50}$/u.test(code)) {
      fail('код поставщика — латиницей, как в разделе «Поставщики», например kompas');
      continue;
    }
    // z.url, not the global URL: the build of the contracts has no DOM and no Node types.
    if (!HTTPS_URL.safeParse(url).success) {
      fail('адрес страницы должен начинаться с https://');
      continue;
    }
    if (pages.some((page) => page.code === code)) {
      fail(`поставщик ${code} уже назван выше`);
      continue;
    }
    pages.push({ code, url });
  }
  return { pages, errors };
}
