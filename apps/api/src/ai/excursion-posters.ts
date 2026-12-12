import type { ExcursionTourDate } from '@amin/contracts';
import { splitText } from '../channels/instagram/instagram-text.js';
import { instagramPlain } from '../channels/instagram/instagram-plain.js';
import type { ReplyFile } from '../conversations/reply-files.js';
import type { ReplyList } from '../conversations/reply-list.js';
import type { Channel } from '../db/schema.js';
import type {
  ExcursionFileData,
  ExcursionPosterData,
  ExcursionTourData,
  SentExcursion,
} from '../excursions/excursion-tours.js';
import { excursionFileName, extensionOf } from '../excursions/excursion-files.js';
import { formatMoney } from './ai-format.js';
import {
  clientText,
  datesOfPoster,
  datesShown,
  EXCURSION_POSTER_DATES_HEAD,
  excursionForAi,
  excursionListKey,
  type ExcursionWindow,
  excursionTourText,
  posterForAi,
  type ShownExcursion,
  tourNameForAi,
} from './excursion-tours-for-ai.js';
import { dayOf, INSTAGRAM_LIST_PART_MAX_BYTES } from './offer-list.js';

/*
 * The posters of the excursion tours to the customer (stage 10, part 99; the owner: «Клиенту нужно
 * отправлять такие шаблоны. Также нужно отправлять фото нужного тура … и также отправить документ
 * pdf»): the text of the poster of the dates shown as the managers pasted it (the partner cut),
 * under it the dates of the poster with their prices and the line of the manager, the fee on
 * arrival when the poster does not tell it (the owner: «Про доплаты надо обяз писать»), the photos
 * of the poster after it; the PDF of the program of the one tour shown. Nothing the dialogue has
 * goes again unless the customer asks. Pure functions.
 */

export { EXCURSION_POSTER_DATES_HEAD };
/** The most tours shown at once (as Instagram's list of part 97). */
export const EXCURSION_TOURS_SHOWN = 3;
/** The most dates under a poster (the posters of the owner have up to 13). */
export const EXCURSION_POSTER_DATES_MAX = 20;
/** The last line under a poster (the owner). */
export const EXCURSION_POSTER_CLOSE = 'Точную сумму и наличие мест подтвердит менеджер';
/** Nothing sent before (a dialogue of the tests). */
export const NOTHING_SENT: SentExcursion = { urls: new Set(), texts: [] };

/** The poster of a tour shown and its dates; null — the block of part 97. */
export interface PickedPoster {
  poster: ExcursionPosterData;
  dates: ExcursionTourDate[];
}

/**
 * The poster of a tour shown (stage 10, part 99): the one whose period holds the first date shown
 * (of the customer's window, else the nearest to it, else the nearest of all), with every date of
 * the tour its period holds; null — no poster holds it.
 */
export function posterOf(shown: ShownExcursion): PickedPoster | null {
  const first = shown.dates[0];
  if (first === undefined) return null;
  const poster = (shown.tour.posters ?? []).find(
    (one) => one.startsOn <= first.departsOn && first.departsOn <= one.endsOn,
  );
  if (poster === undefined || poster.text.trim() === '') return null;
  return {
    poster,
    dates: datesOfPoster(shown.tour, poster).slice(0, EXCURSION_POSTER_DATES_MAX),
  };
}

/** A price of a person under a poster: «599 $», «1 099 $», «550 €», «45 000 сом». */
export function posterPrice(price: number, currency: string): string {
  const sign = ({ USD: '$', EUR: '€', KGS: 'сом' } as Record<string, string>)[currency];
  const money = formatMoney(price, currency);
  return sign === undefined ? money : `${money.slice(0, -currency.length)}${sign}`;
}

/** The words of the fee in a text: «обязательной доплаты», «Обязательная доплата». */
const FEE_WORDS = /обязательн\p{L}*\s+доплат/iu;

/**
 * The poster tells the fee on arrival (stage 10, part 99): its words and its sum — the first number
 * of the tour's fee — are both in the text without the marks («Обязательных доплат нет» of a tour
 * with a fee has no sum: not told).
 */
export function feeTold(text: string, arrivalFee: string): boolean {
  const plain = text.replace(/[*_~]/gu, '');
  const sum = /\d[\d\s]*\d|\d/u.exec(arrivalFee)?.[0].replace(/\s/gu, '');
  if (!FEE_WORDS.test(plain)) return false;
  if (sum === undefined) return true;
  return new RegExp(`(?<![\\d])${sum}(?![\\d])`, 'u').test(plain.replace(/(?<=\d)\s(?=\d)/gu, ''));
}

/**
 * The message of a poster (WhatsApp's marks kept): its text as the managers pasted it (the
 * partner cut), a blank line, EXCURSION_POSTER_DATES_HEAD, a line of each of `dates` with the price
 * of a person, the fee on arrival when the poster does not tell it, EXCURSION_POSTER_CLOSE.
 */
export function posterText(
  tour: ExcursionTourData,
  poster: ExcursionPosterData,
  dates: readonly ExcursionTourDate[],
): string {
  const text = clientText(poster.text, tour);
  const fee =
    tour.arrivalFee === null || feeTold(text, tour.arrivalFee)
      ? []
      : [
          `❗ Обязательная доплата по прилёте: ${clientText(tour.arrivalFee, tour).replace(/\s*\n\s*/gu, '; ')}`,
        ];
  return [
    text,
    '',
    EXCURSION_POSTER_DATES_HEAD,
    ...dates.map((one) => `📅 ${dayOf(one.departsOn)} - ${posterPrice(one.price, one.currency)}`),
    ...fee,
    EXCURSION_POSTER_CLOSE,
  ].join('\n');
}

/**
 * The messages of a poster: WhatsApp's — one, as it is; Instagram's — without the marks
 * (instagramPlain: never a `_` inside a word nor a `5*`) in parts of INSTAGRAM_LIST_PART_MAX_BYTES at
 * most, cut at a paragraph, else a line (splitText): no line of the fee or the price is cut. The
 * block of the dates (the last paragraph) stays in the last part of the text when both fit, else it
 * is a part of its own (the owner's posters: the text is 900 bytes and more, so it is).
 */
export function posterParts(text: string, channel: Channel | undefined): string[] {
  if (channel !== 'instagram') return [text];
  return splitText(instagramPlain(text), INSTAGRAM_LIST_PART_MAX_BYTES);
}

/** The text a dialogue keeps of a poster sent: without the marks, one space between the words. */
const comparable = (text: string): string =>
  text.replace(/[*_~]/gu, '').replace(/\s+/gu, ' ').trim().toLowerCase();

/**
 * The poster was sent to the dialogue before: its first photo is among the files sent; a poster
 * without a photo — its text is in the texts of the AI, in a row (Instagram's parts too).
 */
export function posterSentBefore(
  tour: ExcursionTourData,
  poster: ExcursionPosterData,
  sent: SentExcursion,
): boolean {
  const photo = poster.photos[0];
  if (photo !== undefined) return sent.urls.has(photo.url);
  const own = comparable(clientText(poster.text, tour));
  return own !== '' && comparable(sent.texts.join('\n')).includes(own);
}

/** What of a poster goes now (stage 10, part 100): posterSending. */
export type PosterSending = 'now' | 'photos' | 'before';

/** The mark of the text of a poster queued in the pass (filesQueued): it goes once. */
const posterMark = (poster: ExcursionPosterData): string => `poster:${poster.id}`;

/**
 * What of a poster goes now (stage 10, part 100; the owner, 13.12.2026: «Отправляет теперь
 * документ а фото нет» — the posters were shown as texts before their photos were uploaded): `now`
 * — its text and its photos; `photos` — its photos alone: its text went before without them, or the
 * customer asks for the photo (`photo`) after its text or its photo went; `before` — nothing: its
 * photo went (and the text with it), its text went and it has no photo, or the photo asked is
 * queued in the pass already. A photo is known by its own address — in the dialogue or queued in
 * the pass; the text by its words in the texts of the AI (posterSentBefore of the poster without
 * its photos) or by its mark of the pass. `again` — the whole poster.
 */
export function posterSending(
  tour: ExcursionTourData,
  poster: ExcursionPosterData,
  sent: SentExcursion,
  options: { again: boolean; photo?: boolean; queued?: Set<string> | undefined },
): PosterSending {
  if (options.again) return 'now';
  const queued = poster.photos.some((one) => options.queued?.has(one.url) === true);
  const photoSent = queued || poster.photos.some((one) => sent.urls.has(one.url));
  const textSent =
    options.queued?.has(posterMark(poster)) === true ||
    posterSentBefore(tour, { ...poster, photos: [] }, sent);
  if (options.photo === true && poster.photos.length > 0) {
    if (queued) return 'before';
    return photoSent || textSent ? 'photos' : 'now';
  }
  if (photoSent) return 'before';
  if (!textSent) return 'now';
  return poster.photos.length === 0 ? 'before' : 'photos';
}

/** A poster and its photos queued in the pass: neither goes twice. */
function queuePoster(
  queued: Set<string> | undefined,
  poster: ExcursionPosterData,
  sending: PosterSending,
): void {
  if (queued === undefined || sending === 'before') return;
  if (sending === 'now') queued.add(posterMark(poster));
  for (const photo of poster.photos) queued.add(photo.url);
}

/** The messages of a poster as `sending` says: its text in parts (`now`), then its photos. */
function posterPieces(
  tour: ExcursionTourData,
  picked: PickedPoster,
  channel: Channel | undefined,
  sending: 'now' | 'photos',
  parts: string[],
  files: { after: number; file: ReplyFile }[],
): void {
  if (sending === 'now') {
    parts.push(...posterParts(posterText(tour, picked.poster, picked.dates), channel));
  }
  for (const file of photosOf(tour, picked.poster)) files.push({ after: parts.length, file });
}

/** The photos of a poster as the customer gets them, named by the tour and the poster. */
function photosOf(tour: ExcursionTourData, poster: ExcursionPosterData): ReplyFile[] {
  return poster.photos.map((photo, at) => {
    const type = photo.mimeType as Parameters<typeof extensionOf>[0];
    const own = `${tourNameForAi(tour)} - ${clientText(poster.title, tour)}${at === 0 ? '' : ` ${at + 1}`}`;
    return {
      kind: 'image',
      url: photo.url,
      mimeType: photo.mimeType,
      fileName: excursionFileName(`${own}.${extensionOf(type)}`, `photo.${extensionOf(type)}`),
      caption: null,
    };
  });
}

/** The PDF of the program as the customer gets it: «<тур> - программа.pdf», the tour as its caption. */
export function programDocument(tour: ExcursionTourData, file: ExcursionFileData): ReplyFile {
  const name = tourNameForAi(tour);
  return {
    kind: 'document',
    url: file.url,
    mimeType: file.mimeType,
    fileName: excursionFileName(`${name} - программа.pdf`, 'program.pdf'),
    caption: `Программа тура «${name}»`,
  };
}

/**
 * What becomes of the PDF of the program of a tour: `sent_now` — it goes (`file`); `sent_before`
 * — the dialogue has it, or it is queued in this pass (`queued`), and the customer did not ask for
 * it again; `not_in_instagram` — Instagram takes no document here; `none` — the tour has none.
 */
export type ProgramStatus = 'sent_now' | 'sent_before' | 'not_in_instagram' | 'none';

/** The PDF of the program of a tour, as ProgramStatus says; a file sent now joins `queued`. */
export function programOf(
  tour: ExcursionTourData,
  channel: Channel | undefined,
  sent: SentExcursion,
  options: { again: boolean; queued?: Set<string> | undefined },
): { status: ProgramStatus; file?: ReplyFile } {
  const file = tour.programFile ?? null;
  if (file === null) return { status: 'none' };
  if (channel === 'instagram') return { status: 'not_in_instagram' };
  if (!options.again && (sent.urls.has(file.url) || options.queued?.has(file.url) === true)) {
    return { status: 'sent_before' };
  }
  options.queued?.add(file.url);
  return { status: 'sent_now', file: programDocument(tour, file) };
}

/** A tour of a showing: its poster and what became of it and of its PDF. */
export interface PosterShowing {
  shown: ShownExcursion;
  poster: ExcursionPosterData | null;
  posterDates: ExcursionTourDate[];
  /**
   * `now` — it goes; `photos` — its photos alone, its text went before (stage 10, part 100);
   * `before` — the dialogue has it; null — no poster (the block of part 97).
   */
  posterSent: PosterSending | null;
  /** The PDF of the one tour shown; `not_sent` — more tours shown; null — the tour has none. */
  program: ProgramStatus | 'not_sent' | null;
}

/**
 * The posters of the tours shown (stage 10, part 99; EXCURSION_TOURS_SHOWN at most, the caller's
 * order): a tour after a tour — the message(s) of its poster, its photos; the block of part 97 of
 * a tour without one (the head of the list before the first such); a poster the dialogue has —
 * nothing (`again`: the customer asked for it); the PDF of the one tour shown after its photos.
 * The list is null when nothing goes.
 */
export function excursionPosterList(
  country: string,
  shown: readonly ShownExcursion[],
  channel: Channel | undefined,
  sent: SentExcursion,
  options: { again: boolean; queued?: Set<string> | undefined },
): { list: ReplyList | null; showings: PosterShowing[] } {
  const parts: string[] = [];
  const files: { after: number; file: ReplyFile }[] = [];
  let headed = false;
  const showings = shown.map((one): PosterShowing => {
    const picked = posterOf(one);
    let posterSent: PosterShowing['posterSent'] = null;
    if (picked === null) {
      parts.push(excursionTourText(one, country, channel, !headed));
      headed = true;
    } else {
      // Stage 10, part 100: a photo by its own file — a poster shown as a text before its photos
      // were uploaded gets its photos alone.
      posterSent = posterSending(one.tour, picked.poster, sent, options);
      if (posterSent !== 'before') {
        posterPieces(one.tour, picked, channel, posterSent, parts, files);
        queuePoster(options.queued, picked.poster, posterSent);
      }
    }
    let program: PosterShowing['program'] = one.tour.programFile == null ? null : 'not_sent';
    if (shown.length === 1 && program !== null) {
      const made = programOf(one.tour, channel, sent, options);
      program = made.status;
      if (made.file !== undefined) files.push({ after: parts.length, file: made.file });
    }
    return {
      shown: one,
      poster: picked?.poster ?? null,
      posterDates: picked?.dates ?? [],
      posterSent,
      program,
    };
  });
  if (parts.length === 0 && files.length === 0) return { list: null, showings };
  return {
    list: {
      kind: 'excursions',
      key: excursionListKey(country),
      text: parts.join('\n\n'),
      parts,
      count: showings.length,
      ...(files.length === 0 ? {} : { files }),
    },
    showings,
  };
}

/** The poster of one tour get_excursion_tour sends (stage 10, part 100): what became of it. */
export interface TourPosterShowing {
  poster: ExcursionPosterData;
  dates: ExcursionTourDate[];
  /** As posterSending; `no_photo` — the photo asked, the poster has none: nothing goes. */
  sent: PosterSending | 'no_photo';
}

/**
 * The poster of a tour the customer named or chose (get_excursion_tour, stage 10, part 100: the
 * owner's «Комби» with the dates of the dialogue got the PDF and no poster): the poster of the
 * customer's dates — of the first of the tour's dates in the window, else of the nearest to it; no
 * dates — only when the customer asks for the photo: of the nearest date. What of it goes
 * (posterSending: the photo by its own file, the text once); `list` — its messages, null — nothing
 * goes. Null — no dates and no photo asked, or no poster with a text for them.
 */
export function tourPosterList(
  tour: ExcursionTourData,
  window: ExcursionWindow | null,
  channel: Channel | undefined,
  sent: SentExcursion,
  options: { again: boolean; photo: boolean; queued?: Set<string> | undefined },
): { list: ReplyList | null; showing: TourPosterShowing } | null {
  if (window === null && !options.photo) return null;
  const picked = posterOf({ tour, ...datesShown(tour.dates, window) });
  if (picked === null) return null;
  const { poster, dates } = picked;
  if (options.photo && poster.photos.length === 0) {
    return { list: null, showing: { poster, dates, sent: 'no_photo' } };
  }
  const sending = posterSending(tour, poster, sent, options);
  const showing: TourPosterShowing = { poster, dates, sent: sending };
  if (sending === 'before') return { list: null, showing };
  const parts: string[] = [];
  const files: { after: number; file: ReplyFile }[] = [];
  posterPieces(tour, picked, channel, sending, parts, files);
  queuePoster(options.queued, poster, sending);
  return {
    list: {
      kind: 'excursions',
      // Its own key: a search of the pass keeps its list (addReplyList drops a list of the same key).
      key: `${excursionListKey(tour.country)}:${tour.id}`,
      text: parts.join('\n\n'),
      parts,
      count: 1,
      ...(files.length === 0 ? {} : { files }),
    },
    showing,
  };
}

/**
 * A tour of a showing as the model reads it (search_excursion_tours): the tour (excursionForAi),
 * its poster — the title, the period, the facts, its dates and whether it went now or before — and
 * the other posters of the tour; what became of its PDF.
 */
export function posterShowingForAi(showing: PosterShowing, window: ExcursionWindow | null) {
  const { tour } = showing.shown;
  const others = (tour.posters ?? []).filter((one) => one.id !== showing.poster?.id);
  return {
    ...excursionForAi(showing.shown, window),
    poster:
      showing.poster === null
        ? null
        : { ...posterForAi(tour, showing.poster), sent: showing.posterSent },
    ...(others.length === 0
      ? {}
      : {
          other_posters: others.map((one) => {
            const { dates, ...rest } = posterForAi(tour, one);
            return { ...rest, dates: dates.length };
          }),
        }),
    // Stage 10, part 100: `none` told too — no PDF promised of a tour that has none.
    program_pdf: showing.program ?? 'none',
  };
}

/** The address of a file in a mark of the test chat (fileMark). */
const MARKED_FILE = /(?:🖼️ Фото|📄 PDF) «[^»\n]*»: (\S+)/gu;

/**
 * What a dialogue without a table was sent (the test chat, ai-eval: stage 10, part 99): the texts of
 * the AI, and the addresses of the files their marks name (fileMark).
 */
export function sentFromTexts(texts: readonly string[]): SentExcursion {
  return {
    urls: new Set(texts.flatMap((text) => [...text.matchAll(MARKED_FILE)].map((one) => one[1]!))),
    texts,
  };
}
