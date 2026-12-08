import { describe, expect, it } from 'vitest';
import type { ModelResponse } from '../ai/model-client.js';
import { BOOKING_PHOTO_KINDS } from '../hotels/booking-photo-kinds.js';
import { DESCRIBE_MODEL } from '../media/photo-description.js';
import { LABEL_CAPTION_MAX, labelCostUsd, labelRequest, readLabel } from './hotel-photo-labeler.js';

const answer = (text: string, status: ModelResponse['status'] = 'completed'): ModelResponse => ({
  id: 'resp_1',
  status,
  error: null,
  incomplete_details: null,
  usage: undefined,
  output: [
    {
      type: 'message',
      id: 'msg_1',
      role: 'assistant',
      status: 'completed',
      content: [{ type: 'output_text', text, annotations: [] }],
    },
  ],
});

/** A model's look at a photo of a hotel kept from Booking.com (stage 10, part 69; task 12, item 14). */
describe('the label of a photo of a hotel', () => {
  it('asks the model of the descriptions once, with the picture in the body, for one kind of the list or other, in a strict form', () => {
    const request = labelRequest(new Uint8Array([0xff, 0xd8, 0xff, 1]));
    expect(request).toMatchObject({
      model: DESCRIBE_MODEL,
      store: false,
      reasoning: { effort: 'none' },
    });
    expect(request.tools).toBeUndefined();
    const content = JSON.stringify(request.input);
    expect(content).toContain('data:image/jpeg;base64,/9j/AQ==');
    const format = (request.text as { format: { strict: boolean; schema: unknown } }).format;
    expect(format.strict).toBe(true);
    expect(JSON.stringify(format.schema)).toContain(
      JSON.stringify([...BOOKING_PHOTO_KINDS, 'other']),
    );
    expect(request.instructions).toContain('по-русски');
  });

  it('reads the kind and a caption in Russian cut to its length; anything else is no label', () => {
    expect(readLabel(answer('{"kind":"pool","caption":"  Открытый   бассейн у моря "}'))).toEqual({
      kind: 'pool',
      caption: 'Открытый бассейн у моря',
    });
    expect(readLabel(answer('{"kind":"other","caption":"Лобби"}'))).toEqual({
      kind: 'other',
      caption: 'Лобби',
    });
    const long = readLabel(answer(`{"kind":"beach","caption":"${'п'.repeat(200)}"}`));
    expect(long !== undefined && [...long.caption]).toHaveLength(LABEL_CAPTION_MAX);
    expect(readLabel(answer('{"kind":"lobby","caption":"Лобби"}'))).toBeUndefined();
    expect(readLabel(answer('not json'))).toBeUndefined();
    expect(readLabel(answer('{"kind":"pool","caption":"Бассейн"}', 'incomplete'))).toBeUndefined();
  });

  it('costs a small part of a cent a photo by the prices of the model', () => {
    const cost = labelCostUsd({
      inputTokens: 1_000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 40,
    });
    expect(cost).toBeGreaterThan(0);
    expect(cost).toBeLessThan(0.01);
  });
});
