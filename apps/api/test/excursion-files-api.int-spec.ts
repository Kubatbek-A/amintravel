import { access, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ApiErrorSchema,
  EXCURSION_PHOTO_MAX_BYTES,
  ExcursionToursResponseSchema,
  ExcursionTourSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');

/**
 * The posters and the files of the excursion tours (stage 10, part 99): a poster with its period —
 * one overlapping another refused; its photos uploaded as they are (the kind by the first bytes,
 * not by the header), served without a session at the address the channels fetch; the PDF of the
 * program, a new one replacing the old file; a poster deleted with the files of its photos;
 * «Важно знать» kept; the dates no poster holds. Names unique to the run: the database is shared.
 */
describe('the posters and the files of the excursion tours', () => {
  let app: NestFastifyApplication;
  let manager: SignedInManager;
  let mediaDir: string;
  const country = `Турция-${randomUUID().slice(0, 8)}`;

  beforeAll(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-excursions-'));
    app = await createTestApp({ env: { MEDIA_DIR: mediaDir } });
    manager = await signIn(app, { role: 'manager' });
  });

  afterAll(async () => {
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
  });

  const json = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    body?: object,
    cookie: string | null = manager.cookie,
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === null ? {} : { cookie },
      ...(body === undefined ? {} : { payload: body }),
    });
  const upload = (
    method: 'POST' | 'PUT',
    url: string,
    bytes: Buffer,
    type: string,
    cookie: string | null = manager.cookie,
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: { 'content-type': type, ...(cookie === null ? {} : { cookie }) },
      payload: bytes,
    });
  const files = async () =>
    (await readdir(mediaDir, { recursive: true })).filter((name) =>
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(name),
    );
  const exists = (path: string) =>
    access(path).then(
      () => true,
      () => false,
    );

  const tourWith = async (name: string) => {
    const res = await json('POST', '/excursion-tours', {
      name,
      country,
      route: 'Стамбул - Анталия',
      departureCity: 'Бишкек',
      nights: 7,
      arrivalFee: '300 USD с человека',
      facts: 'Группа обычно 30-35 человек.\r\nОбязательная доплата - гиду наличными по прилёте.',
    });
    expect(res.statusCode).toBe(201);
    const tour = ExcursionTourSchema.parse(res.json());
    const dates = await json('PUT', `/excursion-tours/${tour.id}/dates`, {
      mode: 'replace',
      dates: [
        { departsOn: '2099-12-26', price: 499, currency: 'USD' },
        { departsOn: '2100-01-02', price: 599, currency: 'USD' },
        { departsOn: '2100-04-10', price: 699, currency: 'USD' },
      ],
    });
    expect(dates.statusCode).toBe(200);
    return tour;
  };
  const poster = (title: string, startsOn: string, endsOn: string) => ({
    title,
    text: `*${title}* 🤩  \r\n\r\n\r\nАктуальные даты и цены на *тур*\n☀️ _ДЕКАБРЬ_ ☀️`,
    facts: 'Авиакомпания Turkish Airlines',
    startsOn,
    endsOn,
  });

  it('keeps «Важно знать» and the posters by their periods; one overlapping another is refused', async () => {
    const tour = await tourWith('Великолепный век');
    expect(tour.facts).toBe(
      'Группа обычно 30-35 человек.\nОбязательная доплата - гиду наличными по прилёте.',
    );
    expect(tour.posters).toEqual([]);
    expect(tour.programFile).toBeNull();

    const winter = await json(
      'POST',
      `/excursion-tours/${tour.id}/posters`,
      poster('Январь–март', '2100-01-01', '2100-03-31'),
    );
    expect(winter.statusCode).toBe(201);
    const newYear = await json(
      'POST',
      `/excursion-tours/${tour.id}/posters`,
      poster('Новогодняя дата', '2099-12-20', '2099-12-31'),
    );
    const read = ExcursionTourSchema.parse(newYear.json());
    expect(read.posters.map((one) => [one.title, one.startsOn, one.endsOn])).toEqual([
      ['Новогодняя дата', '2099-12-20', '2099-12-31'],
      ['Январь–март', '2100-01-01', '2100-03-31'],
    ]);
    // The text as the manager pasted it: the spaces at the ends of the lines and the third empty
    // line gone, the marks and the emoji kept.
    expect(read.posters[0]!.text).toBe(
      '*Новогодняя дата* 🤩\n\nАктуальные даты и цены на *тур*\n☀️ _ДЕКАБРЬ_ ☀️',
    );
    expect(read.uncovered).toEqual(['2100-04-10']);

    const overlap = await json(
      'POST',
      `/excursion-tours/${tour.id}/posters`,
      poster('Март–апрель', '2100-03-31', '2100-04-30'),
    );
    expect(overlap.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(overlap.json()).code).toBe('EXCURSION_POSTER_OVERLAP');

    // Its own period moved does not overlap itself.
    const moved = await json(
      'PUT',
      `/excursion-tours/${tour.id}/posters/${read.posters[1]!.id}`,
      poster('Январь–апрель', '2100-01-01', '2100-04-30'),
    );
    expect(moved.statusCode).toBe(200);
    expect(ExcursionTourSchema.parse(moved.json()).uncovered).toEqual([]);

    const unknown = await json(
      'PUT',
      `/excursion-tours/${tour.id}/posters/${randomUUID()}`,
      poster('Нет', '2100-06-01', '2100-06-02'),
    );
    expect(unknown.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(unknown.json()).code).toBe('EXCURSION_POSTER_NOT_FOUND');
  });

  it('takes a photo by its first bytes, serves it without a session; refuses another kind, a big one, a stranger', async () => {
    const tour = await tourWith('Стамбул - Каппадокия');
    const added = await json(
      'POST',
      `/excursion-tours/${tour.id}/posters`,
      poster('Январь–март', '2100-01-01', '2100-03-31'),
    );
    const posterId = ExcursionTourSchema.parse(added.json()).posters[0]!.id;
    const path = `/excursion-tours/${tour.id}/posters/${posterId}/photos`;

    // A PNG said to be a JPEG is kept as the PNG it is.
    const res = await upload(
      'POST',
      `${path}?name=${encodeURIComponent('афиша.png')}`,
      PNG,
      'image/jpeg',
    );
    expect(res.statusCode).toBe(201);
    const photo = ExcursionTourSchema.parse(res.json()).posters[0]!.photos[0]!;
    expect(photo).toMatchObject({
      kind: 'photo',
      fileName: 'афиша.png',
      mimeType: 'image/png',
      size: PNG.length,
    });
    expect(photo.url).toBe(`/api/excursion-files/${photo.id}`);

    const served = await app.inject({ method: 'GET', url: photo.url });
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(served.rawPayload.equals(PNG)).toBe(true);

    const text = await upload('POST', path, Buffer.from('<html>'), 'image/jpeg');
    expect(text.statusCode).toBe(415);
    expect(ApiErrorSchema.parse(text.json()).code).toBe('EXCURSION_FILE_TYPE');
    const pdf = await upload('POST', path, PDF, 'application/pdf');
    expect(pdf.statusCode).toBe(415);
    const big = await upload(
      'POST',
      path,
      Buffer.concat([JPEG, Buffer.alloc(EXCURSION_PHOTO_MAX_BYTES)]),
      'image/jpeg',
    );
    expect(big.statusCode).toBe(413);
    expect(ApiErrorSchema.parse(big.json()).code).toBe('EXCURSION_FILE_TOO_LARGE');
    const stranger = await upload('POST', path, JPEG, 'image/jpeg', null);
    expect(stranger.statusCode).toBe(401);

    // JSON to the route of a file, a file to a route of JSON: neither is read.
    const asJson = await json('POST', path, { photo: 'x' });
    expect(asJson.statusCode).toBe(415);
    const fileToJson = await upload('POST', '/excursion-tours', JPEG, 'image/jpeg');
    expect(fileToJson.statusCode).toBe(415);

    // Three photos a poster at most.
    for (let n = 0; n < 2; n += 1) {
      expect((await upload('POST', path, JPEG, 'image/jpeg')).statusCode).toBe(201);
    }
    const fourth = await upload('POST', path, JPEG, 'image/jpeg');
    expect(fourth.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(fourth.json()).code).toBe('EXCURSION_TOO_MANY_PHOTOS');
  });

  it('keeps one PDF of the program, a new one replacing the file; deletes a poster and a tour with their files', async () => {
    const tour = await tourWith('Бест-комби');
    const first = await upload(
      'PUT',
      `/excursion-tours/${tour.id}/program?name=old.pdf`,
      PDF,
      'application/pdf',
    );
    expect(first.statusCode).toBe(200);
    const old = ExcursionTourSchema.parse(first.json()).programFile!;
    expect(old).toMatchObject({
      kind: 'program',
      fileName: 'old.pdf',
      mimeType: 'application/pdf',
    });
    const second = await upload(
      'PUT',
      `/excursion-tours/${tour.id}/program?name=${encodeURIComponent('Бест-комби.pdf')}`,
      PDF,
      'application/pdf',
    );
    const now = ExcursionTourSchema.parse(second.json()).programFile!;
    expect(now.fileName).toBe('Бест-комби.pdf');
    expect(now.id).not.toBe(old.id);
    expect((await app.inject({ method: 'GET', url: old.url })).statusCode).toBe(404);
    const served = await app.inject({ method: 'GET', url: now.url });
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toBe('application/pdf');
    expect(served.headers['content-disposition']).toContain(
      `filename*=UTF-8''${encodeURIComponent('Бест-комби.pdf')}`,
    );
    const jpegAsPdf = await upload(
      'PUT',
      `/excursion-tours/${tour.id}/program`,
      JPEG,
      'application/pdf',
    );
    expect(jpegAsPdf.statusCode).toBe(415);

    const added = await json(
      'POST',
      `/excursion-tours/${tour.id}/posters`,
      poster('Новогодняя дата', '2099-12-20', '2099-12-31'),
    );
    const posterId = ExcursionTourSchema.parse(added.json()).posters[0]!.id;
    const photoRes = await upload(
      'POST',
      `/excursion-tours/${tour.id}/posters/${posterId}/photos`,
      JPEG,
      'image/jpeg',
    );
    const photo = ExcursionTourSchema.parse(photoRes.json()).posters[0]!.photos[0]!;
    const before = await files();
    expect(before.some((name) => name.endsWith(photo.id))).toBe(true);
    expect(before.some((name) => name.endsWith(now.id))).toBe(true);
    expect(before.some((name) => name.endsWith(old.id))).toBe(false);

    const removed = await json('DELETE', `/excursion-tours/${tour.id}/posters/${posterId}`);
    expect(removed.statusCode).toBe(200);
    expect(ExcursionTourSchema.parse(removed.json()).posters).toEqual([]);
    expect((await files()).some((name) => name.endsWith(photo.id))).toBe(false);
    expect((await app.inject({ method: 'GET', url: photo.url })).statusCode).toBe(404);

    const fileGone = await json('DELETE', `/excursion-tours/${tour.id}/files/${now.id}`);
    expect(fileGone.statusCode).toBe(200);
    expect(ExcursionTourSchema.parse(fileGone.json()).programFile).toBeNull();
    expect(await exists(join(mediaDir, 'excursions', tour.id, now.id))).toBe(false);

    const again = await upload(
      'PUT',
      `/excursion-tours/${tour.id}/program`,
      PDF,
      'application/pdf',
    );
    const last = ExcursionTourSchema.parse(again.json()).programFile!;
    expect(last.fileName).toBe('program.pdf');
    expect((await json('DELETE', `/excursion-tours/${tour.id}`)).statusCode).toBe(204);
    expect((await files()).some((name) => name.endsWith(last.id))).toBe(false);
  });

  it('reads a body of the size of a PDF only on the routes of an upload; any other route stops at 1 MiB, before the sign-in', async () => {
    const tour = await tourWith('Лимит тела');
    // An anonymous file to the route of the sign-in: refused by the size (413), not read to the end (415).
    const login = await upload(
      'POST',
      '/auth/login',
      Buffer.alloc(1.5 * 1024 * 1024),
      'image/jpeg',
      null,
    );
    expect(login.statusCode).toBe(413);
    const asPdf = await upload(
      'POST',
      '/excursion-tours',
      Buffer.alloc(1.5 * 1024 * 1024),
      'application/pdf',
    );
    expect(asPdf.statusCode).toBe(413);
    // The route of an upload still takes the PDF of 4 MiB.
    const big = Buffer.concat([PDF, Buffer.alloc(4 * 1024 * 1024)]);
    const program = await upload(
      'PUT',
      `/excursion-tours/${tour.id}/program?name=big.pdf`,
      big,
      'application/pdf',
    );
    expect(program.statusCode).toBe(200);
    expect(ExcursionTourSchema.parse(program.json()).programFile).toMatchObject({
      size: big.length,
    });
  });

  it('marks in the list the posters without a photo and the tour without its PDF (stage 10, part 100)', async () => {
    const tour = await tourWith('Без фото и PDF');
    const inList = async () =>
      ExcursionToursResponseSchema.parse((await json('GET', '/excursion-tours')).json()).tours.find(
        (one) => one.id === tour.id,
      )!;
    expect(await inList()).toMatchObject({ postersWithoutPhoto: 0, program: false });

    const added = await json(
      'POST',
      `/excursion-tours/${tour.id}/posters`,
      poster('Январь–март', '2100-01-01', '2100-03-31'),
    );
    const posterId = ExcursionTourSchema.parse(added.json()).posters[0]!.id;
    // A poster whose period is over does not count.
    await json(
      'POST',
      `/excursion-tours/${tour.id}/posters`,
      poster('Прошлый год', '2020-01-01', '2020-03-31'),
    );
    expect(await inList()).toMatchObject({ postersWithoutPhoto: 1, program: false });

    const photo = await upload(
      'POST',
      `/excursion-tours/${tour.id}/posters/${posterId}/photos`,
      JPEG,
      'image/jpeg',
    );
    expect(photo.statusCode).toBe(201);
    const program = await upload(
      'PUT',
      `/excursion-tours/${tour.id}/program`,
      PDF,
      'application/pdf',
    );
    expect(program.statusCode).toBe(200);
    expect(await inList()).toMatchObject({ postersWithoutPhoto: 0, program: true });
  });

  it('answers a stranger 401 and an unknown file 404', async () => {
    expect((await json('GET', '/excursion-tours', undefined, null)).statusCode).toBe(401);
    expect(
      (await app.inject({ method: 'GET', url: `/api/excursion-files/${randomUUID()}` })).statusCode,
    ).toBe(404);
    expect(
      (await app.inject({ method: 'GET', url: '/api/excursion-files/not-a-uuid' })).statusCode,
    ).toBe(400);
  });
});
