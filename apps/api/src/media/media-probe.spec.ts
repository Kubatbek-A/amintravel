import { describe, expect, it } from 'vitest';
import { ModelError } from '../ai/model-client.js';
import { modelText, ScriptedModelClient, scriptedUsage } from '../ai/scripted-model-client.js';
import { type ProbeFile, parseProbeArgs, runMediaProbe } from './media-probe.js';
import { oggOpusSample } from './ogg-opus-sample.js';
import { ScriptedSpeechToText, speechText } from './scripted-speech-to-text.js';
import type { SpeechRequest } from './speech-to-text.js';

const SAID = 'Салам, Түркияга тур барбы? Менин номерим 996555123456';
const voice = (id: string, seconds: number): ProbeFile & { bytes: Uint8Array } => ({
  id,
  storageKey: `whatsapp/2026/10/${id}`,
  mimeType: 'audio/ogg; codecs=opus',
  size: 0,
  bytes: oggOpusSample({ seconds }).bytes,
});

describe('the arguments of the probe', () => {
  it('takes the voices, the formats, the languages, the photo and the limit of dollars', () => {
    expect(parseProbeArgs([])).toEqual({
      ok: true,
      args: {
        voices: 5,
        formats: ['ogg', 'webm'],
        languageSets: [['ru', 'ky'], ['ru']],
        photo: false,
        maxUsd: 0.25,
      },
    });
    expect(
      parseProbeArgs([
        '--voices',
        '2',
        '--format',
        'webm',
        '--languages',
        'none',
        '--photo',
        '--max-usd',
        '0.05',
      ]),
    ).toEqual({
      ok: true,
      args: { voices: 2, formats: ['webm'], languageSets: [[]], photo: true, maxUsd: 0.05 },
    });
    expect(parseProbeArgs(['--languages', 'ru'])).toMatchObject({
      args: { languageSets: [['ru']] },
    });
  });

  it('refuses what it does not know, and limits beyond its range', () => {
    for (const argv of [
      ['--voices', '0'],
      ['--voices', '11'],
      ['--format', 'mp3'],
      ['--languages', 'en'],
      ['--max-usd', '2'],
      ['--max-usd', 'abc'],
      ['--everything'],
    ]) {
      expect(parseProbeArgs(argv)).toMatchObject({ ok: false });
    }
  });
});

describe('the probe of the recognition of speech', () => {
  it('tries every voice in every format and set of languages and reports numbers and codes only', async () => {
    const files = [voice('a1', 30), voice('a2', 10)];
    const speech = new ScriptedSpeechToText([
      (request: SpeechRequest) =>
        request.languages.includes('ky')
          ? new ModelError('rejected', { status: 400 })
          : speechText(SAID, { languages: ['ky'], seconds: 30 }),
      speechText(SAID, { languages: ['ky'], seconds: 30 }),
      new ModelError('rejected', { status: 400 }),
      speechText(SAID, { languages: ['ky'], seconds: 30 }),
      speechText(SAID, { languages: [], seconds: 10 }),
      speechText(SAID, { languages: ['ru'], seconds: 10 }),
      speechText(SAID, { languages: ['ru'], seconds: 10 }),
      speechText(SAID, { languages: ['ru'], seconds: 10 }),
    ]);
    const lines: unknown[] = [];

    const report = await runMediaProbe(
      {
        voices: files,
        photo: undefined,
        read: (file) => Promise.resolve(files.find((one) => one.id === file.id)!.bytes),
        speech,
        model: new ScriptedModelClient(),
        onLine: (line) => lines.push(line),
      },
      {
        voices: 5,
        formats: ['ogg', 'webm'],
        languageSets: [['ru', 'ky'], ['ru']],
        photo: false,
        maxUsd: 1,
      },
    );

    expect(
      speech.requests.map((request) => [request.fileName, request.languages.join(',')]),
    ).toEqual([
      ['voice.ogg', 'ru,ky'],
      ['voice.ogg', 'ru'],
      ['voice.webm', 'ru,ky'],
      ['voice.webm', 'ru'],
      ['voice.ogg', 'ru,ky'],
      ['voice.ogg', 'ru'],
      ['voice.webm', 'ru,ky'],
      ['voice.webm', 'ru'],
    ]);
    expect(report.voices[0]).toEqual({
      attachmentId: 'a1',
      format: 'ogg',
      languages: 'ru,ky',
      ok: false,
      code: 'rejected',
      status: 400,
      fileSeconds: 30,
      billedSeconds: null,
      heard: [],
      chars: 0,
      ms: expect.any(Number) as number,
      costUsd: 0,
    });
    expect(report.voices[1]).toMatchObject({
      ok: true,
      code: null,
      billedSeconds: 30,
      heard: ['ky'],
      chars: SAID.length,
      costUsd: 0.00225,
    });
    expect(report).toMatchObject({ oggTaken: true, kyTaken: true, stoppedByBudget: false });
    expect(report.totalUsd).toBeCloseTo(2 * 0.00225 + 4 * 0.00075, 8);
    expect(lines).toHaveLength(8);
    const printed = JSON.stringify([report, lines]);
    expect(printed).not.toContain('Түркияга');
    expect(printed).not.toContain('996555123456');
    expect(printed).not.toContain('whatsapp/2026');
  });

  it('tells when Ogg or Kyrgyz is refused everywhere', async () => {
    const files = [voice('b1', 5)];
    const speech = new ScriptedSpeechToText([
      new ModelError('rejected', { status: 400 }),
      new ModelError('rejected', { status: 400 }),
      new ModelError('rejected', { status: 400 }),
      speechText('Привет', { seconds: 5 }),
    ]);

    const report = await runMediaProbe(
      {
        voices: files,
        photo: undefined,
        read: () => Promise.resolve(files[0]!.bytes),
        speech,
        model: new ScriptedModelClient(),
        onLine: () => undefined,
      },
      {
        voices: 5,
        formats: ['ogg', 'webm'],
        languageSets: [['ru', 'ky'], ['ru']],
        photo: false,
        maxUsd: 1,
      },
    );

    expect(report).toMatchObject({ oggTaken: false, kyTaken: false });
  });

  it('stops before a request that would pass the limit of dollars', async () => {
    const files = [voice('c1', 60), voice('c2', 60)];
    const speech = new ScriptedSpeechToText([speechText('Привет', { seconds: 60 })]);
    const model = new ScriptedModelClient();
    const photo: ProbeFile = {
      id: 'p1',
      storageKey: 'whatsapp/2026/10/p1',
      mimeType: 'image/jpeg',
      size: 4,
    };

    const report = await runMediaProbe(
      {
        voices: files,
        photo,
        read: (file) =>
          Promise.resolve(
            file.id === 'p1'
              ? Uint8Array.of(0xff, 0xd8, 0xff, 0xd9)
              : files.find((one) => one.id === file.id)!.bytes,
          ),
        speech,
        model,
        onLine: () => undefined,
      },
      { voices: 5, formats: ['ogg'], languageSets: [['ru']], photo: true, maxUsd: 0.005 },
    );

    expect(speech.requests).toHaveLength(1);
    expect(report).toMatchObject({ stoppedByBudget: true, totalUsd: 0.0045, photo: null });
    // The photo is sent only while the limit is not reached.
    expect(model.requests).toHaveLength(0);
  });

  it('measures one photo: its tokens and cost, never its description', async () => {
    const model = new ScriptedModelClient([
      { ...modelText('На фото паспорт, Айгуль 996555123456'), usage: scriptedUsage(3_000, 120) },
    ]);
    const photo: ProbeFile = {
      id: 'p1',
      storageKey: 'whatsapp/2026/10/p1',
      mimeType: 'image/jpeg',
      size: 4,
    };

    const report = await runMediaProbe(
      {
        voices: [],
        photo,
        read: () => Promise.resolve(Uint8Array.of(0xff, 0xd8, 0xff, 0xd9)),
        speech: new ScriptedSpeechToText(),
        model,
        onLine: () => undefined,
      },
      { voices: 5, formats: ['ogg'], languageSets: [['ru']], photo: true, maxUsd: 1 },
    );

    expect(report.photo).toEqual({
      attachmentId: 'p1',
      ok: true,
      code: null,
      inputTokens: 3_000,
      outputTokens: 120,
      costUsd: 0.00036,
      ms: expect.any(Number) as number,
    });
    const [request] = model.requests;
    expect(request).toMatchObject({ model: 'gpt-6-luna', store: false });
    expect(JSON.stringify(request)).toContain('data:image/jpeg;base64,/9j/2Q==');
    expect(JSON.stringify(report)).not.toContain('паспорт');
  });
});
