/*
 * A made-up voice note of the tests (stage 5, part 4): real pages of Ogg — with their checksums —
 * holding packets of Opus of 20 ms each (CELT, one frame) whose bytes after the first are filler.
 * Kept in `src`, as ScriptedModelClient is, for the unit and the integration tests alike; nothing of
 * the application uses it.
 */

export interface OggOpusSampleOptions {
  /** How long the note is: 50 packets a second. */
  seconds: number;
  channels?: number;
  preSkip?: number;
  /** The bytes of each packet of audio, its first one included. */
  packetBytes?: number;
  /** Segments of a page, at most: a small number cuts packets between pages. */
  segmentsPerPage?: number;
  /** `vorbis`: the first header is not Opus's (a note no reader takes). */
  head?: 'opus' | 'vorbis';
}

export interface OggOpusSample {
  bytes: Uint8Array;
  /** The packets of audio, as a reader must give them back. */
  packets: Uint8Array[];
}

/** The checksum of Ogg: CRC-32, polynomial 0x04c11db7, not reflected, starting from 0. */
const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index << 24;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1;
  }
  return value >>> 0;
});

function crc(bytes: Uint8Array): number {
  let value = 0;
  for (const byte of bytes)
    value = ((value << 8) ^ CRC_TABLE[((value >>> 24) ^ byte) & 0xff]!) >>> 0;
  return value;
}

function opusHead(channels: number, preSkip: number): Uint8Array {
  const head = new Uint8Array(19);
  head.set(new TextEncoder().encode('OpusHead'));
  const view = new DataView(head.buffer);
  head[8] = 1;
  head[9] = channels;
  view.setUint16(10, preSkip, true);
  view.setUint32(12, 16_000, true);
  return head;
}

/** A note of `seconds` of 20 ms packets, laid out into pages as Ogg does it. */
export function oggOpusSample(options: OggOpusSampleOptions): OggOpusSample {
  const channels = options.channels ?? 1;
  const preSkip = options.preSkip ?? 312;
  const packetBytes = options.packetBytes ?? 40;
  const perPage = options.segmentsPerPage ?? 255;
  const packets = Array.from({ length: Math.round(options.seconds * 50) }, (_, index) => {
    const packet = new Uint8Array(packetBytes).fill(index % 251);
    // TOC: configuration 31 (CELT, 20 ms), one frame.
    packet[0] = 0xf8;
    return packet;
  });
  const head =
    options.head === 'vorbis'
      ? Uint8Array.from([
          1,
          ...new TextEncoder().encode('vorbis'),
          ...new Array<number>(23).fill(0),
        ])
      : opusHead(channels, preSkip);
  const tags = Uint8Array.from([
    ...new TextEncoder().encode('OpusTags'),
    4,
    0,
    0,
    0,
    0x61,
    0x6d,
    0x69,
    0x6e,
    0,
    0,
    0,
    0,
  ]);

  const pages: Uint8Array[] = [];
  let sequence = 0;
  const page = (
    segments: { lacing: number; bytes: Uint8Array }[],
    granule: bigint,
    flags: number,
  ) => {
    const size = 27 + segments.length + segments.reduce((total, seg) => total + seg.lacing, 0);
    const out = new Uint8Array(size);
    const view = new DataView(out.buffer);
    out.set(new TextEncoder().encode('OggS'));
    out[5] = flags;
    view.setBigInt64(6, granule, true);
    view.setUint32(14, 0x616d696e, true);
    view.setUint32(18, sequence, true);
    out[26] = segments.length;
    let at = 27 + segments.length;
    segments.forEach((seg, index) => {
      out[27 + index] = seg.lacing;
      out.set(seg.bytes, at);
      at += seg.lacing;
    });
    view.setUint32(22, crc(out), true);
    sequence += 1;
    pages.push(out);
  };
  /** The segments of one packet: 255 bytes each, then the rest (0 when it ends on 255). */
  const segmentsOf = (packet: Uint8Array) => {
    const out: { lacing: number; bytes: Uint8Array; ends: boolean }[] = [];
    let offset = 0;
    while (packet.length - offset >= 255) {
      out.push({ lacing: 255, bytes: packet.subarray(offset, offset + 255), ends: false });
      offset += 255;
    }
    out.push({ lacing: packet.length - offset, bytes: packet.subarray(offset), ends: true });
    return out;
  };

  page(segmentsOf(head), 0n, 0x02);
  page(segmentsOf(tags), 0n, 0x00);
  const queue = packets.flatMap((packet) => segmentsOf(packet));
  let samples = 0;
  let continued = false;
  while (queue.length > 0) {
    const taken = queue.splice(0, perPage);
    const ended = taken.filter((seg) => seg.ends).length;
    const flags = (continued ? 0x01 : 0) | (queue.length === 0 ? 0x04 : 0);
    samples += ended * 960;
    page(taken, ended === 0 ? -1n : BigInt(preSkip + samples), flags);
    continued = !taken.at(-1)!.ends;
  }
  const bytes = new Uint8Array(pages.reduce((total, one) => total + one.length, 0));
  let offset = 0;
  for (const one of pages) {
    bytes.set(one, offset);
    offset += one.length;
  }
  return { bytes, packets };
}
