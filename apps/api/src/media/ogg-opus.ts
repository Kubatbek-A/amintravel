/*
 * Ogg Opus — the voice notes of WhatsApp (`audio/ogg; codecs=opus`) — read without decoding (stage 5,
 * part 4): how long a note is before it goes to the recognition of speech (the limit
 * `media.maxVoiceSeconds`, the cost reserved against the daily limit), and the same packets
 * repacked into WebM when OpenAI does not take Ogg (STT_OGG_UPLOAD, the probe of part 4). Nothing is
 * decoded or encoded: the packets of Opus are copied as they are (RFC 7845 for Ogg, the Matroska
 * specification for WebM).
 */

/** Opus counts its time in samples at 48 kHz, whatever rate the note was recorded at (RFC 7845). */
export const OPUS_RATE = 48_000;
/** The fixed part of the header of an Ogg page, before its table of segments. */
const PAGE_HEADER = 27;
/** A granule position of -1: no packet ends on this page. */
const NO_GRANULE = -1n;
/** The shortest `OpusHead`: magic, version, channels, pre-skip, rate, gain, mapping family. */
const OPUS_HEAD_MIN = 19;
/** A cluster of WebM holds this much: block times are 16-bit offsets from their cluster's. */
const CLUSTER_MS = 5_000;
/** What the decoder of Opus needs before a seek (the Matroska codec mapping: 80 ms). */
const SEEK_PRE_ROLL_NS = 80_000_000;
/**
 * More packets than this is no voice note: ten minutes (`media.maxVoiceSeconds` at most) of the
 * shortest frames of Opus (2.5 ms). A file of empty packets would otherwise hold millions of them.
 */
export const OGG_MAX_PACKETS = 250_000;

/** One stream of Opus in Ogg, as read. */
export interface OggOpus {
  /** The identification header (`OpusHead`) as it is: the codec's private data in WebM. */
  head: Uint8Array;
  channels: number;
  /** Samples at the start the decoder drops (`pre-skip`). */
  preSkip: number;
  /** The packets of audio, in order (the two headers left out). */
  packets: Uint8Array[];
  /**
   * The duration, in seconds: the granule of the last page or the samples of the packets, whichever
   * is more, less the pre-skip.
   */
  seconds: number;
}

const startsWith = (bytes: Uint8Array, text: string): boolean =>
  bytes.length >= text.length &&
  [...text].every((char, index) => bytes[index] === char.charCodeAt(0));

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/**
 * Reads a file of one stream of Ogg Opus; undefined when it is not one — another container, another
 * codec, more than one stream, a file cut short. The checksums of the pages are not checked: the
 * file came whole from the channel, and a damaged packet only makes the recognition worse.
 */
export function readOggOpus(bytes: Uint8Array): OggOpus | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const packets: Uint8Array[] = [];
  let pieces: Uint8Array[] = [];
  let serial: number | undefined;
  let granule = NO_GRANULE;
  let offset = 0;
  while (offset < bytes.length) {
    if (offset + PAGE_HEADER > bytes.length) return undefined;
    if (!startsWith(bytes.subarray(offset, offset + 4), 'OggS') || bytes[offset + 4] !== 0) {
      return undefined;
    }
    const pageSerial = view.getUint32(offset + 14, true);
    if (serial !== undefined && pageSerial !== serial) return undefined;
    serial = pageSerial;
    const segments = bytes[offset + 26]!;
    let data = offset + PAGE_HEADER + segments;
    if (data > bytes.length) return undefined;
    for (let index = 0; index < segments; index += 1) {
      const lacing = bytes[offset + PAGE_HEADER + index]!;
      if (data + lacing > bytes.length) return undefined;
      pieces.push(bytes.subarray(data, data + lacing));
      data += lacing;
      // A lacing value under 255 ends the packet; 255 means it goes on (on this page or the next).
      if (lacing < 255) {
        packets.push(concat(pieces));
        pieces = [];
        // The two headers come before the packets of audio.
        if (packets.length > OGG_MAX_PACKETS + 2) return undefined;
      }
    }
    const pageGranule = view.getBigInt64(offset + 6, true);
    if (pageGranule !== NO_GRANULE) granule = pageGranule;
    offset = data;
  }
  if (pieces.length > 0) return undefined;
  const [head, tags, ...audio] = packets;
  if (
    head === undefined ||
    tags === undefined ||
    head.length < OPUS_HEAD_MIN ||
    !startsWith(head, 'OpusHead') ||
    !startsWith(tags, 'OpusTags') ||
    granule < 0n
  ) {
    return undefined;
  }
  const preSkip = head[10]! | (head[11]! << 8);
  // The granule of the last page is what the file says; the packets are what the recognition hears
  // and bills: the longer of the two, so that a file never passes for shorter than it is.
  const samples = audio.reduce((total, packet) => total + opusPacketSamples(packet), 0);
  return {
    head,
    channels: head[9]!,
    preSkip,
    packets: audio,
    seconds: Math.max(0, Math.max(Number(granule), samples) - preSkip) / OPUS_RATE,
  };
}

/** Samples of one frame, by the configuration of a packet (RFC 6716, 3.1, table 2). */
function frameSamples(config: number): number {
  if (config < 12) return [480, 960, 1_920, 2_880][config & 3]!;
  if (config < 16) return [480, 960][config & 1]!;
  return [120, 240, 480, 960][config & 3]!;
}

/**
 * Samples at 48 kHz in one packet of Opus, by its first byte — the configuration and the number of
 * frames (codes 0–2), or the second byte for code 3 (RFC 6716, 3.1). An empty packet has none.
 */
export function opusPacketSamples(packet: Uint8Array): number {
  const toc = packet[0];
  if (toc === undefined) return 0;
  const code = toc & 3;
  const frames = code === 0 ? 1 : code < 3 ? 2 : (packet[1] ?? 0) & 0x3f;
  return frameSamples(toc >> 3) * frames;
}

/** The ids of the elements of WebM written here (Matroska), as written: marker bits included. */
const ID = {
  ebml: 0x1a45dfa3,
  ebmlVersion: 0x4286,
  ebmlReadVersion: 0x42f7,
  ebmlMaxIdLength: 0x42f2,
  ebmlMaxSizeLength: 0x42f3,
  docType: 0x4282,
  docTypeVersion: 0x4287,
  docTypeReadVersion: 0x4285,
  segment: 0x18538067,
  info: 0x1549a966,
  timestampScale: 0x2ad7b1,
  muxingApp: 0x4d80,
  writingApp: 0x5741,
  duration: 0x4489,
  tracks: 0x1654ae6b,
  trackEntry: 0xae,
  trackNumber: 0xd7,
  trackUid: 0x73c5,
  trackType: 0x83,
  codecId: 0x86,
  codecPrivate: 0x63a2,
  codecDelay: 0x56aa,
  seekPreRoll: 0x56bb,
  audio: 0xe1,
  samplingFrequency: 0xb5,
  channels: 0x9f,
  cluster: 0x1f43b675,
  timestamp: 0xe7,
  simpleBlock: 0xa3,
} as const;

/** A whole number as the fewest big-endian bytes, one at least. */
function uintBytes(value: number): Uint8Array {
  const bytes: number[] = [];
  let rest = value;
  do {
    bytes.unshift(rest % 256);
    rest = Math.floor(rest / 256);
  } while (rest > 0);
  return Uint8Array.from(bytes);
}

/** The size of an element as a variable-length integer of EBML: the shortest that holds it. */
function sizeBytes(size: number): Uint8Array {
  for (let length = 1; length <= 8; length += 1) {
    // All ones is reserved for "unknown size".
    if (size >= 2 ** (7 * length) - 1) continue;
    const out = new Uint8Array(length);
    let rest = size;
    for (let index = length - 1; index >= 0; index -= 1) {
      out[index] = rest % 256;
      rest = Math.floor(rest / 256);
    }
    out[0]! |= 0x80 >> (length - 1);
    return out;
  }
  throw new Error('an element of WebM is too large');
}

function element(id: number, ...body: Uint8Array[]): Uint8Array {
  const content = concat(body);
  return concat([uintBytes(id), sizeBytes(content.length), content]);
}
const uint = (id: number, value: number): Uint8Array => element(id, uintBytes(value));
const text = (id: number, value: string): Uint8Array =>
  element(id, new TextEncoder().encode(value));
function float(id: number, value: number): Uint8Array {
  const body = new Uint8Array(8);
  new DataView(body.buffer).setFloat64(0, value);
  return element(id, body);
}

/**
 * The same stream in WebM: one track of Opus (`A_OPUS`, its `OpusHead` as the codec's private data,
 * the pre-skip as `CodecDelay`), times in milliseconds, a cluster every 5 s, one `SimpleBlock` per
 * packet, the packets as they were.
 */
export function oggOpusToWebm(ogg: OggOpus): Uint8Array {
  const clusters: Uint8Array[] = [];
  let blocks: Uint8Array[] = [];
  let clusterAt = 0;
  let samples = 0;
  const close = () => {
    if (blocks.length > 0)
      clusters.push(element(ID.cluster, uint(ID.timestamp, clusterAt), ...blocks));
    blocks = [];
  };
  for (const packet of ogg.packets) {
    const at = Math.round((samples * 1_000) / OPUS_RATE);
    if (blocks.length > 0 && at - clusterAt >= CLUSTER_MS) close();
    if (blocks.length === 0) clusterAt = at;
    const relative = at - clusterAt;
    // Track 1 (a variable-length integer), the time from the cluster's (16 bits), a keyframe.
    const header = Uint8Array.of(0x81, (relative >> 8) & 0xff, relative & 0xff, 0x80);
    blocks.push(element(ID.simpleBlock, header, packet));
    samples += opusPacketSamples(packet);
  }
  close();
  const header = element(
    ID.ebml,
    uint(ID.ebmlVersion, 1),
    uint(ID.ebmlReadVersion, 1),
    uint(ID.ebmlMaxIdLength, 4),
    uint(ID.ebmlMaxSizeLength, 8),
    text(ID.docType, 'webm'),
    uint(ID.docTypeVersion, 4),
    uint(ID.docTypeReadVersion, 2),
  );
  const info = element(
    ID.info,
    uint(ID.timestampScale, 1_000_000),
    text(ID.muxingApp, 'amin'),
    text(ID.writingApp, 'amin'),
    float(ID.duration, (samples * 1_000) / OPUS_RATE),
  );
  const tracks = element(
    ID.tracks,
    element(
      ID.trackEntry,
      uint(ID.trackNumber, 1),
      uint(ID.trackUid, 1),
      uint(ID.trackType, 2),
      text(ID.codecId, 'A_OPUS'),
      element(ID.codecPrivate, ogg.head),
      uint(ID.codecDelay, Math.round((ogg.preSkip * 1_000_000_000) / OPUS_RATE)),
      uint(ID.seekPreRoll, SEEK_PRE_ROLL_NS),
      element(ID.audio, float(ID.samplingFrequency, OPUS_RATE), uint(ID.channels, ogg.channels)),
    ),
  );
  return concat([header, element(ID.segment, info, tracks, ...clusters)]);
}
