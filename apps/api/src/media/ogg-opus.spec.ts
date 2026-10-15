import { describe, expect, it } from 'vitest';
import { OGG_MAX_PACKETS, oggOpusToWebm, opusPacketSamples, readOggOpus } from './ogg-opus.js';
import { oggOpusSample } from './ogg-opus-sample.js';

/** One element of EBML as the test reads it: its id (marker bits kept) and its body. */
interface Element {
  id: number;
  body: Uint8Array;
}

/** A variable-length integer of EBML at `offset`: its length and its value (marker dropped or kept). */
function vint(bytes: Uint8Array, offset: number, keepMarker: boolean): [number, number] {
  const first = bytes[offset]!;
  let length = 1;
  while (length <= 8 && (first & (0x80 >> (length - 1))) === 0) length += 1;
  let value = keepMarker ? first : first & (0xff >> length);
  for (let index = 1; index < length; index += 1) value = value * 256 + bytes[offset + index]!;
  return [length, value];
}

/** The elements of one level of EBML, in order. */
function elements(bytes: Uint8Array): Element[] {
  const found: Element[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const [idLength, id] = vint(bytes, offset, true);
    const [sizeLength, size] = vint(bytes, offset + idLength, false);
    const start = offset + idLength + sizeLength;
    found.push({ id, body: bytes.subarray(start, start + size) });
    offset = start + size;
  }
  return found;
}

const child = (parent: Uint8Array, id: number): Uint8Array => {
  const found = elements(parent).find((element) => element.id === id);
  if (found === undefined) throw new Error(`no element 0x${id.toString(16)}`);
  return found.body;
};
const uintOf = (body: Uint8Array): number => body.reduce((value, byte) => value * 256 + byte, 0);
const textOf = (body: Uint8Array): string => new TextDecoder().decode(body);
const floatOf = (body: Uint8Array): number =>
  new DataView(body.buffer, body.byteOffset, body.byteLength).getFloat64(0);

/** The offset of the last page of a file of Ogg. */
function lastPage(bytes: Uint8Array): number {
  let offset = 0;
  let last = 0;
  while (offset < bytes.length) {
    last = offset;
    const segments = bytes[offset + 26]!;
    offset += 27 + segments;
    for (let index = 0; index < segments; index += 1) offset += bytes[last + 27 + index]!;
  }
  return last;
}

describe('Ogg Opus, read without decoding', () => {
  it('tells how long a voice note is by the granule of its last page, less the pre-skip', () => {
    const sample = oggOpusSample({ seconds: 3, preSkip: 312, channels: 1 });

    const ogg = readOggOpus(sample.bytes);

    expect(ogg).toBeDefined();
    expect(ogg!.seconds).toBeCloseTo(3, 6);
    expect(ogg!.channels).toBe(1);
    expect(ogg!.preSkip).toBe(312);
    expect(ogg!.packets).toHaveLength(150);
    expect(ogg!.packets).toEqual(sample.packets);
    expect(new TextDecoder().decode(ogg!.head.subarray(0, 8))).toBe('OpusHead');
  });

  it('puts together a packet the pages cut in two', () => {
    const sample = oggOpusSample({ seconds: 1, packetBytes: 600, segmentsPerPage: 2 });

    const ogg = readOggOpus(sample.bytes);

    expect(ogg!.packets).toEqual(sample.packets);
    expect(ogg!.packets[0]).toHaveLength(600);
    expect(ogg!.seconds).toBeCloseTo(1, 6);
  });

  it('reads nothing that is not one stream of Ogg Opus, whole', () => {
    const sample = oggOpusSample({ seconds: 2 });
    const mp3 = Uint8Array.from([
      0x49,
      0x44,
      0x33,
      4,
      0,
      0,
      0,
      0,
      0,
      0,
      ...new Array<number>(40).fill(0),
    ]);
    const vorbis = oggOpusSample({ seconds: 1, head: 'vorbis' });

    expect(readOggOpus(mp3)).toBeUndefined();
    expect(readOggOpus(new Uint8Array())).toBeUndefined();
    expect(readOggOpus(sample.bytes.subarray(0, sample.bytes.length - 10))).toBeUndefined();
    expect(readOggOpus(vorbis.bytes)).toBeUndefined();
  });

  it('reads a note no shorter than its packets, whatever the granule of its last page says', () => {
    const sample = oggOpusSample({ seconds: 60 });
    const bytes = Uint8Array.from(sample.bytes);
    // The last page claims five seconds; its packets hold sixty.
    new DataView(bytes.buffer).setBigInt64(lastPage(bytes) + 6, BigInt(312 + 5 * 48_000), true);

    expect(readOggOpus(bytes)!.seconds).toBeGreaterThan(59.9);
  });

  it('reads nothing of a file of more packets than a voice note has', () => {
    const empty = oggOpusSample({ seconds: (OGG_MAX_PACKETS + 50) / 50, packetBytes: 0 });

    expect(readOggOpus(empty.bytes)).toBeUndefined();
  });

  it('counts the samples of a packet by its first byte, as RFC 6716 says', () => {
    // CELT 20 ms, one frame; SILK 60 ms, one frame; SILK 10 ms, two frames; CELT 2.5 ms, five.
    expect(opusPacketSamples(Uint8Array.of(0xf8, 1, 2))).toBe(960);
    expect(opusPacketSamples(Uint8Array.of(0x18))).toBe(2_880);
    expect(opusPacketSamples(Uint8Array.of(0x01))).toBe(960);
    expect(opusPacketSamples(Uint8Array.of(0x83, 0x05))).toBe(600);
    expect(opusPacketSamples(new Uint8Array())).toBe(0);
  });

  it('repacks the same packets into WebM, without re-encoding them', () => {
    const sample = oggOpusSample({ seconds: 12, preSkip: 312, channels: 1 });
    const ogg = readOggOpus(sample.bytes)!;

    const webm = oggOpusToWebm(ogg);

    const top = elements(webm);
    expect(top.map((element) => element.id)).toEqual([0x1a45dfa3, 0x18538067]);
    expect(textOf(child(top[0]!.body, 0x4282))).toBe('webm');
    const segment = top[1]!.body;
    const info = child(segment, 0x1549a966);
    expect(uintOf(child(info, 0x2ad7b1))).toBe(1_000_000);
    // The end of the last packet: the pre-skip is CodecDelay's, the decoder drops it.
    expect(floatOf(child(info, 0x4489))).toBe(12_000);
    const track = child(child(segment, 0x1654ae6b), 0xae);
    expect(textOf(child(track, 0x86))).toBe('A_OPUS');
    expect(child(track, 0x63a2)).toEqual(ogg.head);
    expect(uintOf(child(track, 0x83))).toBe(2);
    expect(uintOf(child(track, 0x56aa))).toBe(6_500_000);
    const audio = child(track, 0xe1);
    expect(floatOf(child(audio, 0xb5))).toBe(48_000);
    expect(uintOf(child(audio, 0x9f))).toBe(1);

    const clusters = elements(segment).filter((element) => element.id === 0x1f43b675);
    expect(clusters.map((cluster) => uintOf(child(cluster.body, 0xe7)))).toEqual([
      0, 5_000, 10_000,
    ]);
    const blocks = clusters.flatMap((cluster) =>
      elements(cluster.body)
        .filter((element) => element.id === 0xa3)
        .map((block) => ({
          cluster: uintOf(child(cluster.body, 0xe7)),
          relative: (block.body[1]! << 8) | block.body[2]!,
          payload: block.body.subarray(4),
          track: block.body[0],
          flags: block.body[3],
        })),
    );
    expect(blocks.map((block) => block.payload)).toEqual(ogg.packets);
    expect(blocks.every((block) => block.track === 0x81 && block.flags === 0x80)).toBe(true);
    expect(blocks.map((block) => block.cluster + block.relative).slice(0, 3)).toEqual([0, 20, 40]);
    expect(blocks.at(-1)!.cluster + blocks.at(-1)!.relative).toBe(11_980);
  });
});
