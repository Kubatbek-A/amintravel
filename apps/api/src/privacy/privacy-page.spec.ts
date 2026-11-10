import { describe, expect, it } from 'vitest';
import { PRIVACY_CSP, renderPrivacyPage } from './privacy-page.js';

const NOBODY = { name: '', address: '', contact: '' };

/** The page of the privacy policy (stage 6, part 4): the facts of the system and the agency's details. */
describe('the page of the privacy policy', () => {
  it('has a Russian and a Kyrgyz part, and loads nothing from anywhere', () => {
    const page = renderPrivacyPage({ operator: NOBODY, attachmentDays: 0 });

    expect(page.startsWith('<!doctype html>')).toBe(true);
    expect(page).toContain('<section id="ru" lang="ru">');
    expect(page).toContain('<section id="ky" lang="ky">');
    expect(page).toContain('Политика конфиденциальности');
    expect(page).toContain('Купуялуулук саясаты');
    for (const outside of ['<script', '<img', '<link', '<iframe', 'src=', 'http://', 'https://']) {
      expect(page).not.toContain(outside);
    }
    expect(PRIVACY_CSP).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
  });

  it("names a manager's notes, tags and source among the data and the erasure (stage 8)", () => {
    const page = renderPrivacyPage({ operator: NOBODY, attachmentDays: 0 });

    expect(page).toContain('заметки менеджеров о работе с вами, метки и откуда вы о нас узнали');
    expect(page).toContain('сиз менен иштөө боюнча менеджерлердин эскертмелери');
    expect(page).toContain('заметки и метки менеджеров');
    expect(page).toContain('менеджерлердин эскертмелерин жана белгилерин');
    expect(page).toContain(
      'заметки и метки менеджеров. После удаления остаётся только общая отметка, откуда вы о нас узнали, без связи с вашим именем и номером.',
    );
    expect(page).toContain(
      'белгилерин өчүрөт. Өчүрүлгөндөн кийин биз жөнүндө кайдан билгениңиз тууралуу жалпы белги гана калат, ал атыңыз жана номериңиз менен байланышпайт.',
    );
    expect(page).toContain('Редакция от 10 ноября 2026 года.');
    expect(page).toContain('2026-жылдын 10-ноябрындагы редакция.');
  });

  it('names who gets the data and for how long, as the system keeps it', () => {
    const page = renderPrivacyPage({ operator: NOBODY, attachmentDays: 0 });

    expect(page).toContain('OpenAI (США)');
    expect(page).toContain('OpenAI (АКШ)');
    expect(page).toContain('до 30 дней');
    // The copies: 14 daily snapshots, the weekly prune, the hidden versions of the outside storage.
    expect(page).toContain('не позже чем через 60 дней');
    expect(page).toContain('60 күндөн кечиктирилбей');
    // The copy of WhatsApp on the server of the platform stays after an erasure.
    expect(page).toContain('Администратор турфирмы удалит');
    expect(page).toContain('подключённое устройство');
    expect(page).toContain('туташкан түзмөгү');
    expect(page).toContain('Германии');
    expect(page).toContain('Германияда');
    // The files are kept as the conversation while the days are 0.
    expect(page).toContain('так же, как переписка');
    expect(page).toContain('кат алышуу сыяктуу эле');
  });

  it('says how many days the files are kept once a term is set', () => {
    expect(renderPrivacyPage({ operator: NOBODY, attachmentDays: 365 })).toContain(
      '365 дней после получения',
    );
    expect(renderPrivacyPage({ operator: NOBODY, attachmentDays: 365 })).toContain(
      'алынгандан кийин 365 күн',
    );
    expect(renderPrivacyPage({ operator: NOBODY, attachmentDays: 1 })).toContain(
      '1 день после получения',
    );
    expect(renderPrivacyPage({ operator: NOBODY, attachmentDays: 3 })).toContain(
      '3 дня после получения',
    );
    expect(renderPrivacyPage({ operator: NOBODY, attachmentDays: 11 })).toContain(
      '11 дней после получения',
    );
  });

  it('names the agency by its details, or by the defaults while there are none', () => {
    const empty = renderPrivacyPage({ operator: NOBODY, attachmentDays: 0 });
    expect(empty).toContain('<strong>Турфирма</strong>.');
    expect(empty).toContain('Вопросы о данных: напишите в этот чат WhatsApp.');
    expect(empty).toContain('ушул WhatsApp чатына жазыңыз');

    const given = renderPrivacyPage({
      operator: { name: 'ОсОО «Тур»', address: 'Бишкек, Чуй 1', contact: '+996 555 000 111' },
      attachmentDays: 0,
    });
    expect(given).toContain('<strong>ОсОО «Тур»</strong>, Бишкек, Чуй 1.');
    expect(given).toContain('Вопросы о данных: +996 555 000 111.');
  });

  it('escapes the details an administrator typed', () => {
    const page = renderPrivacyPage({
      operator: { name: '<script>alert(1)</script>', address: 'a & "b"', contact: "c'd" },
      attachmentDays: 0,
    });

    expect(page).not.toContain('<script');
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(page).toContain('a &amp; &quot;b&quot;');
    expect(page).toContain('c&#39;d');
  });
});
