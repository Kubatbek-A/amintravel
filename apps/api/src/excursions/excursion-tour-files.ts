import {
  type ExcursionFile,
  excursionFilePath,
  type ExcursionPoster,
  type ExcursionTour,
} from '@amin/contracts';
import { asc, eq } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { type ExcursionFileRow, excursionFiles, excursionPosters } from '../db/schema.js';

/*
 * The posters and the files of an excursion tour as the section reads them (stage 10, part 99):
 * the stores of the tours and of the posters both read them (a module of its own: neither imports
 * the other).
 */

/** A file of a tour as the section shows it. */
export const fileOf = (row: ExcursionFileRow): ExcursionFile => ({
  id: row.id,
  kind: row.kind,
  fileName: row.fileName,
  mimeType: row.mimeType,
  size: row.size,
  url: excursionFilePath(row.id),
});

/** The posters of a tour by their periods, each with its photos; the PDF of the program. */
export async function postersOf(
  executor: Db | Tx,
  tourId: string,
): Promise<Pick<ExcursionTour, 'posters' | 'programFile'>> {
  const [posters, files] = await Promise.all([
    executor
      .select()
      .from(excursionPosters)
      .where(eq(excursionPosters.tourId, tourId))
      .orderBy(asc(excursionPosters.startsOn), asc(excursionPosters.id)),
    executor
      .select()
      .from(excursionFiles)
      .where(eq(excursionFiles.tourId, tourId))
      .orderBy(asc(excursionFiles.createdAt), asc(excursionFiles.id)),
  ]);
  const program = files.find((file) => file.kind === 'program');
  return {
    posters: posters.map((row): ExcursionPoster => ({
      id: row.id,
      title: row.title,
      text: row.text,
      facts: row.facts,
      startsOn: row.startsOn,
      endsOn: row.endsOn,
      photos: files.filter((file) => file.posterId === row.id).map(fileOf),
    })),
    programFile: program === undefined ? null : fileOf(program),
  };
}

/** The keys of the files of a tour (or of its poster): read before their rows go. */
export async function fileKeysOf(
  tx: Tx,
  where: { tourId: string } | { posterId: string },
): Promise<string[]> {
  const rows = await tx
    .select({ storageKey: excursionFiles.storageKey })
    .from(excursionFiles)
    .where(
      'tourId' in where
        ? eq(excursionFiles.tourId, where.tourId)
        : eq(excursionFiles.posterId, where.posterId),
    );
  return rows.map((row) => row.storageKey);
}
