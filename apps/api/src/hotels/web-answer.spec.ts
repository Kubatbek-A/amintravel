import { describe, expect, it } from 'vitest';
import { checkQuotes, WEB_QUOTE_MAX, WEB_QUOTES_MAX } from './web-answer.js';

const PAGE = 'https://www.hilton.com/en/hotels/auhyihi-hilton-abu-dhabi-yas-island/';
const RESULTS = [
  {
    url: PAGE,
    title: 'Hilton Abu Dhabi Yas Island',
    snippet:
      'Stay and Play: enjoy one theme park ticket per night of your stay  to SeaWorld,\nFerrari World or Yas Waterworld. Free parking.',
  },
  { url: 'https://other.example/blog', title: 'A blog', snippet: 'Free shuttle to the parks.' },
];

describe('the quotes of the web search kept (stage 10, part 90)', () => {
  it('keeps a quote only when the result of that very address has it word for word', () => {
    const kept = checkQuotes(
      [
        // Spaces, a line break and the case do not matter; a trailing slash neither.
        {
          text: 'enjoy one Theme Park ticket per night of your stay to SeaWorld, Ferrari World',
          url: PAGE.slice(0, -1),
        },
        // Another result's text under this address: made up.
        { text: 'Free shuttle to the parks.', url: PAGE },
        // Not in any result: made up.
        { text: 'Free access to Warner Bros. World every day.', url: PAGE },
        // An address the search did not see.
        { text: 'Free parking.', url: 'https://unknown.example/' },
      ],
      RESULTS,
    );
    expect(kept).toEqual([
      {
        text: 'enjoy one Theme Park ticket per night of your stay to SeaWorld, Ferrari World',
        url: PAGE,
      },
    ]);
  });

  it('drops too short and too long quotes, the same twice, and keeps a few at most', () => {
    const long = 'x'.repeat(WEB_QUOTE_MAX + 1);
    const results = [
      {
        url: PAGE,
        title: null,
        snippet: `${long} Free parking for guests. Pool open daily. Spa. Gym open daily. Kids club daily.`,
      },
    ];
    expect(
      checkQuotes(
        [
          { text: long, url: PAGE },
          { text: 'Spa.', url: PAGE },
          { text: 'Free parking for guests.', url: PAGE },
          { text: 'free parking for guests.', url: PAGE },
          { text: 'Pool open daily.', url: PAGE },
          { text: 'Gym open daily.', url: PAGE },
          { text: 'Kids club daily.', url: PAGE },
        ],
        results,
      ).map((one) => one.text),
    ).toEqual(
      ['Free parking for guests.', 'Pool open daily.', 'Gym open daily.'].slice(0, WEB_QUOTES_MAX),
    );
  });

  it('drops a quote of a result whose title and address name not the hotel', () => {
    const results = [
      {
        url: 'https://top.example/yas',
        title: 'Best Yas hotels',
        snippet: 'Guests enjoy complimentary access to the theme parks.',
      },
    ];
    expect(
      checkQuotes(
        [
          {
            text: 'Guests enjoy complimentary access to the theme parks.',
            url: 'https://top.example/yas',
          },
        ],
        results,
        ['hilton'],
      ),
    ).toEqual([]);
  });
});
