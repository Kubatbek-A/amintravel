import { parseSupplierPages, SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { type LinkOffer, supplierLinkOf, supplierSearchUrl } from './supplier-link.js';

/*
 * «Перейти к поставщику» (stage 10, part 58): the page of the supplier's search of the agency's
 * account with the variant filled in, by the owner's requests of the pages of Kompas and Crystal Bay
 * (the task of 2026-12-07, point 20).
 */

const PAGES = parseSupplierPages(SETTINGS['search.supplierSearchPages'].default.pages).pages;

const kompas: LinkOffer = {
  request: {
    departureId: '912',
    countryId: '32',
    hotelId: '20851',
    checkIn: '2027-01-05',
    nights: 7,
    adults: 2,
    childrenAges: [],
    currencyId: '2',
    roomKey: '15',
    mealKey: '3',
    tourKey: '0',
  },
  resortExternalId: '2677',
  checkIn: '2027-01-05',
  nights: 7,
  adults: 2,
  childrenAges: [],
  room: 'TWIN BUILDING ROOM - BLOCK',
  meal: 'BB',
};

const crystal: LinkOffer = {
  ...kompas,
  request: {
    ...kompas.request,
    departureId: '2010',
    countryId: '43',
    hotelId: '219',
    tourKey: '124',
  },
  resortExternalId: '881',
};

const paramsOf = (url: string) => Object.fromEntries(new URL(url).searchParams);

describe('the page of the supplier’s search with the variant (stage 10, part 58)', () => {
  it('opens the search of the account of Kompas with the variant, as the page sends it', () => {
    const url = supplierSearchUrl('https://online.kz.kompastour.com/search_tour', kompas)!;

    expect(url.startsWith('https://online.kz.kompastour.com/search_tour?TOWNFROMINC=912&')).toBe(
      true,
    );
    expect(paramsOf(url)).toEqual({
      TOWNFROMINC: '912',
      STATEINC: '32',
      TOURINC: '0',
      CHECKIN_BEG: '20270105',
      CHECKIN_END: '20270105',
      NIGHTS_FROM: '7',
      NIGHTS_TILL: '7',
      ADULT: '2',
      CHILD: '0',
      CURRENCY: '2',
      TOWNS_ANY: '0',
      TOWNS: '2677',
      STARS_ANY: '1',
      HOTELS_ANY: '0',
      HOTELS: '20851',
      MEALS_ANY: '1',
      ROOMS_ANY: '1',
      FREIGHT: '1',
      FILTER: '1',
      PRICEPAGE: '1',
      DOLOAD: '1',
    });
    // No service parameter of the page's own requests, no login.
    expect(url).not.toMatch(/samo_action|rev=|_=|login|password/iu);
  });

  it('opens the search of Crystal Bay with its tour', () => {
    const url = supplierSearchUrl('https://booking.crystalbay.com/search_tour?', crystal)!;

    expect(url.startsWith('https://booking.crystalbay.com/search_tour?TOWNFROMINC=2010&')).toBe(
      true,
    );
    expect(paramsOf(url)).toMatchObject({
      STATEINC: '43',
      TOURINC: '124',
      HOTELS_ANY: '0',
      HOTELS: '219',
      DOLOAD: '1',
    });
  });

  it('gives the children and their ages as the page does: `CHILD=2&AGES=4,6`', () => {
    const url = supplierSearchUrl('https://online.kz.kompastour.com/search_tour', {
      ...kompas,
      childrenAges: [4, 6],
    })!;

    expect(url).toContain('&CHILD=2&AGES=4,6&');
  });

  it('leaves out a negative id of a hotel (a group of hotels of Kompas, not understood yet)', () => {
    const url = supplierSearchUrl('https://online.kz.kompastour.com/search_tour', {
      ...kompas,
      request: { ...kompas.request, hotelId: '-855873' },
    })!;

    expect(paramsOf(url)).toMatchObject({ HOTELS_ANY: '1', HOTELS: '' });
    expect(url).not.toContain('855873');
  });

  it('answers by the page of the supplier of the offer, with the room and the meal to pick there', () => {
    expect(supplierLinkOf({ ...kompas, supplierCode: 'kompas' }, PAGES)).toMatchObject({
      missing: null,
      choose: { room: 'TWIN BUILDING ROOM - BLOCK', meal: 'BB' },
    });
    expect(
      supplierLinkOf({ ...crystal, supplierCode: 'crystalbay' }, PAGES).url?.startsWith(
        'https://booking.crystalbay.com/search_tour?',
      ),
    ).toBe(true);
  });

  it('has no address for a supplier without a page, nor for an offer without the ids', () => {
    expect(supplierLinkOf({ ...kompas, supplierCode: 'other' }, PAGES)).toMatchObject({
      url: null,
      missing: 'supplier',
    });
    expect(supplierLinkOf({ ...kompas, request: {}, supplierCode: 'kompas' }, PAGES)).toMatchObject(
      { url: null, missing: 'ids' },
    );
  });

  it('reads the pages of the setting and what is wrong in them', () => {
    expect(PAGES.map((page) => page.code)).toEqual(['kompas', 'crystalbay']);
    expect(parseSupplierPages('kompas http://x').errors).toHaveLength(1);
    expect(parseSupplierPages('kompas = http://x').errors).toHaveLength(1);
  });
});
