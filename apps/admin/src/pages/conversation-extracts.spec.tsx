import type { AttachmentView, MessageView } from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conversation, ID, message, signedIn, withConversation } from '../test/conversations.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A stored voice message (or, with `image`, a photo) of the customer, and what the AI read of it. */
const file = (
  n: number,
  extract: AttachmentView['extract'],
  kind: 'voice' | 'photo' = 'voice',
): AttachmentView => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a${String(n).padStart(2, '0')}`,
  mimeType: kind === 'voice' ? 'audio/ogg; codecs=opus' : 'image/jpeg',
  fileName: null,
  size: 4096,
  duration: kind === 'voice' ? 7 : null,
  status: 'stored',
  extract,
});
/** A message of the customer with the file, found by its caption (`text`). */
const sent = (n: number, text: string, attachment: AttachmentView): MessageView =>
  message({
    id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e${String(n).padStart(2, '0')}`,
    type: attachment.mimeType?.startsWith('audio/') === true ? 'audio' : 'image',
    text,
    attachments: [attachment],
  });
/** The article of the message whose caption is `text`. */
const articleOf = async (text: string) =>
  within((await screen.findByText(text)).closest('article') as HTMLElement);
const done = (text: string) => ({ status: 'done', text, error: null }) as const;
const ended = (status: 'failed' | 'skipped', error: string) =>
  ({ status, text: null, error }) as const;

describe('what the AI read of a file in a conversation (stage 5, parts 4 and 5)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['a manager', undefined],
    ['an administrator', MANAGER],
  ] as const)(
    'shows the transcript under a voice message and the description under a photo to %s',
    async (_who, who) => {
      const api = signedIn(who);
      withConversation(api, conversation(), [
        sent(1, 'Голосовое', file(1, done('Хочу в Турцию в ноябре, на двоих'))),
        sent(2, 'Снимок', file(2, done('Снимок экрана тура. Текст на картинке: 1 250 $'), 'photo')),
      ]);
      renderApp(`/conversations/${ID}`);

      const voice = await articleOf('Голосовое');
      expect(voice.getByText('Расшифровка')).toBeInTheDocument();
      expect(voice.getByText('Хочу в Турцию в ноябре, на двоих')).toBeInTheDocument();
      const photo = await articleOf('Снимок');
      expect(photo.getByText('Описание для AI')).toBeInTheDocument();
      expect(photo.getByText('Снимок экрана тура. Текст на картинке: 1 250 $')).toBeInTheDocument();
    },
  );

  it('says while it is being made, and why there is none when that is the manager’s to know', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      sent(1, 'Ждём голос', file(1, { status: 'pending', text: null, error: null })),
      sent(2, 'Ждём фото', file(2, { status: 'pending', text: null, error: null }, 'photo')),
      sent(3, 'Длинное', file(3, ended('skipped', 'too_long'))),
      sent(4, 'Шестое фото', file(4, ended('skipped', 'series_limit'), 'photo')),
      sent(5, 'Без денег', file(5, ended('skipped', 'budget'), 'photo')),
      sent(6, 'Выключено', file(6, ended('skipped', 'disabled'))),
      sent(7, 'Отказ', file(7, ended('failed', 'stt_rejected'))),
      sent(8, 'Отказ фото', file(8, ended('failed', 'describe_refused'), 'photo')),
      sent(9, 'Прежнее', file(9, ended('skipped', 'before_voice'))),
      sent(10, 'Стикер', file(10, ended('skipped', 'sticker'), 'photo')),
    ]);
    renderApp(`/conversations/${ID}`);

    expect((await articleOf('Ждём голос')).getByText('Расшифровывается…')).toBeInTheDocument();
    expect((await articleOf('Ждём фото')).getByText('Описание готовится…')).toBeInTheDocument();
    expect(
      (await articleOf('Длинное')).getByText('Не расшифровано: запись длиннее предела'),
    ).toBeInTheDocument();
    expect(
      (await articleOf('Шестое фото')).getByText(
        'Без описания: в серии больше фото, чем в настройке «Фото с описанием в одной серии»',
      ),
    ).toBeInTheDocument();
    expect(
      (await articleOf('Без денег')).getByText('Без описания: дневной предел AI исчерпан'),
    ).toBeInTheDocument();
    expect(
      (await articleOf('Выключено')).getByText('Не расшифровано: распознавание выключено'),
    ).toBeInTheDocument();
    expect((await articleOf('Отказ')).getByText('Не удалось расшифровать')).toBeInTheDocument();
    expect((await articleOf('Отказ фото')).getByText('Не удалось описать')).toBeInTheDocument();
    for (const quiet of ['Прежнее', 'Стикер']) {
      const article = await articleOf(quiet);
      expect(article.queryByText(/Расшифр|описан/i)).toBeNull();
    }
  });

  it('folds a long transcript after three lines and unfolds it on a click', async () => {
    const long = `${'Хочу в Турцию в ноябре. '.repeat(12)}Конец`;
    const api = signedIn();
    withConversation(api, conversation(), [sent(1, 'Голосовое', file(1, done(long)))]);
    const { user } = renderApp(`/conversations/${ID}`);
    const voice = await articleOf('Голосовое');

    const more = voice.getByRole('button', { name: 'Показать полностью' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await user.click(more);

    expect(voice.getByRole('button', { name: 'Свернуть' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(voice.getByText(long)).toBeInTheDocument();
  });
});
