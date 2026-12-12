import type { Channel } from '../db/schema.js';

/**
 * A file the AI's reply comes with (stage 10, part 99: the photo of a poster of an excursion tour,
 * the PDF of its program): at a public address the channel fetches itself, as the photos of the
 * hotels (`linked`: no file of ours in the message); `caption` — the text under it.
 */
export interface ReplyFile {
  kind: 'image' | 'document';
  url: string;
  mimeType: string;
  /** The name the customer sees of a document: «Великолепный век - программа.pdf». */
  fileName: string;
  caption: string | null;
}

/**
 * The files a channel takes: Instagram no document — Zernio sends a text or a photo in this
 * project, a file of another kind never went through it.
 */
export function filesForChannel(files: readonly ReplyFile[], channel: Channel): ReplyFile[] {
  return files.filter((file) => file.kind !== 'document' || channel !== 'instagram');
}

/** A file as the test chat shows it in place of its message (stage 10, part 99). */
export const fileMark = (file: ReplyFile): string =>
  file.kind === 'image'
    ? `🖼️ Фото «${file.fileName}»: ${file.url}`
    : `📄 PDF «${file.fileName}»: ${file.url}`;
