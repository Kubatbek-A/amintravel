import { describe, expect, it } from 'vitest';
import {
  asksForContact,
  consentIn,
  datesIn,
  filePromised,
  NOTHING_GOING,
  unknownDates,
} from './reply-checks.js';

describe('the dates of a reply (stage 10, part 93)', () => {
  it('reads the days of the numbers, of ISO and of the words, both of a span', () => {
    expect([...datesIn('Вылет 29.12, обратно 05.01.2027; в базе 2026-12-29')].sort()).toEqual([
      '01-05',
      '12-29',
    ]);
    expect([...datesIn('с 29 по 31 декабря, 3 января')].sort()).toEqual([
      '01-03',
      '12-29',
      '12-31',
    ]);
    // Not a date: a price, nights, a time.
    expect([...datesIn('1 234,50 USD за 7 ночей, вылет в 23.55')]).toEqual([]);
  });

  it('finds the day nothing of the dialogue has: «31 декабря» of the departures of 29.12', () => {
    const known = '{"offers":[{"check_in":"2026-12-29","nights":7}]} Клиент: на Новый год';
    expect(unknownDates('Отлично, вылет 31 декабря, подтверждаю бронь', known)).toEqual(['12-31']);
    expect(
      unknownDates('Отлично, вылет 29 декабря, обратно 5 января', `${known} 2027-01-05`),
    ).toEqual([]);
  });
});

describe('the consent of the customer (stage 10, part 93)', () => {
  it('reads a short consent to a variant', () => {
    for (const said of [
      'Давайте этот',
      'бронируем',
      'Беру №2',
      'Хорошо, оформляем',
      'Да, этот вариант подходит',
      'давайте №3',
      'Алабыз',
    ]) {
      expect([said, consentIn(said)]).toEqual([said, true]);
    }
  });

  it('reads no consent in a question, an ask of another, a new search', () => {
    for (const said of [
      'А этот вариант подходит для детей?',
      'Давайте в Турцию посмотрим',
      'Дорого, есть дешевле?',
      'Подходит, но хотим другой отель',
      'беру, но подумаю ещё',
      'Покажите ещё',
      'Нас такой график устраивает, оставляем вылет из Бишкека.',
      'Согласны лететь из Алматы',
      '',
    ]) {
      expect([said, consentIn(said)]).toEqual([said, false]);
    }
  });

  it('reads no consent in a new condition of the search or a Kyrgyz «ок» (final review)', () => {
    for (const said of [
      'давайте 7 ночей',
      'давайте вариант с завтраком',
      'давайте 5 звезд',
      'давайте 15 января',
      'давайте 2 взрослых и ребенок',
      'давайте это обсудим',
      'этот вариант на 10 ночей',
      'ок, давайте вариант подороже',
      'макул',
      'Макул, көрсөтүңүз',
    ]) {
      expect([said, consentIn(said)]).toEqual([said, false]);
    }
  });

  it('reads «бронируйте №2», «давайте второй вариант», «хочу этот» (final review)', () => {
    for (const said of [
      'бронируйте №2',
      'Бронируйте второй',
      'Давайте второй вариант',
      'давайте второй',
      'хочу этот',
      'давайте 2',
    ]) {
      expect([said, consentIn(said)]).toEqual([said, true]);
    }
  });

  it('knows the question of the name or the phone', () => {
    expect(asksForContact('Отлично! Как к вам обращаться?')).toBe(true);
    expect(asksForContact('Напишите, пожалуйста, ваше имя и телефон')).toBe(true);
    expect(asksForContact('Подобрала ещё варианты')).toBe(false);
  });
});

/** The owner's dialogue of 13.12.2026: «Отправляю подробную программу тура в PDF» — no PDF went. */
describe('a file promised that does not go (stage 10, part 100)', () => {
  it('reads a promise of a document, a PDF, a program sent now — Russian and Kyrgyz', () => {
    for (const reply of [
      'Отправляю подробную программу тура в PDF.\n\nПодселение учла.',
      'Сейчас пришлю программу тура.',
      'Прикрепляю PDF с программой.',
      'Высылаю вам документ с программой.',
      'Направляю программу файлом.',
      'Вот программа тура в PDF.',
      'Программа тура отправлена.',
      'Программаны PDF түрүндө жөнөтөм.',
    ]) {
      expect([reply, filePromised(reply, NOTHING_GOING)]).toEqual([reply, 'document']);
    }
  });

  it('reads a promise of a photo sent now', () => {
    for (const reply of [
      'Отправляю фото тура.',
      'Сейчас скину фотографии.',
      'Сүрөттөрдү жиберем.',
    ]) {
      expect([reply, filePromised(reply, NOTHING_GOING)]).toEqual([reply, 'photo']);
    }
  });

  it('passes the usual replies: a lead or a request to the manager, the manager sends, a list, a question, a negation', () => {
    for (const reply of [
      'Отправлю заявку менеджеру, он свяжется с вами.',
      'Подробную программу файлом пришлёт менеджер.',
      'Менеджер отправит вам программу в PDF.',
      'Пришлю подборку отелей.',
      'Хотите, отправлю программу в PDF?',
      'Программу файлом сейчас отправить не могу, её пришлёт менеджер.',
      'Не отправляю файлы в Instagram, программу пришлёт менеджер.',
      'Отправляю запрос менеджеру на программу.',
      'Программу я отправляла выше.',
      'Отправляю программу тура текстом: день 1 - Стамбул.',
      'В программе Стамбул, Троя и Памуккале.',
      'Фото скинула вам выше.',
    ]) {
      expect([reply, filePromised(reply, NOTHING_GOING)]).toEqual([reply, undefined]);
    }
  });

  it('passes the promise of a file that goes in the pass; the other kind is still read', () => {
    expect(filePromised('Отправляю программу тура в PDF.', { document: true, photo: false })).toBe(
      undefined,
    );
    expect(filePromised('Отправляю фото отеля.', { document: false, photo: true })).toBe(undefined);
    expect(filePromised('Отправляю фото и программу.', { document: true, photo: false })).toBe(
      'photo',
    );
  });
});
