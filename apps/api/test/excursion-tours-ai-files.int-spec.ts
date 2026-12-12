import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ExcursionTourSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { ExcursionTours } from '../src/excursions/excursion-tours.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

/**
 * What the AI reads of the excursion tours of the section (stage 10, part 99): «Важно знать», the
 * posters with their texts and periods, their photos and the PDF of the program at the address of
 * the domain — none without it (the channels could fetch nothing). Names unique to the run.
 */
describe('the posters and the files of the excursion tours as the AI reads them', () => {
  let app: NestFastifyApplication;
  let manager: SignedInManager;
  let mediaDir: string;
  const country = `Турция-${randomUUID().slice(0, 8)}`;

  beforeAll(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-excursions-ai-'));
    app = await createTestApp({ env: { MEDIA_DIR: mediaDir } });
    manager = await signIn(app, { role: 'manager' });
  });

  afterAll(async () => {
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
  });

  const send = (
    method: 'POST' | 'PUT',
    url: string,
    payload: object | Buffer,
    type = 'application/json',
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: { cookie: manager.cookie, 'content-type': type },
      payload,
    });

  it('gives the AI the facts, the posters, their photos and the program at the address of the domain', async () => {
    const created = await send('POST', '/excursion-tours', {
      name: 'Османская империя',
      country,
      route: 'Стамбул - Бурса - Памуккале - Анталия',
      departureCity: 'Бишкек',
      nights: 7,
      facts: 'Группа обычно 30-35 человек.',
    });
    const tour = ExcursionTourSchema.parse(created.json());
    await send('PUT', `/excursion-tours/${tour.id}/dates`, {
      mode: 'replace',
      dates: [{ departsOn: '2099-12-26', price: 499, currency: 'USD' }],
    });
    const added = await send('POST', `/excursion-tours/${tour.id}/posters`, {
      title: 'Новогодняя дата',
      text: '🎄 *НОВОГОДНЯЯ ДАТА* 🥳\n\nАктуальные даты и цены',
      facts: 'Авиакомпания Turkish Airlines',
      startsOn: '2099-12-20',
      endsOn: '2099-12-31',
    });
    const posterId = ExcursionTourSchema.parse(added.json()).posters[0]!.id;
    const photoRes = await send(
      'POST',
      `/excursion-tours/${tour.id}/posters/${posterId}/photos`,
      JPEG,
      'image/jpeg',
    );
    const photo = ExcursionTourSchema.parse(photoRes.json()).posters[0]!.photos[0]!;
    const pdfRes = await send('PUT', `/excursion-tours/${tour.id}/program`, PDF, 'application/pdf');
    const program = ExcursionTourSchema.parse(pdfRes.json()).programFile!;

    const db = app.get<Db>(DATABASE);
    const read = async (domain: string | undefined) =>
      (await new ExcursionTours(db, { DOMAIN: domain }).active('2099-01-01')).find(
        (one) => one.id === tour.id,
      )!;
    const ai = await read('amin.example');
    expect(ai.facts).toBe('Группа обычно 30-35 человек.');
    expect(ai.posters).toEqual([
      {
        id: posterId,
        title: 'Новогодняя дата',
        text: '🎄 *НОВОГОДНЯЯ ДАТА* 🥳\n\nАктуальные даты и цены',
        facts: 'Авиакомпания Turkish Airlines',
        startsOn: '2099-12-20',
        endsOn: '2099-12-31',
        photos: [
          {
            id: photo.id,
            url: `https://amin.example/api/excursion-files/${photo.id}`,
            mimeType: 'image/jpeg',
          },
        ],
      },
    ]);
    expect(ai.programFile).toEqual({
      id: program.id,
      url: `https://amin.example/api/excursion-files/${program.id}`,
      mimeType: 'application/pdf',
    });
    // Without the domain the channels could fetch nothing: no file is offered.
    const local = await read('localhost');
    expect(local.posters![0]!.photos).toEqual([]);
    expect(local.programFile).toBeNull();
  });
});
