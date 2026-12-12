import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  EXCURSION_PHOTO_MAX_BYTES,
  EXCURSION_PHOTO_TYPES,
  EXCURSION_POSTER_PHOTOS_MAX,
  EXCURSION_POSTERS_MAX,
  EXCURSION_PROGRAM_MAX_BYTES,
  EXCURSION_PROGRAM_TYPE,
  type ExcursionPosterInput,
  type ExcursionTour,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, gte, lte, ne } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  type ExcursionFileRow,
  excursionFiles,
  excursionPosters,
  excursionTours,
  type Manager,
} from '../db/schema.js';
import { queueFileRemovals, removeQueuedFiles } from '../files/file-removals.js';
import { FILE_STORAGE, type FileStorage, FileTooLargeError } from '../files/file-storage.js';
import { cleanContent, cleanLine } from '../knowledge/knowledge-text.js';
import {
  type ExcursionFileType,
  excursionFileName,
  excursionFileTypeOf,
  extensionOf,
} from './excursion-files.js';
import { fileKeysOf } from './excursion-tour-files.js';
import { ExcursionToursStore } from './excursion-tours-store.js';

/** The tour has no such poster: nothing is written. */
export class ExcursionPosterMissingError extends Error {
  override readonly name = 'ExcursionPosterMissingError';
}

/** The period overlaps the period of another poster of the tour (`title`): nothing is written. */
export class ExcursionPosterOverlapError extends Error {
  override readonly name = 'ExcursionPosterOverlapError';

  constructor(readonly title: string) {
    super(`the period overlaps the poster «${title}»`);
  }
}

/** The tour would keep more than EXCURSION_POSTERS_MAX posters. */
export class ExcursionPostersLimitError extends Error {
  override readonly name = 'ExcursionPostersLimitError';
}

/** The poster would keep more than EXCURSION_POSTER_PHOTOS_MAX photos. */
export class ExcursionPhotosLimitError extends Error {
  override readonly name = 'ExcursionPhotosLimitError';
}

/** Not a photo (JPEG, PNG, WebP), not a PDF — by its first bytes. */
export class ExcursionFileTypeError extends Error {
  override readonly name = 'ExcursionFileTypeError';
}

/** Larger than its kind takes. */
export class ExcursionFileTooLargeError extends Error {
  override readonly name = 'ExcursionFileTooLargeError';
}

/** The tour has no such file. */
export class ExcursionFileMissingError extends Error {
  override readonly name = 'ExcursionFileMissingError';
}

/** The server keeps no files (MEDIA_DIR unset). */
export class ExcursionNoStorageError extends Error {
  override readonly name = 'ExcursionNoStorageError';
}

/** A file uploaded: its bytes and the name the browser gave, if any. */
export interface ExcursionUpload {
  bytes: Buffer;
  name: string | null;
}

/** A poster's columns as written: the title one line, the text and the facts cleaned. */
function posterValues(input: ExcursionPosterInput) {
  return {
    title: cleanLine(input.title),
    text: cleanContent(input.text),
    facts: input.facts === null ? null : cleanContent(input.facts) || null,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
  };
}

/**
 * The posters and the files of the excursion tours (stage 10, part 99): the managers and the
 * administrators keep the posters of a tour — the periods of a tour never overlap —, upload their
 * photos and the PDF of the program. A file is kept in the file storage under
 * `excursions/<tour>/<file>` before its row is written (a row never names a missing file); a row
 * that goes queues its file for removal in the same transaction (file_removals), removed after it.
 * The kind of a file is read from its first bytes. Logged by ids, kinds and sizes, never a text.
 */
@Injectable()
export class ExcursionPostersStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly tours: ExcursionToursStore,
    @InjectPinoLogger(ExcursionPostersStore.name) private readonly logger: PinoLogger,
  ) {}

  /** A new poster of the tour; undefined — no such tour. */
  async addPoster(
    actor: Manager,
    tourId: string,
    input: ExcursionPosterInput,
  ): Promise<ExcursionTour | undefined> {
    const values = posterValues(input);
    const posterId = await this.#locked(tourId, async (tx) => {
      const [kept] = await tx
        .select({ value: count() })
        .from(excursionPosters)
        .where(eq(excursionPosters.tourId, tourId));
      if ((kept?.value ?? 0) >= EXCURSION_POSTERS_MAX) throw new ExcursionPostersLimitError();
      await this.#noOverlap(tx, tourId, null, values);
      const [row] = await tx
        .insert(excursionPosters)
        .values({ tourId, ...values })
        .returning({ id: excursionPosters.id });
      return row!.id;
    });
    if (posterId === undefined) return undefined;
    this.logger.info({ actorId: actor.id, tourId, posterId }, 'excursion poster created');
    return this.tours.get(tourId);
  }

  /** The poster as `input` says, its photos kept. */
  async updatePoster(
    actor: Manager,
    tourId: string,
    posterId: string,
    input: ExcursionPosterInput,
  ): Promise<ExcursionTour | undefined> {
    const values = posterValues(input);
    const done = await this.#locked(tourId, async (tx) => {
      await this.#noOverlap(tx, tourId, posterId, values);
      const changed = await tx
        .update(excursionPosters)
        .set(values)
        .where(and(eq(excursionPosters.id, posterId), eq(excursionPosters.tourId, tourId)))
        .returning({ id: excursionPosters.id });
      if (changed.length === 0) throw new ExcursionPosterMissingError();
      return true;
    });
    if (done === undefined) return undefined;
    this.logger.info({ actorId: actor.id, tourId, posterId }, 'excursion poster edited');
    return this.tours.get(tourId);
  }

  /** Deletes the poster with its photos (their files queued, removed after the commit). */
  async removePoster(
    actor: Manager,
    tourId: string,
    posterId: string,
  ): Promise<ExcursionTour | undefined> {
    const keys = await this.#locked(tourId, async (tx) => {
      const own = await fileKeysOf(tx, { posterId });
      const gone = await tx
        .delete(excursionPosters)
        .where(and(eq(excursionPosters.id, posterId), eq(excursionPosters.tourId, tourId)))
        .returning({ id: excursionPosters.id });
      if (gone.length === 0) throw new ExcursionPosterMissingError();
      await queueFileRemovals(tx, own);
      return own;
    });
    if (keys === undefined) return undefined;
    await this.#removeFiles(keys);
    this.logger.info(
      { actorId: actor.id, tourId, posterId, files: keys.length },
      'excursion poster deleted',
    );
    return this.tours.get(tourId);
  }

  /** A photo of the poster: a JPEG, a PNG or a WebP of EXCURSION_PHOTO_MAX_BYTES at most. */
  async addPhoto(
    actor: Manager,
    tourId: string,
    posterId: string,
    upload: ExcursionUpload,
  ): Promise<ExcursionTour | undefined> {
    const type = this.#typeOf(upload, EXCURSION_PHOTO_TYPES, EXCURSION_PHOTO_MAX_BYTES);
    const id = await this.#keep(tourId, upload, type, async (tx, row) => {
      const [poster] = await tx
        .select({ id: excursionPosters.id })
        .from(excursionPosters)
        .where(and(eq(excursionPosters.id, posterId), eq(excursionPosters.tourId, tourId)));
      if (poster === undefined) throw new ExcursionPosterMissingError();
      const [kept] = await tx
        .select({ value: count() })
        .from(excursionFiles)
        .where(eq(excursionFiles.posterId, posterId));
      if ((kept?.value ?? 0) >= EXCURSION_POSTER_PHOTOS_MAX) throw new ExcursionPhotosLimitError();
      await tx.insert(excursionFiles).values({ ...row, posterId, kind: 'photo' });
      return [];
    });
    if (id === undefined) return undefined;
    this.logger.info(
      { actorId: actor.id, tourId, posterId, fileId: id, type, size: upload.bytes.length },
      'excursion poster photo uploaded',
    );
    return this.tours.get(tourId);
  }

  /** The PDF of the program of the tour (EXCURSION_PROGRAM_MAX_BYTES at most): replaces the one before. */
  async setProgram(
    actor: Manager,
    tourId: string,
    upload: ExcursionUpload,
  ): Promise<ExcursionTour | undefined> {
    const type = this.#typeOf(upload, [EXCURSION_PROGRAM_TYPE], EXCURSION_PROGRAM_MAX_BYTES);
    const id = await this.#keep(tourId, upload, type, async (tx, row) => {
      const before = await tx
        .delete(excursionFiles)
        .where(and(eq(excursionFiles.tourId, tourId), eq(excursionFiles.kind, 'program')))
        .returning({ storageKey: excursionFiles.storageKey });
      await tx.insert(excursionFiles).values({ ...row, posterId: null, kind: 'program' });
      const keys = before.map((one) => one.storageKey);
      await queueFileRemovals(tx, keys);
      return keys;
    });
    if (id === undefined) return undefined;
    this.logger.info(
      { actorId: actor.id, tourId, fileId: id, size: upload.bytes.length },
      'excursion program uploaded',
    );
    return this.tours.get(tourId);
  }

  /** Deletes a file of the tour (a photo or the program). */
  async removeFile(
    actor: Manager,
    tourId: string,
    fileId: string,
  ): Promise<ExcursionTour | undefined> {
    const keys = await this.#locked(tourId, async (tx) => {
      const gone = await tx
        .delete(excursionFiles)
        .where(and(eq(excursionFiles.id, fileId), eq(excursionFiles.tourId, tourId)))
        .returning({ storageKey: excursionFiles.storageKey });
      if (gone.length === 0) throw new ExcursionFileMissingError();
      const own = gone.map((one) => one.storageKey);
      await queueFileRemovals(tx, own);
      return own;
    });
    if (keys === undefined) return undefined;
    await this.#removeFiles(keys);
    this.logger.info({ actorId: actor.id, tourId, fileId }, 'excursion file deleted');
    return this.tours.get(tourId);
  }

  /** A file to serve: its key and kind; undefined — none, or no storage. */
  async served(
    fileId: string,
  ): Promise<Pick<ExcursionFileRow, 'storageKey' | 'mimeType' | 'fileName'> | undefined> {
    if (this.storage === null) return undefined;
    const [row] = await this.db
      .select({
        storageKey: excursionFiles.storageKey,
        mimeType: excursionFiles.mimeType,
        fileName: excursionFiles.fileName,
      })
      .from(excursionFiles)
      .where(eq(excursionFiles.id, fileId));
    return row;
  }

  /** The bytes of a file of storage key `key` (`served` first). */
  read(key: string) {
    if (this.storage === null) throw new ExcursionNoStorageError();
    return this.storage.read(key);
  }

  /** The kind of an upload by its first bytes, of `allowed`, within `maxBytes`. */
  #typeOf(
    upload: ExcursionUpload,
    allowed: readonly ExcursionFileType[],
    maxBytes: number,
  ): ExcursionFileType {
    if (this.storage === null) throw new ExcursionNoStorageError();
    const type = excursionFileTypeOf(upload.bytes);
    if (type === null || !allowed.includes(type)) throw new ExcursionFileTypeError();
    if (upload.bytes.length > maxBytes) throw new ExcursionFileTooLargeError();
    return type;
  }

  /**
   * Keeps the file, then writes its row in a transaction under the lock of the tour (`write`: the
   * checks and the insert; it gives the keys it let go); the file is removed again when the row is
   * not written. Undefined — no such tour. The id of the file.
   */
  async #keep(
    tourId: string,
    upload: ExcursionUpload,
    type: ExcursionFileType,
    write: (
      tx: Tx,
      row: Pick<
        typeof excursionFiles.$inferInsert,
        'id' | 'tourId' | 'storageKey' | 'fileName' | 'mimeType' | 'size'
      >,
    ) => Promise<string[]>,
  ): Promise<string | undefined> {
    const storage = this.storage;
    if (storage === null) throw new ExcursionNoStorageError();
    const id = randomUUID();
    const storageKey = `excursions/${tourId}/${id}`;
    const fallback = `${type === EXCURSION_PROGRAM_TYPE ? 'program' : 'photo'}.${extensionOf(type)}`;
    try {
      await storage.put(storageKey, Readable.from([upload.bytes]), {
        maxBytes: EXCURSION_PROGRAM_MAX_BYTES,
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      if (error instanceof FileTooLargeError) throw new ExcursionFileTooLargeError();
      throw error;
    }
    let released: string[] | undefined;
    try {
      released = await this.#locked(tourId, (tx) =>
        write(tx, {
          id,
          tourId,
          storageKey,
          fileName: excursionFileName(upload.name, fallback),
          mimeType: type,
          size: upload.bytes.length,
        }),
      );
    } catch (error) {
      await storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
    if (released === undefined) {
      await storage.remove(storageKey).catch(() => undefined);
      return undefined;
    }
    await this.#removeFiles(released);
    return id;
  }

  /** `work` in a transaction under the lock of the tour's row; undefined — no such tour. */
  async #locked<T>(tourId: string, work: (tx: Tx) => Promise<T>): Promise<T | undefined> {
    return withTransaction(this.pool, async (tx) => {
      const [tour] = await tx
        .select({ id: excursionTours.id })
        .from(excursionTours)
        .where(eq(excursionTours.id, tourId))
        .for('update');
      if (tour === undefined) return undefined;
      return work(tx);
    });
  }

  /** The period of no other poster of the tour overlaps this one (both days count). */
  async #noOverlap(
    tx: Tx,
    tourId: string,
    posterId: string | null,
    period: { startsOn: string; endsOn: string },
  ): Promise<void> {
    const [other] = await tx
      .select({ title: excursionPosters.title })
      .from(excursionPosters)
      .where(
        and(
          eq(excursionPosters.tourId, tourId),
          posterId === null ? undefined : ne(excursionPosters.id, posterId),
          lte(excursionPosters.startsOn, period.endsOn),
          gte(excursionPosters.endsOn, period.startsOn),
        ),
      )
      .limit(1);
    if (other !== undefined) throw new ExcursionPosterOverlapError(other.title);
  }

  /** Removes the files queued after their rows went; a failure is left to the nightly cleanup. */
  async #removeFiles(keys: readonly string[]): Promise<void> {
    if (keys.length === 0) return;
    await removeQueuedFiles(this.db, this.storage, { keys }).catch(() => undefined);
  }
}
