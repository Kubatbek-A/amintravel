import type { StoredHotelRoom } from '../db/schema.js';
import { cutText, hotelLine, hotelText } from '../suppliers/hotel-text.js';

/*
 * The public page of a hotel at kompastour.com (stage 6, part 5c; the owner's decision 2: the
 * details of a hotel — also of an offer of Crystal Bay — come from here, not from SAMO). Studied
 * live on 2026-10-27: `/kg/rus/country/<country>/<resort>/<hotel>/` — the heading with the stars,
 * the address (`location`), the slider of photos (`sp-image`), the description (`hotel_descr` →
 * `html_editor`: paragraphs and lists), the rooms (`room_descr`: the name in bold, the text, the
 * list «В номере» with paid items marked `pay`), the groups of features (`hotel_descr_title` +
 * `hotel_prop`: «Инфраструктура», «Расстояние до моря», «Пляж»), the notes («Важная информация»:
 * check-in and check-out, a deposit). The site map `/kg/rus/sitemap/` lists every page of a hotel.
 *
 * Read as `hotel-text.ts` reads a supplier's text: forward passes over the string, bounded, no
 * regular expression over the whole page that could go back; the texts become plain text (data for
 * the model and the manager, never markup). Nothing of the page is a credential.
 */

export const KOMPAS_SITE = 'https://kompastour.com';
/** The pages of the hotels in the locale of Kyrgyzstan, in Russian. */
export const KOMPAS_PAGES_PATH = '/kg/rus/country';
export const KOMPAS_SITEMAP_PATH = '/kg/rus/sitemap/';
/** The hosts a link of Kompas may name. */
const KOMPAS_HOSTS = new Set(['kompastour.com', 'www.kompastour.com']);

/** Characters of a page read, at most: a runaway page is not looked at beyond. */
export const PAGE_SOURCE_MAX = 2 * 1024 * 1024;
/** The texts kept, as the table keeps them (`supplier_hotel_details`). */
/**
 * The longest description kept (stage 6, part 5l: what stands past 3 000 characters — the gala
 * dinner, the extra payments — is what the customers ask about; the longest measured page, 6 347).
 */
export const PAGE_DESCRIPTION_MAX = 12_000;
export const PAGE_LOCATION_MAX = 3_000;
export const PAGE_ADDRESS_MAX = 300;
export const PAGE_NOTES_MAX = 1_000;
export const PAGE_ROOMS_MAX = 30;
export const PAGE_ROOM_NAME_MAX = 100;
export const PAGE_ROOM_TEXT_MAX = 500;
export const PAGE_ROOM_ITEMS_MAX = 30;
export const PAGE_ROOM_ITEM_MAX = 60;
export const PAGE_AMENITIES_MAX = 60;
export const PAGE_AMENITY_MAX = 100;
export const PAGE_PHOTOS_MAX = 30;
/** Photos of one room kept, at most (stage 6, part 5l). */
export const PAGE_ROOM_PHOTOS_MAX = 6;
const PAGE_NAME_MAX = 200;

/** A part of a path of a page of a hotel: `tianze_beach_resort`, `the_palmy_phuquoc_resort_spa`. */
const SLUG = '[a-z0-9_-]+';
const HOTEL_PATH = new RegExp(`^/(${SLUG})/(${SLUG})/(${SLUG})/?$`);
const LOCALIZED_HOTEL_PATH = new RegExp(
  `^/[a-z]{2}/[a-z]{3}/country/(${SLUG})/(${SLUG})/(${SLUG})/?$`,
);
const SITEMAP_HOTEL_PATH = new RegExp(`^/kg/rus/country/(${SLUG})/(${SLUG})/(${SLUG})/$`);
/** The groups of features that say where the hotel stands: the location for the model. */
const LOCATION_GROUP = /море|пляж|лини|располож|расстоян/iu;

/** What the page of a hotel says. */
export interface KompasHotelPage {
  name: string;
  /** 1 to 5 from the heading («Tianze Beach Resort 4*»); null without. */
  stars: number | null;
  address?: string;
  description?: string;
  /** The groups of features about the sea, the beach and the place, as lines. */
  location?: string;
  amenities: { group: string; name: string }[];
  rooms: StoredHotelRoom[];
  notes?: string;
  /** Absolute `https://` links to the photos of the slider, each once. */
  photos: string[];
}

/** A page of a hotel in the site map. */
export interface SitemapHotelPage {
  url: string;
  countrySlug: string;
  resortSlug: string;
  slug: string;
}

const pageUrl = (site: string, country: string, resort: string, hotel: string): string =>
  `${site}${KOMPAS_PAGES_PATH}/${country}/${resort}/${hotel}/`;

/**
 * The page of a hotel at `site` from the link of a price of Kompas (`hotelUrl`:
 * `https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/`) or from
 * a page of another locale; undefined for anything else (another host, a path that is not a page
 * of a hotel, not a link).
 */
export function kompasPageUrlOf(hotelUrl: unknown, site = KOMPAS_SITE): string | undefined {
  if (typeof hotelUrl !== 'string' || !URL.canParse(hotelUrl)) return undefined;
  const url = new URL(hotelUrl);
  if (url.protocol !== 'https:' || !KOMPAS_HOSTS.has(url.hostname)) return undefined;
  if (url.pathname === '/hotel_redirect.php') {
    const target = url.searchParams.get('redirect_url') ?? '';
    const match = HOTEL_PATH.exec(target);
    return match === null ? undefined : pageUrl(site, match[1]!, match[2]!, match[3]!);
  }
  const match = LOCALIZED_HOTEL_PATH.exec(url.pathname);
  return match === null ? undefined : pageUrl(site, match[1]!, match[2]!, match[3]!);
}

/** The pages of hotels the site map lists (`<loc>` of `/kg/rus/country/<a>/<b>/<c>/`), in its order. */
export function kompasSitemapHotels(xml: string, site = KOMPAS_SITE): SitemapHotelPage[] {
  const pages: SitemapHotelPage[] = [];
  const LOC = /<loc>\s*([^<\s]+)\s*<\/loc>/g;
  for (let found = LOC.exec(xml); found !== null; found = LOC.exec(xml)) {
    const text = found[1]!;
    if (!URL.canParse(text)) continue;
    const url = new URL(text);
    if (!KOMPAS_HOSTS.has(url.hostname)) continue;
    const match = SITEMAP_HOTEL_PATH.exec(url.pathname);
    if (match === null) continue;
    pages.push({
      url: pageUrl(site, match[1]!, match[2]!, match[3]!),
      countrySlug: match[1]!,
      resortSlug: match[2]!,
      slug: match[3]!,
    });
  }
  return pages;
}

/** The start (`<`) of the element whose class attribute is exactly `className`, from `from`; -1 when none. */
function findClass(html: string, className: string, from = 0): number {
  const at = html.indexOf(`class="${className}"`, from);
  return at === -1 ? -1 : html.lastIndexOf('<', at);
}

/** The same for a class attribute that starts with `prefix` (`html_editor light action close`). */
function findClassPrefix(html: string, prefix: string, from = 0): number {
  const at = html.indexOf(`class="${prefix}`, from);
  return at === -1 ? -1 : html.lastIndexOf('<', at);
}

/**
 * The inner HTML of the element that opens at `start`, found by counting its nested elements of
 * the same tag (a `div` inside a `div`); undefined when the element never closes.
 */
function elementAt(html: string, start: number): { inner: string; end: number } | undefined {
  const tag = /^<([a-z][a-z0-9]*)/i.exec(html.slice(start, start + 20))?.[1]?.toLowerCase();
  if (tag === undefined) return undefined;
  const open = html.indexOf('>', start);
  if (open === -1) return undefined;
  const marks = new RegExp(`<(/?)${tag}\\b`, 'gi');
  marks.lastIndex = open + 1;
  let depth = 1;
  for (let mark = marks.exec(html); mark !== null; mark = marks.exec(html)) {
    depth += mark[1] === '/' ? -1 : 1;
    if (depth === 0) return { inner: html.slice(open + 1, mark.index), end: mark.index };
  }
  return undefined;
}

/** The inner HTML of the first element of class `className` in `html`. */
function innerOfClass(html: string, className: string, from = 0): string | undefined {
  const at = findClass(html, className, from);
  return at === -1 ? undefined : elementAt(html, at)?.inner;
}

/** The text of a `<strong>` at the start of a block (the name of a room), and the block without it. */
function splitBold(inner: string): { bold?: string; rest: string } {
  const bold = /<strong[^>]*>([\s\S]*?)<\/strong>/i.exec(inner);
  if (bold === null) return { rest: inner };
  return {
    bold: bold[1],
    rest: inner.slice(0, bold.index) + inner.slice(bold.index + bold[0].length),
  };
}

/**
 * The link of the photo of an `<img>` tag (`data-src` first: the site loads them lazily), absolute,
 * `https://` at the site's host; undefined for anything else.
 */
function photoOfTag(tag: string): string | undefined {
  const src = (/\sdata-src="([^"]+)"/i.exec(tag) ?? /\ssrc="([^"]+)"/i.exec(tag))?.[1];
  if (src === undefined || !URL.canParse(src, KOMPAS_SITE)) return undefined;
  const url = new URL(src, KOMPAS_SITE);
  if (url.protocol !== 'https:' || !KOMPAS_HOSTS.has(url.hostname)) return undefined;
  return url.href.length <= 500 ? url.href : undefined;
}

/** The photos of one room (`hotels_rooms_images`, stage 6, part 5l), each once, at most PAGE_ROOM_PHOTOS_MAX. */
function roomPhotosOf(room: string): string[] {
  const photos: string[] = [];
  const IMG = /<img\b[^>]*>/gi;
  for (
    let tag = IMG.exec(room);
    tag !== null && photos.length < PAGE_ROOM_PHOTOS_MAX;
    tag = IMG.exec(room)
  ) {
    if (!tag[0].includes('hotels_rooms_images')) continue;
    const photo = photoOfTag(tag[0]);
    if (photo !== undefined && !photos.includes(photo)) photos.push(photo);
  }
  return photos;
}

/** The rooms of the column (`room_descr`), each with its text, its list «В номере» and its photos. */
function roomsOf(descr: string): StoredHotelRoom[] {
  const rooms: StoredHotelRoom[] = [];
  let from = 0;
  while (rooms.length < PAGE_ROOMS_MAX) {
    const at = findClass(descr, 'room_descr', from);
    if (at === -1) break;
    const element = elementAt(descr, at);
    if (element === undefined) break;
    from = element.end;
    const editorAt = findClassPrefix(element.inner, 'html_editor');
    const editor = editorAt === -1 ? undefined : elementAt(element.inner, editorAt)?.inner;
    if (editor === undefined) continue;
    const { bold, rest } = splitBold(editor);
    const name = hotelLine(bold, PAGE_ROOM_NAME_MAX);
    if (name === undefined) continue;
    const text = hotelLine(rest, PAGE_ROOM_TEXT_MAX);
    const inRoom: string[] = [];
    const list = innerOfClass(element.inner, 'in_number_list');
    if (list !== undefined) {
      const ITEM = /<div class="([^"]*)"\s*>([\s\S]*?)<\/div>/g;
      for (
        let item = ITEM.exec(list);
        item !== null && inRoom.length < PAGE_ROOM_ITEMS_MAX;
        item = ITEM.exec(list)
      ) {
        const line = hotelLine(item[2], PAGE_ROOM_ITEM_MAX);
        if (line === undefined) continue;
        inRoom.push(item[1]!.split(/\s+/).includes('pay') ? `${line} (платно)` : line);
      }
    }
    const photos = roomPhotosOf(element.inner);
    rooms.push({
      name,
      ...(text === undefined ? {} : { text }),
      inRoom,
      ...(photos.length === 0 ? {} : { photos }),
    });
  }
  return rooms;
}

/** The groups of features (`hotel_descr_title` exactly, then `hotel_prop` with its items) of the column. */
function amenitiesOf(descr: string): { group: string; name: string }[] {
  const amenities: { group: string; name: string }[] = [];
  let from = 0;
  while (amenities.length < PAGE_AMENITIES_MAX) {
    const titleAt = findClass(descr, 'hotel_descr_title', from);
    if (titleAt === -1) break;
    const title = elementAt(descr, titleAt);
    if (title === undefined) break;
    from = title.end;
    const group = hotelLine(title.inner, PAGE_AMENITY_MAX);
    const propAt = findClass(descr, 'hotel_prop', from);
    if (propAt === -1) break;
    const prop = elementAt(descr, propAt);
    if (prop === undefined) break;
    from = prop.end;
    if (group === undefined) continue;
    let itemFrom = 0;
    while (amenities.length < PAGE_AMENITIES_MAX) {
      const itemAt = findClass(prop.inner, 'item', itemFrom);
      if (itemAt === -1) break;
      const item = elementAt(prop.inner, itemAt);
      if (item === undefined) break;
      itemFrom = item.end;
      const name = hotelLine(item.inner, PAGE_AMENITY_MAX);
      if (name !== undefined) amenities.push({ group, name });
    }
  }
  return amenities;
}

/**
 * The photos of the slider (`sp-image`), absolute, `https://` at the site's host, each once. The
 * site loads them lazily: `data-src` holds the photo and `src` a blank placeholder
 * (`/slider-pro-master/css/images/blank.gif`), so `data-src` is read first.
 */
function photosOf(info: string): string[] {
  const photos: string[] = [];
  const IMG = /<img\b[^>]*>/gi;
  for (
    let tag = IMG.exec(info);
    tag !== null && photos.length < PAGE_PHOTOS_MAX;
    tag = IMG.exec(info)
  ) {
    if (!tag[0].includes('class="sp-image"')) continue;
    const photo = photoOfTag(tag[0]);
    if (photo !== undefined && !photos.includes(photo)) photos.push(photo);
  }
  return photos;
}

/**
 * What the page of a hotel says; undefined when `html` is not such a page (no `hotel_info` block
 * with a heading: the country page the site redirects a gone hotel to, an error page).
 */
export function parseKompasHotelPage(html: string): KompasHotelPage | undefined {
  const source = html.slice(0, PAGE_SOURCE_MAX);
  // Scripts and styles go first: a script may write the markers of a page (`document.write`).
  const clean = source.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  const infoAt = findClass(clean, 'hotel_info');
  if (infoAt === -1) return undefined;
  const info = elementAt(clean, infoAt)?.inner ?? clean.slice(infoAt);
  const heading = /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(info)?.[1];
  const title = heading === undefined ? undefined : hotelLine(heading, PAGE_NAME_MAX);
  if (title === undefined) return undefined;
  const stars = /\s([1-5])\*$/.exec(title);
  const page: KompasHotelPage = {
    name: stars === null ? title : title.slice(0, stars.index).trim(),
    stars: stars === null ? null : Number(stars[1]),
    amenities: [],
    rooms: [],
    photos: photosOf(info),
  };
  const address = hotelLine(innerOfClass(info, 'location'), PAGE_ADDRESS_MAX);
  if (address !== undefined) page.address = address;
  const notes = hotelText(
    innerOfClass(innerOfClass(info, 'dop_info') ?? '', 'text'),
    PAGE_NOTES_MAX,
  );
  if (notes !== undefined) page.notes = notes;
  const descrAt = findClass(info, 'hotel_descr');
  if (descrAt === -1) return page;
  const descr = elementAt(info, descrAt)?.inner ?? info.slice(descrAt);
  const editorAt = findClassPrefix(descr, 'html_editor');
  const description =
    editorAt === -1
      ? undefined
      : hotelText(elementAt(descr, editorAt)?.inner, PAGE_DESCRIPTION_MAX);
  if (description !== undefined) page.description = description;
  // The rooms and the groups of features stand after the description block, in the same column.
  page.rooms = roomsOf(info);
  page.amenities = amenitiesOf(info);
  const groups = new Map<string, string[]>();
  for (const { group, name } of page.amenities) {
    if (!LOCATION_GROUP.test(group)) continue;
    groups.set(group, [...(groups.get(group) ?? []), name]);
  }
  if (groups.size > 0) {
    page.location = cutText(
      [...groups].map(([group, names]) => `${group}: ${names.join(', ')}`).join('; '),
      PAGE_LOCATION_MAX,
    );
  }
  return page;
}
