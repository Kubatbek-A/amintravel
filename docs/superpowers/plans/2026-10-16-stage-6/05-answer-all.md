# Этап 6, часть 5. «Отвечать всем» — черновик

### Task 1: Настройки «Отвечать всем» и «Исключения» — выключено по умолчанию, включение с подтверждением

Две настройки группы «WhatsApp»: `whatsapp.answerAll` (выключатель, по умолчанию выключен) и `whatsapp.excludedNumbers` (список номеров формата `allowedNumbers`, до 200, по умолчанию пуст). Пока выключатель выключен, исключения не читаются и всё работает по списку разрешённых номеров — как до части. Включение в админке просит подтверждения галочкой (предупреждение о том, что AI начнёт отвечать всем); выключение — без вопросов (это откат). Изменение любой из трёх настроек правила (`allowedNumbers`, `answerAll`, `excludedNumbers`) ставит задачу `whatsapp.contacts`, как сейчас изменение списка: LID номеров-исключений узнаются сразу (задача 5).

**Files:**
- Modify: `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/settings/edit-setting-dialog.tsx`, `apps/api/src/settings/settings-admin.service.ts`, `apps/api/test/settings-api.int-spec.ts` — правка скриптом
- Test: `apps/admin/src/settings/setting-answer-all.spec.tsx` (новый); `packages/contracts/src/settings.spec.ts`, `apps/api/test/settings-api.int-spec.ts` (правка скриптом)

**Interfaces:**
- Produces: `EXCLUDED_NUMBERS_MAX = 200`; ключи `'whatsapp.answerAll'` (`boolean`, `false`) и `'whatsapp.excludedNumbers'` (`readonly string[]`, `[]`); `CONTACT_RULE_KEYS` (`settings-admin.service.ts`) — ключи, изменение которых ставит `whatsapp.contacts`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план меняет правкой скриптом или заменяет, должны быть такими, как в `6489997`: иначе правка потеряет чужие изменения.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
@@BASE_HASHES@@
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/admin/src/settings/setting-answer-all.spec.tsx`:

```tsx
import { SETTING_KEYS, SETTINGS, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** Every setting at its default, but those of `values`. */
function listWith(values: Partial<Record<string, unknown>> = {}) {
  return {
    settings: SETTING_KEYS.map((key): SettingView => {
      const value = key in values ? values[key] : SETTINGS[key].default;
      return {
        key,
        group: SETTINGS[key].group,
        value,
        default: SETTINGS[key].default,
        overridden: key in values,
        storedValueIgnored: false,
        input: SETTINGS[key].input,
        updatedAt: null,
        updatedBy: null,
      };
    }),
  };
}

/** The settings page with `list`, and the row of «Отвечать всем» opened for a change. */
async function openAnswerAll(list: ReturnType<typeof listWith>) {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/settings', { status: 200, body: list });
  api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
  api.on('PUT', '/settings/whatsapp.answerAll', {
    status: 200,
    body: {
      setting: list.settings.find((setting) => setting.key === 'whatsapp.answerAll'),
      changed: true,
    },
  });
  const { user } = renderApp('/settings');
  const table = await screen.findByRole('table', { name: 'WhatsApp' });
  const row = within(table).getByRole('row', { name: /^Отвечать всем/ });
  expect(
    within(table).getByRole('row', { name: /^Исключения «Отвечать всем»/ }),
  ).toBeInTheDocument();
  await user.click(within(row).getByRole('button', { name: 'Изменить' }));
  const dialog = await screen.findByRole('dialog', { name: 'Отвечать всем' });
  return { api, user, dialog };
}

const puts = (api: ReturnType<typeof mockFetch>) =>
  api.calls().filter((call) => call.route === 'PUT /api/settings/whatsapp.answerAll');

/** «Отвечать всем» (stage 6, part 5): switched on only after the administrator confirms it. */
describe('the switch «Отвечать всем»', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is off by default, and its exceptions are empty and take up to 200 numbers', () => {
    expect(SETTINGS['whatsapp.answerAll'].default).toBe(false);
    expect(SETTINGS['whatsapp.excludedNumbers'].default).toEqual([]);
    expect(SETTINGS['whatsapp.excludedNumbers'].input).toEqual({ kind: 'phones', maxItems: 200 });
  });

  it('asks to confirm before it is switched on, and sends it on once confirmed', async () => {
    const { api, user, dialog } = await openAnswerAll(listWith());

    await user.click(within(dialog).getByRole('switch', { name: 'Отвечать всем' }));
    expect(within(dialog).getByText(/AI начнёт отвечать всем/)).toBeInTheDocument();
    const save = within(dialog).getByRole('button', { name: 'Сохранить' });
    expect(save).toBeDisabled();
    await user.click(save);
    expect(puts(api)).toHaveLength(0);

    await user.click(
      within(dialog).getByRole('checkbox', { name: 'Понимаю, включить «Отвечать всем»' }),
    );
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() => {
      expect(puts(api)).toHaveLength(1);
    });
    expect(puts(api)[0]?.body).toEqual({ value: true });
  });

  it('switches it off without a question: that is the way back', async () => {
    const { api, user, dialog } = await openAnswerAll(listWith({ 'whatsapp.answerAll': true }));

    await user.click(within(dialog).getByRole('switch', { name: 'Отвечать всем' }));
    expect(within(dialog).queryByText(/AI начнёт отвечать всем/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(puts(api)).toHaveLength(1);
    });
    expect(puts(api)[0]?.body).toEqual({ value: false });
  });
});
```

Затем тесты контрактов и API — правкой скриптом:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('packages/contracts/src/settings.spec.ts', [
    (
        """import {
  ALLOWED_NUMBERS_MAX,
""",
        """import {
  ALLOWED_NUMBERS_MAX,
  EXCLUDED_NUMBERS_MAX,
""",
    ),
    (
        """      'whatsapp.allowedNumbers': [],
      'whatsapp.maxReplyAgeMinutes': 30,
""",
        """      'whatsapp.allowedNumbers': [],
      'whatsapp.answerAll': false,
      'whatsapp.excludedNumbers': [],
      'whatsapp.maxReplyAgeMinutes': 30,
""",
    ),
    (
        """      'whatsapp.allowedNumbers': { kind: 'phones', maxItems: 20 },
      'whatsapp.maxReplyAgeMinutes': { kind: 'integer', min: 1, max: 1440, unit: 'minutes' },
""",
        """      'whatsapp.allowedNumbers': { kind: 'phones', maxItems: 20 },
      'whatsapp.answerAll': { kind: 'switch' },
      'whatsapp.excludedNumbers': { kind: 'phones', maxItems: 200 },
      'whatsapp.maxReplyAgeMinutes': { kind: 'integer', min: 1, max: 1440, unit: 'minutes' },
""",
    ),
    (
        """  it.each([
    ['a number with its plus sign', ['+996555123456']],
""",
        """  it('takes the exceptions of «Отвечать всем» in the same form, up to two hundred', () => {
    const { schema, input } = SETTINGS['whatsapp.excludedNumbers'];
    const numbers = (count: number) =>
      Array.from({ length: count }, (_, i) => `99655500${String(i).padStart(4, '0')}`);

    expect(input).toEqual({ kind: 'phones', maxItems: EXCLUDED_NUMBERS_MAX });
    expect(EXCLUDED_NUMBERS_MAX).toBe(200);
    expect(schema.safeParse(numbers(EXCLUDED_NUMBERS_MAX)).success).toBe(true);
    expect(schema.safeParse(numbers(EXCLUDED_NUMBERS_MAX + 1)).success).toBe(false);
    expect(schema.safeParse(['+996555123456']).success).toBe(false);
    expect(schema.safeParse(['996555123456', '996555123456']).success).toBe(false);
    expect(Object.isFrozen(SETTINGS['whatsapp.excludedNumbers'].default)).toBe(true);
    expect(SETTINGS['whatsapp.answerAll'].schema.safeParse('on').success).toBe(false);
  });

  it.each([
    ['a number with its plus sign', ['+996555123456']],
""",
    ),
])
edit('apps/api/test/settings-api.int-spec.ts', [
    (
        """      // One job waits at a time, however many changes come.
      expect(await contactJobs()).toBe(1);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);
    });
""",
        """      // One job waits at a time, however many changes come.
      expect(await contactJobs()).toBe(1);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);
    });

    it('asks it too when «Отвечать всем» or its exceptions change (stage 6, part 5)', async () => {
      const contactJobs = async () =>
        (
          await db.execute<{ count: number }>(
            sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name = 'whatsapp.contacts' AND state = 'created'`,
          )
        ).rows[0]!.count;
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);

      await put('whatsapp.excludedNumbers', ['996555000003']);
      expect(await contactJobs()).toBe(1);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);
      await put('whatsapp.answerAll', true);
      expect(await contactJobs()).toBe(1);
      await put('whatsapp.answerAll', false);
      await put('whatsapp.excludedNumbers', []);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);
    });
""",
    ),
])
print('tests updated')
PY
```

Expected: `tests updated`.

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/settings/setting-answer-all.spec.tsx packages/contracts/src/settings.spec.ts apps/api/test/settings-api.int-spec.ts`

Expected: FAIL — @@T1_FAIL@@

- [ ] **Step 4: Настройки, тексты, подтверждение, задача `whatsapp.contacts`**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('packages/contracts/src/settings.ts', [
    (
        """export const ALLOWED_NUMBERS_MAX = 20;
""",
        """export const ALLOWED_NUMBERS_MAX = 20;
/**
 * The most numbers the exceptions of «Отвечать всем» take (stage 6, part 5): the agency's staff,
 * partners and family — not an address book.
 */
export const EXCLUDED_NUMBERS_MAX = 200;
""",
    ),
    (
        """  /**
   * The only WhatsApp numbers the platform deals with (stage 3: the owner's own number is
   * connected for testing). A message from or to any other chat is dropped where it comes in:
   * never stored, never queued, never answered. Empty — no chat at all.
   */
  'whatsapp.allowedNumbers': phoneListSetting('whatsapp', ALLOWED_NUMBERS_MAX),
""",
        """  /**
   * The only WhatsApp numbers the platform deals with (stage 3: the owner's own number is
   * connected for testing) while «Отвечать всем» is off. A message from or to any other chat is
   * dropped where it comes in: never stored, never queued, never answered. Empty — no chat at all.
   */
  'whatsapp.allowedNumbers': phoneListSetting('whatsapp', ALLOWED_NUMBERS_MAX),
  /**
   * «Отвечать всем» (stage 6, part 5; spec, section 8): on — every person's chat of the number is
   * the platform's but those of `whatsapp.excludedNumbers`, and the allowed numbers are not read;
   * off — only the allowed numbers. Off until the working number is connected (part 6): an
   * administrator switches it on, confirming it in the panel.
   */
  'whatsapp.answerAll': switchSetting('whatsapp', false),
  /**
   * The numbers «Отвечать всем» leaves out (the agency's staff, partners, family): their chats are
   * dropped where they come in, as a chat off the allowed numbers is — never stored, never
   * answered. Read only while «Отвечать всем» is on.
   */
  'whatsapp.excludedNumbers': phoneListSetting('whatsapp', EXCLUDED_NUMBERS_MAX),
""",
    ),
])
edit('apps/admin/src/i18n/ru.ts', [
    (
        """        allowedNumbers: {
          label: 'Разрешённые номера',
          hint: 'Только с этими номерами WhatsApp платформа ведёт переписку. Сообщения других чатов, групп, статусов и каналов отбрасываются при получении: не сохраняются, не попадают в очередь и остаются без ответа. Пустой список — не обрабатывается ни один чат.',
        },
""",
        """        allowedNumbers: {
          label: 'Разрешённые номера',
          hint: 'Пока «Отвечать всем» выключено, платформа ведёт переписку только с этими номерами WhatsApp. Сообщения других чатов, групп, статусов и каналов отбрасываются при получении: не сохраняются, не попадают в очередь и остаются без ответа. Пустой список — не обрабатывается ни один чат.',
        },
        answerAll: {
          label: 'Отвечать всем',
          hint: 'Включено — платформа принимает, хранит и ведёт все личные чаты номера, кроме номеров из «Исключений»; список разрешённых номеров не действует. Клиент, который писал на номер до подключения, уходит менеджеру. Группы, статусы и каналы отбрасываются всегда. Выключено — только разрешённые номера. Включается вместе с рабочим номером турфирмы.',
        },
        excludedNumbers: {
          label: 'Исключения «Отвечать всем»',
          hint: 'Номера сотрудников, партнёров и родных: при включённом «Отвечать всем» их чаты отбрасываются при получении — не сохраняются и остаются без ответа. При выключенном не действуют.',
        },
""",
    ),
    (
        """      phonesTooMany: 'Не больше {{max}} номеров',
""",
        """      phonesTooMany: 'Не больше {{max}} номеров',
      answerAllWarning:
        'AI начнёт отвечать всем, кто пишет на этот номер, кроме исключений: новым клиентам — сразу, клиентам, писавшим до подключения, — нет (их диалоги уходят менеджеру). Включайте в рабочие часы, когда менеджеры на месте; выключить можно в любой момент.',
      answerAllConfirm: 'Понимаю, включить «Отвечать всем»',
""",
    ),
])
edit('apps/admin/src/settings/edit-setting-dialog.tsx', [
    (
        """/**
 * Changes one setting. The value is checked with the setting's own schema (the same the server
 * applies) before anything is sent; the server checks it again.
 */
""",
        """/**
 * Changes one setting. The value is checked with the setting's own schema (the same the server
 * applies) before anything is sent; the server checks it again. Switching «Отвечать всем» on asks
 * the administrator to confirm it first (stage 6, part 5): the AI then answers every chat of the
 * number; switching it off asks nothing — that is the way back.
 */
""",
    ),
    (
        """  /** The line of a list of numbers that is not a number, as the message says it. */
  const [badLine, setBadLine] = useState<string>();
  const label = settingLabel(setting.key, t);
""",
        """  /** The line of a list of numbers that is not a number, as the message says it. */
  const [badLine, setBadLine] = useState<string>();
  /** «Отвечать всем» is being switched on: the administrator ticked that they understand. */
  const [confirmed, setConfirmed] = useState(false);
  const confirming =
    setting.key === 'whatsapp.answerAll' && setting.value !== true && texts['value'] === 'on';
  const label = settingLabel(setting.key, t);
""",
    ),
    (
        """  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (input.kind === 'phones') {
""",
        """  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (confirming && !confirmed) return;
    if (input.kind === 'phones') {
""",
    ),
    (
        """              onChange={(event) => setText('value', event.currentTarget.checked ? 'on' : '')}
              data-autofocus
            />
          )}
""",
        """              onChange={(event) => setText('value', event.currentTarget.checked ? 'on' : '')}
              data-autofocus
            />
          )}
          {confirming && (
            <>
              <Alert color="orange">{t('settings.edit.answerAllWarning')}</Alert>
              <Checkbox
                label={t('settings.edit.answerAllConfirm')}
                checked={confirmed}
                onChange={(event) => setConfirmed(event.currentTarget.checked)}
              />
            </>
          )}
""",
    ),
    (
        """            <Button type="submit" loading={update.isPending}>
              {t('settings.edit.submit')}
            </Button>
""",
        """            <Button
              type="submit"
              loading={update.isPending}
              disabled={confirming && !confirmed}
            >
              {t('settings.edit.submit')}
            </Button>
""",
    ),
])
edit('apps/api/src/settings/settings-admin.service.ts', [
    (
        """/** The setting as the section shows it, from its description and what is stored for it. */
""",
        """/**
 * The settings of the rule of WhatsApp's contacts (ContactPolicy, stage 6, part 5): a change of any
 * of them has `whatsapp.contacts` learn the LIDs of the numbers the rule now names at once.
 */
export const CONTACT_RULE_KEYS: readonly SettingKey[] = [
  'whatsapp.allowedNumbers',
  'whatsapp.answerAll',
  'whatsapp.excludedNumbers',
];

/** The setting as the section shows it, from its description and what is stored for it. */
""",
    ),
    (
        """  /**
   * The LIDs of a new number are learnt at once, not at the next run of `whatsapp.contacts`: its
   * chat by LID is dropped until then. The change is stored either way; a job that cannot be queued
   * now waits for the schedule (ten minutes).
   */
""",
        """  /**
   * The LIDs of a new number — allowed, or excluded while «Отвечать всем» is on — are learnt at
   * once, not at the next run of `whatsapp.contacts`: until then a chat by LID of an allowed number
   * is dropped, and one of an excluded number is told only when the worker reads it. The change is
   * stored either way; a job that cannot be queued now waits for the schedule (ten minutes).
   */
""",
    ),
    (
        """      if (key === 'whatsapp.allowedNumbers') await this.#resolveContacts();
""",
        """      if (CONTACT_RULE_KEYS.includes(key)) await this.#resolveContacts();
""",
    ),
])
print('settings updated')
PY
```

Expected: `settings updated`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/settings/setting-answer-all.spec.tsx packages/contracts/src/settings.spec.ts apps/api/test/settings-api.int-spec.ts`

Expected: PASS — @@T1_PASS@@

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; @@T1_CHECK@@

- [ ] **Step 7: Коммит**

```bash
git add packages/contracts/src/settings.ts packages/contracts/src/settings.spec.ts apps/admin/src/i18n/ru.ts apps/admin/src/settings/edit-setting-dialog.tsx apps/admin/src/settings/setting-answer-all.spec.tsx apps/api/src/settings/settings-admin.service.ts apps/api/test/settings-api.int-spec.ts
git commit -m "feat(settings): «Отвечать всем» (off by default, switched on only after the administrator confirms it) and its exceptions, up to 200 numbers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: `ContactPolicy` — одно правило контактов вместо списка разрешённых во всех местах

`ContactAllowList` становится `ContactPolicy` с прежним интерфейсом (`admits`, `listedNumbers`, `listedContacts`) и одним правилом в одном месте (`ContactRule`): «Отвечать всем» выключено — правило `list` (номера `whatsapp.allowedNumbers`, ровно как до части); включено — правило `all` (любой личный контакт, кроме номеров `whatsapp.excludedNumbers`, в том числе известный только по LID). Контакт без идентификаторов (стёртый клиент, часть 4) не допускается ни одним правилом. `listedNumbers` — куда может уйти сообщение: номера по правилу, а у контакта, известного только по LID (только `all`), — его чат `<lid>@lid`; шлюз WhatsApp и правка сообщения отправляют туда (`chatIdOfAddress`). Ход AI берёт правило один раз и при `all` не ждёт пометки `preexisting` в `whatsapp_contacts`: её в режиме «Отвечать всем» решает приём первого сообщения (задача 4), до создания диалога. Все места, читавшие список через `ContactAllowList`, переименованы механически (класс, файл, поле `allowList` → `policy` в коде; в тестах — класс и путь); места, читавшие `whatsapp.allowedNumbers` напрямую, переходят на правило в задачах 3–6.

**Files:**
- Rename: `apps/api/src/conversations/contact-allow-list.ts` → `contact-policy.ts` (затем замена целиком), `apps/api/src/conversations/contact-allow-list.spec.ts` → `contact-policy.spec.ts` (переименование класса)
- Create: `apps/api/src/conversations/contact-policy-answer-all.spec.ts`, `apps/api/src/channels/whatsapp/waha-lid-address.spec.ts`, `apps/api/test/ai-turns-answer-all.int-spec.ts`
- Modify (скриптом): `apps/api/src/ai/ai-turns.ts`, `apps/api/src/channels/whatsapp/waha-ids.ts`, `apps/api/src/channels/whatsapp/waha-gateway.ts`, `apps/api/src/channels/message-edits.ts`, `apps/api/src/channels/channel-gateway.ts`; переименование класса и пути — во всех файлах `apps/api`, где они встречаются (`git grep`)

**Interfaces:**
- Produces: `ContactRule` (`{ kind: 'list'; numbers }` | `{ kind: 'all'; excluded }`), `ruleAdmits`, `ruleAddresses`, `ruleAdmitsNumber`, `ruleHasChats`; `ContactPolicy.rule(channel, executor?)` (из базы, `current`), `ContactPolicy.cachedRule(channel)` (из кеша настроек, `get` — для webhook); `chatIdOfAddress(address)` (`waha-ids.ts`).
- Consumes: `whatsapp.answerAll`, `whatsapp.excludedNumbers` (задача 1).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/conversations/contact-policy-answer-all.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { StoredSetting } from '../settings/settings-store.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  type ContactIdentity,
  ContactPolicy,
  ruleAddresses,
  ruleAdmits,
  ruleAdmitsNumber,
  ruleHasChats,
} from './contact-policy.js';

const CUSTOMER = '996555000001';
const EXCLUDED = '996555000002';
const LID = '123456789012345';

/** The policy over settings read from `load` (the database, in the application). */
function policyOver(load: () => Promise<StoredSetting[]>): ContactPolicy {
  return new ContactPolicy(new SettingsService({ load }, { warn: () => undefined }));
}
/** «Отвечать всем» on, with these exceptions (and an allow-list that is no longer read). */
const answeringAll = (excluded: string[], allowed: string[] = []) =>
  policyOver(() =>
    Promise.resolve([
      { key: 'whatsapp.answerAll', value: true },
      { key: 'whatsapp.excludedNumbers', value: excluded },
      { key: 'whatsapp.allowedNumbers', value: allowed },
    ]),
  );
const byNumber = (number: string): ContactIdentity[] => [{ kind: 'phone', externalId: number }];

/** «Отвечать всем» (stage 6, part 5): every person's chat but the exceptions. */
describe('the policy of contacts while «Отвечать всем» is on', () => {
  it('admits any contact, by its number or by its LID alone, whatever the allow-list says', async () => {
    const policy = answeringAll([EXCLUDED], [EXCLUDED]);

    expect(await policy.admits('whatsapp', byNumber(CUSTOMER))).toBe(true);
    expect(await policy.admits('whatsapp', [{ kind: 'lid', externalId: LID }])).toBe(true);
    expect(
      await policy.admits('whatsapp', [
        { kind: 'phone', externalId: CUSTOMER },
        { kind: 'lid', externalId: LID },
      ]),
    ).toBe(true);
  });

  it('refuses an excluded number, also with its LID, and a contact without any identity', async () => {
    const policy = answeringAll([EXCLUDED]);

    expect(await policy.admits('whatsapp', byNumber(EXCLUDED))).toBe(false);
    expect(
      await policy.admits('whatsapp', [
        { kind: 'lid', externalId: LID },
        { kind: 'phone', externalId: EXCLUDED },
      ]),
    ).toBe(false);
    // An erased customer has no identities (stage 6, part 4): nothing goes to it.
    expect(await policy.admits('whatsapp', [])).toBe(false);
    expect(await policy.listedNumbers('whatsapp', [])).toEqual([]);
  });

  it('sends to the numbers of a contact, or to the chat of its LID when it has no number', async () => {
    const policy = answeringAll([EXCLUDED]);

    expect(
      await policy.listedNumbers('whatsapp', [
        { kind: 'lid', externalId: LID },
        { kind: 'phone', externalId: CUSTOMER },
        { kind: 'phone', externalId: CUSTOMER },
      ]),
    ).toEqual([CUSTOMER]);
    expect(await policy.listedNumbers('whatsapp', [{ kind: 'lid', externalId: LID }])).toEqual([
      `${LID}@lid`,
    ]);
    expect(await policy.listedNumbers('whatsapp', byNumber(EXCLUDED))).toEqual([]);
  });

  it('tells which of several contacts it deals with, reading the settings once per key', async () => {
    let reads = 0;
    const policy = policyOver(() => {
      reads += 1;
      return Promise.resolve([
        { key: 'whatsapp.answerAll', value: true },
        { key: 'whatsapp.excludedNumbers', value: [EXCLUDED] },
      ]);
    });

    const listed = await policy.listedContacts(
      'whatsapp',
      new Map<string, ContactIdentity[]>([
        ['by number', byNumber(CUSTOMER)],
        ['by a LID alone', [{ kind: 'lid', externalId: LID }]],
        ['excluded', byNumber(EXCLUDED)],
        ['nothing known', []],
      ]),
    );

    expect([...listed]).toEqual(['by number', 'by a LID alone']);
    expect(reads).toBe(2);
  });

  it('reads the rule stored now for every check: switched off, only the allow-list counts', async () => {
    let answerAll = true;
    const policy = policyOver(() =>
      Promise.resolve([
        { key: 'whatsapp.answerAll', value: answerAll },
        { key: 'whatsapp.allowedNumbers', value: [EXCLUDED] },
        { key: 'whatsapp.excludedNumbers', value: [EXCLUDED] },
      ]),
    );
    expect(await policy.admits('whatsapp', byNumber(CUSTOMER))).toBe(true);
    expect(await policy.admits('whatsapp', byNumber(EXCLUDED))).toBe(false);

    answerAll = false;

    expect(await policy.admits('whatsapp', byNumber(CUSTOMER))).toBe(false);
    expect(await policy.admits('whatsapp', byNumber(EXCLUDED))).toBe(true);
    expect(await policy.rule('whatsapp')).toEqual({ kind: 'list', numbers: [EXCLUDED] });
  });

  it('takes «Отвечать всем» as on only when it is stored as true', async () => {
    // A stand-in of the settings that answers every key with a list (tests of earlier stages).
    const policy = new ContactPolicy({
      current: () => Promise.resolve([CUSTOMER]),
    } as unknown as SettingsService);

    expect(await policy.rule('whatsapp')).toEqual({ kind: 'list', numbers: [CUSTOMER] });
    expect(await policy.admits('whatsapp', byNumber(EXCLUDED))).toBe(false);
  });

  it('gives the webhook the same rule from the cache of the settings', async () => {
    let reads = 0;
    const policy = policyOver(() => {
      reads += 1;
      return Promise.resolve([
        { key: 'whatsapp.answerAll', value: true },
        { key: 'whatsapp.excludedNumbers', value: [EXCLUDED] },
      ]);
    });

    expect(await policy.cachedRule('whatsapp')).toEqual({ kind: 'all', excluded: [EXCLUDED] });
    expect(await policy.cachedRule('whatsapp')).toEqual({ kind: 'all', excluded: [EXCLUDED] });
    expect(reads).toBe(1);
  });
});

describe('the rule of contacts', () => {
  it('admits a number by the list, or unless excluded', () => {
    expect(ruleAdmitsNumber({ kind: 'list', numbers: [CUSTOMER] }, CUSTOMER)).toBe(true);
    expect(ruleAdmitsNumber({ kind: 'list', numbers: [CUSTOMER] }, EXCLUDED)).toBe(false);
    expect(ruleAdmitsNumber({ kind: 'all', excluded: [EXCLUDED] }, CUSTOMER)).toBe(true);
    expect(ruleAdmitsNumber({ kind: 'all', excluded: [EXCLUDED] }, EXCLUDED)).toBe(false);
  });

  it('has chats with a listed number, or answering all, and none with an empty list', () => {
    expect(ruleHasChats({ kind: 'list', numbers: [] })).toBe(false);
    expect(ruleHasChats({ kind: 'list', numbers: [CUSTOMER] })).toBe(true);
    expect(ruleHasChats({ kind: 'all', excluded: [] })).toBe(true);
  });

  it('never names a LID by the list, as before «Отвечать всем»', () => {
    const rule = { kind: 'list', numbers: [CUSTOMER] } as const;

    expect(ruleAdmits(rule, [{ kind: 'lid', externalId: LID }])).toBe(false);
    expect(
      ruleAddresses(rule, [
        { kind: 'lid', externalId: LID },
        { kind: 'phone', externalId: CUSTOMER },
      ]),
    ).toEqual([CUSTOMER]);
  });
});
```

Создайте `apps/api/src/channels/whatsapp/waha-lid-address.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { QueueService } from '../../queue/queue.module.js';
import type { WahaClient } from './waha-client.js';
import type { WahaEventReader } from './waha-events.js';
import { WahaGateway } from './waha-gateway.js';
import { chatIdOfAddress } from './waha-ids.js';
import type { WhatsAppContacts } from './whatsapp-contacts.js';

const LID = '123456789012345';

/** A customer known by its LID alone («Отвечать всем», stage 6, part 5): its chat is the LID's. */
describe('the chat of an address', () => {
  it('is <number>@c.us for a number, and the chat of a LID as it is', () => {
    expect(chatIdOfAddress('996555000111')).toBe('996555000111@c.us');
    expect(chatIdOfAddress(`${LID}@lid`)).toBe(`${LID}@lid`);
  });

  it('is where the gateway reads, types and sends to', async () => {
    const calls: [string, unknown][] = [];
    const client = new Proxy(
      {},
      {
        get:
          (_target, name: string) =>
          (...args: unknown[]) => {
            calls.push([name, args[0]]);
            return Promise.resolve(undefined);
          },
      },
    ) as WahaClient;
    const gateway = new WahaGateway(
      client,
      {} as WahaEventReader,
      {} as WhatsAppContacts,
      {} as QueueService,
    );
    const message = {
      messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
      externalId: '3EB0AABBCCDDEEFF0011',
      numbers: [`${LID}@lid`],
      text: 'Есть тур в Анталью',
    };

    await gateway.prepare(message, AbortSignal.timeout(5_000));
    await gateway.send(message, AbortSignal.timeout(5_000));

    expect(calls.map(([name, chat]) => [name, typeof chat === 'string' ? chat : 'text'])).toEqual([
      ['sendSeen', `${LID}@lid`],
      ['startTyping', `${LID}@lid`],
      ['stopTyping', `${LID}@lid`],
      ['sendText', 'text'],
      ['presence', 'offline'],
    ]);
    expect((calls[3]![1] as { chatId: string }).chatId).toBe(`${LID}@lid`);
  });
});
```

Создайте `apps/api/test/ai-turns-answer-all.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { loadConfig } from '../src/config/config.js';
import { type ContactIdentity, ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  type ChannelWatchRow,
  channelWatch,
  conversations,
  customers,
  whatsappContacts,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9962${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const lidOf = () => `77${String(Math.floor(Math.random() * 1e13)).padStart(13, '0')}`;
const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
};

/**
 * The turns of the AI while «Отвечать всем» is on (stage 6, part 5): whether the contact is
 * preexisting was decided before its conversation was made, so the turn waits for no mark of
 * `whatsapp_contacts`; a contact known by its LID alone gets "typing…" and the reply at its LID.
 */
describe('the turns of the AI answering all', () => {
  let pool: pg.Pool;
  let db: Db;
  let turns: AiTurns;
  let policy: ContactPolicy;
  const excluded: string[] = [];
  const created = new Set<string>();
  let watch: ChannelWatchRow | undefined;

  /** A conversation of the AI whose customer, named so, wrote a moment ago; its turn due now. */
  const due = async (identities: ContactIdentity[]) => {
    const at = new Date(Date.now() - 1_000);
    const outcome = await new ConversationsStore(pool, policy).recordInbound({
      channel: 'whatsapp',
      identities,
      externalId: `test-ai-turns-all-${randomUUID()}`,
      type: 'text',
      text: 'Нужен тур в Анталью',
      occurredAt: at,
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    await db
      .update(conversations)
      .set({ aiDueAt: new Date(Date.now() - 500), aiSeriesStartedAt: at })
      .where(eq(conversations.id, outcome.conversationId));
    return outcome.conversationId;
  };

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    policy = new ContactPolicy(
      new SettingsService(
        {
          load: () =>
            Promise.resolve([
              { key: 'whatsapp.answerAll', value: true },
              { key: 'whatsapp.excludedNumbers', value: excluded },
            ]),
        },
        { warn: () => undefined },
      ),
    );
    turns = new AiTurns(
      pool,
      policy,
      new QueueService(createBoss({ pool, role: 'web' })),
      new AiRunLog(db),
    );
    // What another file left of the watch of the channel (a restriction) must not hold the turns.
    [watch] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    excluded.length = 0;
    if (created.size === 0) return;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`,
    );
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    if (watch !== undefined) await db.insert(channelWatch).values(watch);
    await pool.end();
  });

  it('takes the turn of a new contact at once: no mark of whatsapp_contacts is waited for', async () => {
    const phone = numberOf();
    const conversationId = await due([{ kind: 'phone', externalId: phone }]);

    const outcome = await turns.take(conversationId, CONDITIONS);

    expect(outcome).toMatchObject({ kind: 'taken', turn: { numbers: [phone] } });
    expect(
      await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, phone)),
    ).toEqual([]);
  });

  it('shows "typing…" to a contact known by its LID alone at the chat of its LID', async () => {
    const lid = lidOf();
    const conversationId = await due([{ kind: 'lid', externalId: lid }]);

    const outcome = await turns.take(conversationId, CONDITIONS);

    expect(outcome).toMatchObject({ kind: 'taken', turn: { numbers: [`${lid}@lid`] } });
  });

  it('starts no turn for a number excluded after its conversation began', async () => {
    const phone = numberOf();
    const conversationId = await due([{ kind: 'phone', externalId: phone }]);
    excluded.push(phone);

    const outcome = await turns.take(conversationId, CONDITIONS);

    expect(outcome).toEqual({ kind: 'skipped', reason: 'not_listed' });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/conversations/contact-policy-answer-all.spec.ts apps/api/src/channels/whatsapp/waha-lid-address.spec.ts apps/api/test/ai-turns-answer-all.int-spec.ts`

Expected: FAIL — @@T2_FAIL@@

- [ ] **Step 3: Переименовать `ContactAllowList` в `ContactPolicy` во всех местах**

Run:

```bash
git mv apps/api/src/conversations/contact-allow-list.ts apps/api/src/conversations/contact-policy.ts
git mv apps/api/src/conversations/contact-allow-list.spec.ts apps/api/src/conversations/contact-policy.spec.ts
python3 - <<'PY'
import subprocess
from pathlib import Path

files = subprocess.run(
    ['git', 'grep', '-l', '-e', 'ContactAllowList', '-e', 'contact-allow-list', '--', 'apps/api'],
    check=True, capture_output=True, text=True,
).stdout.split()
for name in files:
    p = Path(name)
    text = p.read_text()
    text = text.replace('ContactAllowList', 'ContactPolicy').replace('contact-allow-list.js', 'contact-policy.js')
    if '/test/' not in name and not name.endswith('.spec.ts'):
        # The field of the code that held the allow-list holds the policy now.
        text = text.replace('private readonly allowList: ContactPolicy', 'private readonly policy: ContactPolicy')
        text = text.replace('this.allowList.', 'this.policy.')
    p.write_text(text)
left = subprocess.run(
    ['git', 'grep', '-n', '-e', 'ContactAllowList', '-e', 'contact-allow-list', '-e', 'this.allowList', '--', 'apps/api'],
    capture_output=True, text=True,
).stdout
if left:
    raise SystemExit(left)
print(f'{len(files)} files renamed')
PY
```

Expected: `@@T2_RENAMED@@ files renamed`.

- [ ] **Step 4: Правило контактов, адрес LID, ход AI**

Замените содержимое `apps/api/src/conversations/contact-policy.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import type { Db, Tx } from '../db/client.js';
import type { Channel, IdentityKind } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';

/** How a channel names a contact: `{ kind: 'phone', externalId: '996555123456' }`. */
export interface ContactIdentity {
  kind: IdentityKind;
  externalId: string;
}

/**
 * The rule of a channel's contacts, as the settings give it (stage 6, part 5): `list` — only the
 * numbers of `whatsapp.allowedNumbers` («Отвечать всем» off: the owner's personal number, stages
 * 3–6); `all` — every person's chat but the numbers of `whatsapp.excludedNumbers` («Отвечать всем»
 * on: the agency's working number).
 */
export type ContactRule =
  | { kind: 'list'; numbers: readonly string[] }
  | { kind: 'all'; excluded: readonly string[] };

/** Whether the rule has any chat at all: a list with a number in it, or «Отвечать всем». */
export function ruleHasChats(rule: ContactRule): boolean {
  return rule.kind === 'all' || rule.numbers.length > 0;
}

/** Whether a person's chat by this number is the platform's: listed, or not excluded. */
export function ruleAdmitsNumber(rule: ContactRule, number: string): boolean {
  return rule.kind === 'list' ? rule.numbers.includes(number) : !rule.excluded.includes(number);
}

/**
 * Where a message to the contact may go, in the order given, once each; none — the contact is
 * refused. The list: its numbers that are listed — never a LID (the channel resolves the LIDs of
 * the listed numbers itself and names both). «Отвечать всем»: its numbers, none of them excluded
 * (one excluded number refuses the contact), or — for a contact known by its LID alone (spec,
 * section 8: a customer without a number) — the chat of its LID as WhatsApp names it (`<lid>@lid`).
 * A contact without any identity has nowhere to go under either rule: an erased customer has none
 * (stage 6, part 4).
 */
export function ruleAddresses(rule: ContactRule, identities: readonly ContactIdentity[]): string[] {
  const numbers = [
    ...new Set(
      identities
        .filter((identity) => identity.kind === 'phone')
        .map((identity) => identity.externalId),
    ),
  ];
  if (rule.kind === 'list') return numbers.filter((number) => rule.numbers.includes(number));
  if (numbers.some((number) => rule.excluded.includes(number))) return [];
  if (numbers.length > 0) return numbers;
  return [
    ...new Set(
      identities
        .filter((identity) => identity.kind === 'lid')
        .map((identity) => `${identity.externalId}@lid`),
    ),
  ];
}

/** Whether the platform deals with the contact at all: it has somewhere to go (ruleAddresses). */
export function ruleAdmits(rule: ContactRule, identities: readonly ContactIdentity[]): boolean {
  return ruleAddresses(rule, identities).length > 0;
}

/**
 * Which contacts the platform deals with at all — one rule in one place (stage 6, part 5; before,
 * the allow-list of stage 3, `ContactAllowList`): ContactRule. Every place that stores, queues,
 * fetches, transcribes, describes, answers or sends anything of a contact asks it.
 *
 * The rule is the one stored now (SettingsService.current), read for every check: a number taken
 * off the list, an exception added or «Отвечать всем» switched off gets nothing more from the next
 * check on, in every process (stage 3, part 3). A database that cannot be read is an error, never
 * the rule read before: the caller writes and sends nothing, and its job is retried. A caller inside
 * a transaction passes it (`executor`): the rule is read through it, not through a second
 * connection of the pool. «Отвечать всем» is on only when it is stored as `true`.
 *
 * The webhook alone reads the rule from the cache of the settings (`cachedRule`, within the cache
 * period of SettingsService): it answers WAHA at once and must not ask the database per event; the
 * worker checks every event it stores again by the rule stored now.
 */
@Injectable()
export class ContactPolicy {
  constructor(private readonly settings: SettingsService) {}

  /** The rule of the channel as it is stored now. */
  async rule(channel: Channel, executor?: Db | Tx): Promise<ContactRule> {
    switch (channel) {
      case 'whatsapp':
        return (await this.settings.current('whatsapp.answerAll', executor)) === true
          ? {
              kind: 'all',
              excluded: await this.settings.current('whatsapp.excludedNumbers', executor),
            }
          : {
              kind: 'list',
              numbers: await this.settings.current('whatsapp.allowedNumbers', executor),
            };
    }
  }

  /** The rule of the channel as the cache of the settings has it: for the webhook only. */
  async cachedRule(channel: Channel): Promise<ContactRule> {
    switch (channel) {
      case 'whatsapp':
        return (await this.settings.get('whatsapp.answerAll')) === true
          ? { kind: 'all', excluded: await this.settings.get('whatsapp.excludedNumbers') }
          : { kind: 'list', numbers: await this.settings.get('whatsapp.allowedNumbers') };
    }
  }

  /** True when the channel may store, queue and answer anything of this contact. */
  async admits(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<boolean> {
    return ruleAdmits(await this.rule(channel, executor), identities);
  }

  /**
   * Where a message to the contact may go (ruleAddresses): its numbers the rule admits — a
   * customer may have another number, not listed — or the chat of its LID for a contact known by
   * its LID alone while «Отвечать всем» is on. None: the contact is refused.
   */
  async listedNumbers(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<string[]> {
    return ruleAddresses(await this.rule(channel, executor), identities);
  }

  /**
   * Which of several contacts the platform deals with, the rule read once: the keys of `contacts`
   * (the ids of customers, say) it admits. The «Диалоги» section tells by it whether a reply can go
   * to a conversation (stage 3, part 7: one rule, one place).
   */
  async listedContacts<K>(
    channel: Channel,
    contacts: ReadonlyMap<K, readonly ContactIdentity[]>,
    executor?: Db | Tx,
  ): Promise<Set<K>> {
    const rule = await this.rule(channel, executor);
    return new Set(
      [...contacts].filter(([, identities]) => ruleAdmits(rule, identities)).map(([key]) => key),
    );
  }
}
```

Затем правка скриптом:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/channels/whatsapp/waha-ids.ts', [
    (
        """/** WhatsApp's own id of a message: letters and digits (`3EB0C431C2E4D5F6A7B8`). */
""",
        """/**
 * The chat a message goes to, by where the contact's rule sends it (ContactPolicy.listedNumbers):
 * a number's chat is `<number>@c.us`; the chat of a LID (`<lid>@lid`: a customer known by its LID
 * alone while «Отвечать всем» is on, stage 6 part 5) is itself.
 */
export function chatIdOfAddress(address: string): string {
  return /^\\d{1,20}@lid$/.test(address) ? address : `${address}@c.us`;
}

/** WhatsApp's own id of a message: letters and digits (`3EB0C431C2E4D5F6A7B8`). */
""",
    ),
])
edit('apps/api/src/channels/whatsapp/waha-gateway.ts', [
    (
        "import { canonicalMessageId, chatIdOf } from './waha-ids.js';\n",
        "import { canonicalMessageId, chatIdOf, chatIdOfAddress } from './waha-ids.js';\n",
    ),
    (
        """ * Only to the first listed number of the customer, as `<number>@c.us`; a reply that answers a
""",
        """ * Only to the first address the contact's rule gives (ContactPolicy.listedNumbers): a number as
 * `<number>@c.us`, or the chat of a LID as it is (chatIdOfAddress); a reply that answers a
""",
    ),
    (
        """/** The chat a reply goes to: the first listed number of the customer. */
function chatOf(message: Pick<OutgoingMessage, 'numbers'>): string {
  const [number] = message.numbers;
  if (number === undefined) throw new ChannelSendError('the message has no number to go to', false);
  return `${number}@c.us`;
}
""",
        """/** The chat a reply goes to: the first address of the customer (chatIdOfAddress). */
function chatOf(message: Pick<OutgoingMessage, 'numbers'>): string {
  const [number] = message.numbers;
  if (number === undefined) throw new ChannelSendError('the message has no number to go to', false);
  return chatIdOfAddress(number);
}
""",
    ),
])
edit('apps/api/src/channels/channel-gateway.ts', [
    (
        """  /**
   * The customer's numbers that are on the allow-list, at least one — never another of the
   * customer's ids (stage 3, part 3): the gateway sends to the first.
   */
  numbers: readonly string[];
""",
        """  /**
   * Where the message may go, by the contact's rule (ContactPolicy.listedNumbers), at least one:
   * the customer's numbers the rule admits — never another of the customer's ids (stage 3, part 3)
   * — or, for a customer known by its LID alone while «Отвечать всем» is on, the chat of that LID
   * (`<lid>@lid`, stage 6, part 5). The gateway sends to the first.
   */
  numbers: readonly string[];
""",
    ),
    (
        """ * error or a log line may give — and the customer's numbers that are on the allow-list, at least
 * one: the gateway shows it to the first, as a reply goes.
""",
        """ * error or a log line may give — and where a reply may go (OutgoingMessage.numbers), at least
 * one: the gateway shows it to the first, as a reply goes.
""",
    ),
])
edit('apps/api/src/channels/message-edits.ts', [
    (
        "import type { WahaClient } from './whatsapp/waha-client.js';\n",
        "import type { WahaClient } from './whatsapp/waha-client.js';\nimport { chatIdOfAddress } from './whatsapp/waha-ids.js';\n",
    ),
    (
        """      const chatId = `${number}@c.us`;
""",
        """      const chatId = chatIdOfAddress(number);
""",
    ),
])
edit('apps/api/src/ai/ai-turns.ts', [
    (
        "import { ContactPolicy } from '../conversations/contact-policy.js';\n",
        "import { ContactPolicy, ruleAddresses } from '../conversations/contact-policy.js';\n",
    ),
    (
        """  /** The customer's numbers on the allow-list: whom "typing…" is shown to. */
  numbers: readonly string[];
""",
        """  /** Where the reply may go (ContactPolicy.listedNumbers): whom "typing…" is shown to. */
  numbers: readonly string[];
""",
    ),
    (
        """    // Through this transaction: not a second connection of the pool while this one is held.
    const numbers = await this.policy.listedNumbers(conversation.channel, identities, tx);
    if (numbers.length === 0) return { kind: 'skip', reason: 'not_listed' };
""",
        """    // Through this transaction: not a second connection of the pool while this one is held.
    const rule = await this.policy.rule(conversation.channel, tx);
    const numbers = ruleAddresses(rule, identities);
    if (numbers.length === 0) return { kind: 'skip', reason: 'not_listed' };
""",
    ),
    (
        """    if (conversation.channel === 'whatsapp') {
      const contacts = await tx
        .select({ preexisting: whatsappContacts.preexisting })
        .from(whatsappContacts)
        .where(inArray(whatsappContacts.number, numbers));
      // A manager gave the conversation to the AI (or it began as a manager's): theirs to decide.
      const handedByManager = conversation.preexisting || conversation.modeChangedAt !== null;
      if (!handedByManager && contacts.some((contact) => contact.preexisting === true)) {
        return { kind: 'skip', reason: 'preexisting' };
      }
      if (
        !handedByManager &&
        (contacts.length < numbers.length ||
          contacts.some((contact) => contact.preexisting === null))
      ) {
        return { kind: 'later', at: until(UNCHECKED_WAIT_MS), reason: 'unchecked' };
      }
""",
        """    // While «Отвечать всем» is on (stage 6, part 5) whether the contact is preexisting was asked
    // when its first message came, before its conversation was made: a preexisting one began as a
    // manager's. The marks of `whatsapp_contacts` are those of the allowed numbers only.
    if (conversation.channel === 'whatsapp' && rule.kind === 'list') {
      const contacts = await tx
        .select({ preexisting: whatsappContacts.preexisting })
        .from(whatsappContacts)
        .where(inArray(whatsappContacts.number, numbers));
      // A manager gave the conversation to the AI (or it began as a manager's): theirs to decide.
      const handedByManager = conversation.preexisting || conversation.modeChangedAt !== null;
      if (!handedByManager && contacts.some((contact) => contact.preexisting === true)) {
        return { kind: 'skip', reason: 'preexisting' };
      }
      if (
        !handedByManager &&
        (contacts.length < numbers.length ||
          contacts.some((contact) => contact.preexisting === null))
      ) {
        return { kind: 'later', at: until(UNCHECKED_WAIT_MS), reason: 'unchecked' };
      }
    }
    if (conversation.channel === 'whatsapp') {
""",
    ),
])
print('policy wired')
PY
```

Expected: `policy wired`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/conversations/contact-policy-answer-all.spec.ts apps/api/src/conversations/contact-policy.spec.ts apps/api/src/channels/whatsapp/waha-lid-address.spec.ts apps/api/src/channels/whatsapp/waha-gateway.spec.ts apps/api/test/ai-turns-answer-all.int-spec.ts apps/api/test/ai-turns.int-spec.ts`

Expected: PASS — @@T2_PASS@@

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; @@T2_CHECK@@

- [ ] **Step 7: Коммит**

```bash
git add -A apps/api
git commit -m "refactor(conversations): ContactPolicy — one rule of the contacts in every place: the allowed numbers while «Отвечать всем» is off (as before), every chat but the exceptions while on, a contact known by its LID alone answered at its LID

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Приём webhook по правилу — исключения отбрасываются, LID без номера принимается

Webhook (роль web) решает по правилу из кеша настроек (`ContactPolicy.cachedRule`, тот же кеш, что и раньше у списка): при выключенном «Отвечать всем» — ровно как до части (`not-listed`, `unknown-lid`); при включённом — принимается личный чат любого номера, кроме исключений (новая причина отброса `excluded` — только счётчик, ни номера, ни события в базе), а чат по LID, которого никто ещё не сопоставил с номером, принимается: номер у WAHA спросит worker при чтении события (задача 4) и отбросит его, если номер окажется исключением. Группы, статусы, каналы, рассылки, свой чат аккаунта и чаты неизвестной формы отбрасываются всегда. Клиент WAHA получает запрос номера по LID (`GET /api/default/lids/<lid>@lid`) — для задачи 4.

**Files:**
- Create: `apps/api/src/channels/whatsapp/waha-intake-answer-all.spec.ts`, `apps/api/src/channels/whatsapp/waha-client-lid-number.spec.ts`
- Modify (скриптом): `apps/api/src/channels/channel-intake.ts`, `apps/api/src/channels/whatsapp/waha-intake.ts`, `apps/api/src/channels/whatsapp/waha-client.ts`

**Interfaces:**
- Produces: причина отброса `excluded` (`DROP_REASONS`); `WahaClient.numberOfLid(lid, signal): Promise<string | null>`.
- Consumes: `ContactPolicy.cachedRule`, `ruleAdmitsNumber` (задача 2).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/channels/whatsapp/waha-intake-answer-all.spec.ts`:

```ts
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { Reception } from '../channel-intake.js';
import { LidDirectory } from './lid-directory.js';
import { WahaIntake } from './waha-intake.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';
const CUSTOMER = '996555000333';
const EXCLUDED = '996555000444';
/** The LID WAHA gave for EXCLUDED (whatsapp.contacts resolves the exceptions' LIDs). */
const EXCLUDED_LID = '323456789012345';
/** A LID nobody resolved yet. */
const NEW_LID = '423456789012345';
const OWNER = '996700000001';
const OWNER_LID = '100000000000009';
const NOW = Date.now();

/** An intake answering all but `excluded`; how many times it read the settings. */
function intakeAnsweringAll(excluded: string[], answerAll: unknown = true) {
  const source = {
    reads: 0,
    load() {
      source.reads += 1;
      return Promise.resolve([
        { key: 'whatsapp.answerAll', value: answerAll },
        { key: 'whatsapp.excludedNumbers', value: excluded },
        { key: 'whatsapp.allowedNumbers', value: [EXCLUDED] },
      ]);
    },
  };
  const config = loadConfig({
    DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
    WAHA_WEBHOOK_HMAC_KEY: KEY,
  });
  const lids = {
    lids: () =>
      Promise.resolve(
        new Map([
          [EXCLUDED_LID, EXCLUDED],
          [OWNER_LID, OWNER],
        ]),
      ),
  };
  const intake = new WahaIntake(
    config,
    new SettingsService(source, { warn: () => undefined }),
    new LidDirectory(lids),
  );
  return { intake, source };
}

function delivery(body: string) {
  const bytes = Buffer.from(body);
  const headers: Record<string, string> = {
    'x-webhook-hmac': createHmac('sha512', KEY).update(bytes).digest('hex'),
    'x-webhook-hmac-algorithm': 'sha512',
  };
  return { body: bytes, header: (name: string) => headers[name] };
}

function event(name: string, payload: Record<string, unknown>) {
  return JSON.stringify({
    id: 'evt_01K8TESTANSWERALL000000000',
    timestamp: NOW,
    session: 'default',
    metadata: {},
    engine: 'GOWS',
    event: name,
    payload,
    me: { id: `${OWNER}@c.us`, lid: `${OWNER_LID}@lid`, pushName: 'Owner' },
    environment: { version: '2026.9.2', engine: 'GOWS', tier: 'CORE' },
  });
}

const incoming = (from: string) => ({
  id: `false_${from}_3EB0C431C2E4D5F6A7B8`,
  timestamp: 1_760_000_000,
  from,
  to: `${OWNER}@c.us`,
  fromMe: false,
  body: 'Здравствуйте',
  hasMedia: false,
});
const outgoing = (to: string) => ({
  id: `true_${to}_3EB0AABBCCDDEEFF0011`,
  timestamp: 1_760_000_000,
  from: `${OWNER}@c.us`,
  to,
  fromMe: true,
  source: 'app',
  body: 'Добрый день',
});

const droppedAs = (event: string, reason: string): Reception => ({
  outcome: 'dropped',
  event,
  reason: reason as never,
});

/** The webhook while «Отвечать всем» is on (stage 6, part 5). */
describe('the WAHA intake answering all', () => {
  it('admits a person of any number, either way, whatever the allow-list says', async () => {
    const { intake } = intakeAnsweringAll([EXCLUDED]);

    for (const name of ['message.any', 'message.ack', 'message.edited', 'message.reaction']) {
      for (const message of [incoming(`${CUSTOMER}@c.us`), outgoing(`${CUSTOMER}@c.us`)]) {
        expect((await intake.receive(delivery(event(name, message)))).outcome).toBe('admitted');
      }
    }
  });

  it.each(['message.any', 'message.ack', 'message.edited', 'message.reaction'])(
    'drops %s of an excluded number as `excluded`, by its number or its known LID',
    async (name) => {
      const { intake } = intakeAnsweringAll([EXCLUDED]);

      for (const chat of [`${EXCLUDED}@c.us`, `${EXCLUDED}@s.whatsapp.net`, `${EXCLUDED_LID}@lid`]) {
        expect(await intake.receive(delivery(event(name, incoming(chat))))).toEqual(
          droppedAs(name, 'excluded'),
        );
        expect(await intake.receive(delivery(event(name, outgoing(chat))))).toEqual(
          droppedAs(name, 'excluded'),
        );
      }
    },
  );

  it('admits a LID nobody resolved yet: the worker asks WAHA for its number', async () => {
    const { intake } = intakeAnsweringAll([EXCLUDED]);

    expect(
      (await intake.receive(delivery(event('message.any', incoming(`${NEW_LID}@lid`))))).outcome,
    ).toBe('admitted');
  });

  it.each([
    ['a group', '120363012345678901@g.us', 'group'],
    ['the statuses', 'status@broadcast', 'status'],
    ['a channel', '120363012345678901@newsletter', 'newsletter'],
    ['a broadcast list', '1600000000@broadcast', 'broadcast'],
    ['a chat id of an unknown form', `${CUSTOMER}@example`, 'unknown-chat'],
    ['the account itself', `${OWNER}@c.us`, 'own-chat'],
    ['the LID of the account itself', `${OWNER_LID}@lid`, 'own-chat'],
  ])('still drops a message of %s', async (_name, chat, reason) => {
    const { intake } = intakeAnsweringAll([]);

    expect(await intake.receive(delivery(event('message.any', incoming(chat))))).toEqual(
      droppedAs('message.any', reason),
    );
  });

  it('reads the rule from the cache of the settings, once for many events', async () => {
    const { intake, source } = intakeAnsweringAll([EXCLUDED]);

    for (const chat of [`${CUSTOMER}@c.us`, `${EXCLUDED}@c.us`, `${NEW_LID}@lid`]) {
      await intake.receive(delivery(event('message.any', incoming(chat))));
    }

    expect(source.reads).toBe(1);
  });

  it('keeps the allow-list while «Отвечать всем» is not stored as true', async () => {
    const { intake } = intakeAnsweringAll([EXCLUDED], 'yes');

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${CUSTOMER}@c.us`)))),
    ).toEqual(droppedAs('message.any', 'not-listed'));
    expect(
      await intake.receive(delivery(event('message.any', incoming(`${NEW_LID}@lid`)))),
    ).toEqual(droppedAs('message.any', 'unknown-lid'));
    expect(
      (await intake.receive(delivery(event('message.any', incoming(`${EXCLUDED}@c.us`))))).outcome,
    ).toBe('admitted');
  });
});
```

Создайте `apps/api/src/channels/whatsapp/waha-client-lid-number.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WahaClient } from './waha-client.js';

const BASE = 'http://waha:3000';
const LID = '123456789012345';
const signal = AbortSignal.timeout(5_000);

/** WAHA as a function of the order of its answers, recording the addresses asked. */
function fakeWaha(answers: Response[]) {
  const urls: string[] = [];
  const fetchStub = (async (input: string | URL | Request) => {
    urls.push(input instanceof Request ? input.url : input.toString());
    return answers.shift()!;
  }) as typeof fetch;
  const client = new WahaClient({
    baseUrl: BASE,
    apiKey: new Secret('test-waha-api-key-0123456789abcdef01234'),
    fetch: fetchStub,
  });
  return { client, urls };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The number of a LID (stage 6, part 5: a customer «Отвечать всем» admits by a LID alone). */
describe('the number of a LID', () => {
  it('is the number WAHA gives for it, or none when WAHA knows none', async () => {
    const { client, urls } = fakeWaha([
      json({ lid: `${LID}@lid`, pn: '996555000111@c.us' }),
      json({ lid: `${LID}@lid`, pn: null }),
      json({}, 404),
      json({ lid: `${LID}@lid`, pn: '120363012345678901@g.us' }),
    ]);

    expect(await client.numberOfLid(LID, signal)).toBe('996555000111');
    expect(await client.numberOfLid(LID, signal)).toBeNull();
    expect(await client.numberOfLid(LID, signal)).toBeNull();
    // Anything but a person's number is none.
    expect(await client.numberOfLid(LID, signal)).toBeNull();
    expect(urls[0]).toBe(`${BASE}/api/default/lids/${LID}%40lid`);
  });

  it('fails without the LID in its message when WAHA does not answer', async () => {
    const { client } = fakeWaha([json({ message: `no ${LID}` }, 500)]);

    await expect(client.numberOfLid(LID, signal)).rejects.toThrow(
      'WAHA could not find the number of a LID: HTTP 500',
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/channels/whatsapp/waha-intake-answer-all.spec.ts apps/api/src/channels/whatsapp/waha-client-lid-number.spec.ts`

Expected: FAIL — @@T3_FAIL@@

- [ ] **Step 3: Причина `excluded`, приём по правилу, номер LID у WAHA**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/channels/channel-intake.ts', [
    (
        """  /** A person's chat by a LID that is not one of a listed number. */
  'unknown-lid',
""",
        """  /** A person's chat by a LID that is not one of a listed number. */
  'unknown-lid',
  /** A person's chat whose number is an exception of «Отвечать всем» (stage 6, part 5). */
  'excluded',
""",
    ),
    (
        """ * kept at all — before anything is written, and without a call outside the process: the allow-list
 * comes from the settings' cache. The rest of the channel (what an event means, sending, files) is
 * its ChannelGateway, in the worker.
""",
        """ * kept at all — before anything is written, and without a call outside the process: the rule of
 * the contacts (ContactPolicy.cachedRule) comes from the settings' cache. The rest of the channel
 * (what an event means, sending, files) is its ChannelGateway, in the worker.
""",
    ),
])
edit('apps/api/src/channels/whatsapp/waha-intake.ts', [
    (
        "import type { AppConfig } from '../../config/config.js';\nimport { InjectConfig } from '../../config/config.module.js';\n",
        "import type { AppConfig } from '../../config/config.js';\nimport { InjectConfig } from '../../config/config.module.js';\nimport { ContactPolicy, ruleAdmitsNumber } from '../../conversations/contact-policy.js';\n",
    ),
    (
        """ * The WhatsApp webhook as WAHA delivers it: the signature over the body as it came, the envelope,
 * and the chat — which must be a person whose number is on the allow-list (`whatsapp.allowedNumbers`)
 * for anything of the event to be kept. Everything else — the owner's other chats, groups,
 * statuses, channels, broadcast lists, and their receipts, edits, deletions and reactions — is
 * dropped here and only counted (stage 3, the owner's decision 3). The session's own configuration
 * filters statuses, groups, channels and broadcasts too (part 3); this check does not rely on it.
""",
        """ * The WhatsApp webhook as WAHA delivers it: the signature over the body as it came, the envelope,
 * and the chat — which must be a person the rule of the contacts admits (ContactPolicy, from the
 * settings' cache) for anything of the event to be kept: while «Отвечать всем» is off, a number on
 * the allow-list (`whatsapp.allowedNumbers`); while it is on (stage 6, part 5), any number but the
 * exceptions (`whatsapp.excludedNumbers`, dropped as `excluded`). Everything else — the owner's
 * other chats while the list is in force, groups, statuses, channels, broadcast lists, and their
 * receipts, edits, deletions and reactions — is dropped here and only counted (stage 3, the owner's
 * decision 3; groups never, 2026-10-12). The session's own configuration filters statuses, groups,
 * channels and broadcasts too (part 3); this check does not rely on it.
""",
    ),
    (
        """ * A chat by LID is admitted when it is the LID WAHA gave for a listed number (LidDirectory: the
 * worker resolves them, `whatsapp.contacts`) and that number is still on the list; a LID nobody
 * resolved is never admitted (closed by default). The session's status has no chat: it is kept
""",
        """ * A chat by LID is admitted when it is the LID WAHA gave for a listed number (LidDirectory: the
 * worker resolves them, `whatsapp.contacts`) and that number is still on the list; a LID nobody
 * resolved is never admitted while the list is in force (closed by default). While «Отвечать всем»
 * is on, the LID of an exception is dropped (the worker resolves the exceptions' LIDs the same
 * way), and a LID nobody resolved is admitted: the worker asks WAHA for its number when it reads
 * the event and drops the chat of an exception then (WahaEventReader). The session's status has no
 * chat: it is kept
""",
    ),
    (
        """export class WahaIntake implements ChannelIntake {
  readonly channel = 'whatsapp' as const;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly lids: LidDirectory,
    @Optional() @Inject(EventShapes) private readonly shapes?: EventShapes,
  ) {}
""",
        """export class WahaIntake implements ChannelIntake {
  readonly channel = 'whatsapp' as const;
  readonly #policy: ContactPolicy;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    settings: SettingsService,
    private readonly lids: LidDirectory,
    @Optional() @Inject(EventShapes) private readonly shapes?: EventShapes,
  ) {
    this.#policy = new ContactPolicy(settings);
  }
""",
    ),
    (
        """      case 'lid': {
        const resolved = await this.lids.numberOf(chat.lid);
        if (resolved === undefined) return dropped(label, 'unknown-lid');
        number = resolved;
        break;
      }
""",
        """      case 'lid': {
        const resolved = await this.lids.numberOf(chat.lid);
        if (resolved === undefined) {
          // «Отвечать всем»: a LID nobody resolved yet may be anyone's — the worker asks WAHA.
          if ((await this.#policy.cachedRule('whatsapp')).kind === 'all') {
            return admitted({ ...envelope.data, id, event });
          }
          return dropped(label, 'unknown-lid');
        }
        number = resolved;
        break;
      }
""",
    ),
    (
        """    const allowed = await this.settings.get('whatsapp.allowedNumbers');
    if (!allowed.includes(number)) return dropped(label, 'not-listed');
    return admitted({ ...envelope.data, id, event });
""",
        """    const rule = await this.#policy.cachedRule('whatsapp');
    if (!ruleAdmitsNumber(rule, number)) {
      return dropped(label, rule.kind === 'all' ? 'excluded' : 'not-listed');
    }
    return admitted({ ...envelope.data, id, event });
""",
    ),
])
edit('apps/api/src/channels/whatsapp/waha-client.ts', [
    (
        "import { WAHA_SESSION } from './waha-intake.js';\n",
        "import { chatOf } from './waha-ids.js';\nimport { WAHA_SESSION } from './waha-intake.js';\n",
    ),
    (
        """  /**
   * Whether the chat (`<number>@c.us`, or `<lid>@lid`: GOWS stores some 1:1 chats under the LID)
""",
        """  /**
   * The number WAHA knows for a LID (`GET /api/{session}/lids/{lid}@lid`), or null when it knows
   * none, or gives anything but a person's number (stage 6, part 5: a customer «Отвечать всем»
   * admits by a LID nobody resolved yet).
   */
  async numberOfLid(lid: string, signal: AbortSignal): Promise<string | null> {
    const answer = await this.#json('find the number of a LID', LidSchema, {
      path: ['api', WAHA_SESSION, 'lids', `${lid}@lid`],
      signal,
      notFound: 'null',
    });
    const pn = answer?.pn ?? undefined;
    const chat = pn === undefined ? undefined : chatOf(pn);
    return chat?.kind === 'phone' ? chat.number : null;
  }

  /**
   * Whether the chat (`<number>@c.us`, or `<lid>@lid`: GOWS stores some 1:1 chats under the LID)
""",
    ),
])
print('intake follows the rule')
PY
```

Expected: `intake follows the rule`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/channels/whatsapp/waha-intake-answer-all.spec.ts apps/api/src/channels/whatsapp/waha-client-lid-number.spec.ts apps/api/src/channels/whatsapp/waha-intake.spec.ts apps/api/src/channels/whatsapp/waha-client.spec.ts`

Expected: PASS — @@T3_PASS@@

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; @@T3_CHECK@@

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/channel-intake.ts apps/api/src/channels/whatsapp/waha-intake.ts apps/api/src/channels/whatsapp/waha-client.ts apps/api/src/channels/whatsapp/waha-intake-answer-all.spec.ts apps/api/src/channels/whatsapp/waha-client-lid-number.spec.ts
git commit -m "feat(whatsapp): the webhook follows the rule of the contacts — while «Отвечать всем» is on any person's chat but the exceptions (counted as excluded), a LID nobody resolved left to the worker; the number of a LID from WAHA

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Чтение события при «Отвечать всем» — новый контакт, `preexisting`, LID без номера, исключение не хранится

Worker читает принятое событие по правилу, сохранённому сейчас. При выключенном «Отвечать всем» — ровно как до части (`whatsapp_contacts`, списочные номера). При включённом (`WhatsAppNewContacts`): чат по номеру — этот номер; чат по LID — номер из `whatsapp_contacts` (LID исключений), из идентификаторов уже известного клиента или, для сообщения, — у WAHA (`numberOfLid`, ≤ 3 с; не ответил или не знает — клиент только по LID). Номер-исключение — событие отбрасывается (`excluded`) и **удаляется** из `channel_events`: чат исключения не хранится вовсе, даже если webhook не мог его узнать. Первое сообщение нового контакта (ни у одного клиента нет его идентификаторов) — один вопрос WAHA, было ли сообщение до подключения (`hasMessageBefore` по чатам номера и LID, ≤ 3 с на все): было — `preexisting`, диалог создаётся `human`; WAHA не ответил — тоже `preexisting` (лучше менеджер, чем бот старому клиенту). История до подключения отбрасывается раньше вопроса. `whatsapp_contacts` при этом не пишется: там остаются только номера настроек. Журнал — id события и «да/нет», без номера.

**Files:**
- Create: `apps/api/src/channels/whatsapp/whatsapp-new-contacts.ts`, `apps/api/test/answer-all-reading.int-spec.ts`
- Modify (скриптом): `apps/api/src/channels/whatsapp/waha-events.ts`, `apps/api/src/channels/channel-event-processor.ts`, `apps/api/src/channels/channel-gateway.ts`, `apps/api/src/channels/channels-worker.module.ts`

**Interfaces:**
- Produces: `WhatsAppNewContacts` (`rule()`, `contactOf(chat, excluded, resolve)`, `preexisting(identities, connectedAt, eventId)`), `NEW_CONTACT_TIMEOUT_MS = 3_000`; причина `dropped` `excluded` у `ChannelUpdate`; `WahaEventReader` принимает `WhatsAppNewContacts` необязательным вторым аргументом (без него — правило списка, как в прежних тестах).
- Consumes: `WahaClient.numberOfLid` (задача 3), `ContactPolicy.rule` (задача 2).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/answer-all-reading.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, or } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WahaGateway } from '../src/channels/whatsapp/waha-gateway.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppNewContacts } from '../src/channels/whatsapp/whatsapp-new-contacts.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { envelope, messageAck, messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers and LIDs of this file: tests of other files never use them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9963${tail()}`;
const lidOf = () => `66${tail()}${tail()}`.slice(0, 15);

/** An event as the webhook stored it: the envelope without `me` and `environment`. */
function stored(event: Record<string, unknown> & { event: string }) {
  const kept: Record<string, unknown> = { ...event };
  delete kept['me'];
  delete kept['environment'];
  return { id: randomUUID(), event: event.event, payload: kept };
}

/** WAHA as a new contact makes the worker ask it: the number of a LID, and the history of a chat. */
function fakeWaha(
  options: { numbers?: Map<string, string>; history?: Set<string>; down?: boolean } = {},
) {
  const asked: string[] = [];
  const client = {
    numberOfLid: (lid: string) => {
      asked.push(`number ${lid}`);
      if (options.down === true) return Promise.reject(new Error(`fetch failed ${lid}`));
      return Promise.resolve(options.numbers?.get(lid) ?? null);
    },
    hasMessageBefore: (chatId: string) => {
      asked.push(`history ${chatId}`);
      if (options.down === true) return Promise.reject(new Error(`fetch failed ${chatId}`));
      return Promise.resolve(options.history?.has(chatId) ?? false);
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

/**
 * The worker's reading of the events while «Отвечать всем» is on (stage 6, part 5): whom a chat
 * belongs to, whether a new contact is preexisting, and the chat of an exception kept nowhere.
 */
describe('reading the events of WhatsApp answering all', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  let queue: QueueService;
  let settings: SettingsService;
  let store: ConversationsStore;
  let answerAll = true;
  let excluded: string[] = [];
  /** The numbers and the LIDs a test used: their customers go after it. */
  const used: string[] = [];
  const events: string[] = [];
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const readerOf = (client: WahaClient) =>
    new WahaEventReader(contacts, new WhatsAppNewContacts(db, client, contacts, settings, logger));
  const number = () => {
    const created = numberOf();
    used.push(created);
    return created;
  };
  const lid = () => {
    const created = lidOf();
    used.push(created);
    return created;
  };
  /** The one update of a message the customer wrote in `chat` now. */
  const readMessage = async (reader: WahaEventReader, chat: string) => {
    const updates = await reader.read(
      stored(envelope('message.any', wamessage({ chat, body: 'Здравствуйте' }))),
    );
    expect(updates).toHaveLength(1);
    return updates[0]!;
  };

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    settings = new SettingsService(
      {
        load: () =>
          Promise.resolve([
            { key: 'whatsapp.answerAll', value: answerAll },
            { key: 'whatsapp.excludedNumbers', value: excluded },
            { key: 'whatsapp.allowedNumbers', value: [] },
          ]),
      },
      { warn: () => undefined },
    );
    store = new ConversationsStore(pool, new ContactPolicy(settings));
  });

  // The account was connected long ago.
  beforeEach(async () => {
    await contacts.markConnected(new Date('2020-01-01T00:00:00Z'));
  });

  afterEach(async () => {
    if (events.length > 0) {
      await db.delete(channelEvents).where(inArray(channelEvents.id, events));
      events.length = 0;
    }
    if (used.length > 0) {
      const owners = (
        await db
          .select({ id: customerIdentities.customerId })
          .from(customerIdentities)
          .where(inArray(customerIdentities.externalId, used))
      ).map((row) => row.id);
      if (owners.length > 0) {
        await db.delete(conversations).where(inArray(conversations.customerId, owners));
        await db.delete(customers).where(inArray(customers.id, owners));
      }
      used.length = 0;
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    answerAll = true;
    excluded = [];
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('asks once whether a new contact wrote before the connection, and keeps nothing of it in whatsapp_contacts', async () => {
    const phone = number();
    const waha = fakeWaha();

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);

    expect(update).toMatchObject({
      kind: 'inbound',
      message: { identities: [{ kind: 'phone', externalId: phone }] },
    });
    expect(update.kind === 'inbound' && update.message.preexisting).toBeFalsy();
    expect(waha.asked).toEqual([`history ${phone}@c.us`]);
    expect(lines).toContainEqual({
      message: 'whatsapp new contact checked',
      fields: { eventId: expect.any(String), preexisting: false },
    });
    expect(await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, phone))).toEqual(
      [],
    );
  });

  it('gives a contact that wrote before the connection to a manager', async () => {
    const phone = number();
    const waha = fakeWaha({ history: new Set([`${phone}@c.us`]) });

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);
    if (update.kind !== 'inbound') throw new Error(`read as ${update.kind}`);
    expect(update.message.preexisting).toBe(true);
    const outcome = await store.recordInbound(update.message);
    if (outcome.outcome === 'refused') throw new Error('refused');

    expect(
      await db
        .select({ mode: conversations.mode, preexisting: conversations.preexisting })
        .from(conversations)
        .where(eq(conversations.id, outcome.conversationId)),
    ).toEqual([{ mode: 'human', preexisting: true }]);
  });

  it('gives a new contact to a manager when WAHA does not answer, and logs no number', async () => {
    const phone = number();
    const waha = fakeWaha({ down: true });

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);

    expect(update).toMatchObject({ kind: 'inbound', message: { preexisting: true } });
    expect(lines).toContainEqual({
      message: 'whatsapp new contact not checked: WAHA did not answer',
      fields: { eventId: expect.any(String) },
    });
    expect(JSON.stringify(lines)).not.toContain(phone);
  });

  it('asks nothing about a customer it knows', async () => {
    const phone = number();
    await store.recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: messageIdOf(),
      type: 'text',
      text: 'Первое',
      occurredAt: new Date(),
    });
    const waha = fakeWaha();

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);

    expect(update).toMatchObject({ kind: 'inbound' });
    expect(update.kind === 'inbound' && update.message.preexisting).toBeFalsy();
    expect(waha.asked).toEqual([]);
  });

  it('asks WAHA for the number of a LID nobody resolved, and names the customer by both', async () => {
    const [phone, hidden] = [number(), lid()];
    const waha = fakeWaha({ numbers: new Map([[hidden, phone]]) });

    const update = await readMessage(readerOf(waha.client), `${hidden}@lid`);

    expect(update).toMatchObject({
      kind: 'inbound',
      message: {
        identities: [
          { kind: 'phone', externalId: phone },
          { kind: 'lid', externalId: hidden },
        ],
      },
    });
    expect(waha.asked).toEqual([
      `number ${hidden}`,
      `history ${phone}@c.us`,
      `history ${hidden}@lid`,
    ]);
  });

  it('keeps a customer WAHA has no number for by its LID alone, and its message is stored', async () => {
    const hidden = lid();
    const waha = fakeWaha();

    const update = await readMessage(readerOf(waha.client), `${hidden}@lid`);
    if (update.kind !== 'inbound') throw new Error(`read as ${update.kind}`);
    expect(update.message.identities).toEqual([{ kind: 'lid', externalId: hidden }]);
    const outcome = await store.recordInbound(update.message);

    expect(outcome.outcome).toBe('created');
    if (outcome.outcome !== 'created') return;
    expect(
      await db
        .select({ phone: customers.phone })
        .from(customers)
        .where(eq(customers.id, outcome.customerId)),
    ).toEqual([{ phone: null }]);
  });

  it('keeps nothing of an exception the webhook could not tell by its LID: the event goes too', async () => {
    const [phone, hidden] = [number(), lid()];
    excluded = [phone];
    const waha = fakeWaha({ numbers: new Map([[hidden, phone]]) });
    const reader = readerOf(waha.client);
    const processor = new ChannelEventProcessor(
      db,
      [new WahaGateway(waha.client, reader, contacts, queue)],
      store,
      new MessageChanges(db, pool, new ContactPolicy(settings)),
      queue,
      settings,
      logger,
    );
    const { payload } = stored(
      envelope('message.any', wamessage({ chat: `${hidden}@lid`, body: 'Привет' })),
    );
    const [row] = await db
      .insert(channelEvents)
      .values({ channel: 'whatsapp', sourceId: `evt_${randomUUID()}`, event: 'message.any', payload })
      .returning({ id: channelEvents.id });
    events.push(row!.id);

    await processor.process(row!.id);

    expect(await db.select().from(channelEvents).where(eq(channelEvents.id, row!.id))).toEqual([]);
    expect(
      await db
        .select()
        .from(customerIdentities)
        .where(or(eq(customerIdentities.externalId, phone), eq(customerIdentities.externalId, hidden))),
    ).toEqual([]);
    expect(lines).toContainEqual({
      message: 'channel event applied',
      fields: { eventId: row!.id, update: 'dropped', outcome: 'excluded' },
    });
    expect(waha.asked).toEqual([`number ${hidden}`]);
  });

  it('drops a receipt of an exception too, without asking WAHA', async () => {
    const phone = number();
    excluded = [phone];
    const waha = fakeWaha();

    const updates = await readerOf(waha.client).read(
      stored(messageAck(`${phone}@c.us`, messageIdOf(), 3)),
    );

    expect(updates).toEqual([{ kind: 'dropped', reason: 'excluded' }]);
    expect(waha.asked).toEqual([]);
  });

  it('drops history the account had before the connection before WAHA is asked', async () => {
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await contacts.markConnected(new Date());
    const phone = number();
    const waha = fakeWaha();
    const old = Math.floor(Date.now() / 1000) - 24 * 60 * 60;

    const updates = await readerOf(waha.client).read(
      stored(envelope('message.any', wamessage({ chat: `${phone}@c.us`, timestamp: old }))),
    );

    expect(updates).toEqual([{ kind: 'dropped', reason: 'before-connection' }]);
    expect(waha.asked).toEqual([]);
  });

  it('reads by the allow-list while «Отвечать всем» is off: no WAHA, a LID nobody resolved is no customer', async () => {
    answerAll = false;
    const [phone, hidden] = [number(), lid()];
    const waha = fakeWaha({ numbers: new Map([[hidden, phone]]) });
    const reader = readerOf(waha.client);

    expect(await readMessage(reader, `${hidden}@lid`)).toEqual({
      kind: 'dropped',
      reason: 'unknown-chat',
    });
    expect(await readMessage(reader, `${phone}@c.us`)).toMatchObject({
      kind: 'inbound',
      message: { identities: [{ kind: 'phone', externalId: phone }] },
    });
    expect(waha.asked).toEqual([]);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/answer-all-reading.int-spec.ts`

Expected: FAIL — @@T4_FAIL@@

- [ ] **Step 3: Новые контакты, чтение события, удаление события исключения**

Создайте `apps/api/src/channels/whatsapp/whatsapp-new-contacts.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  type ContactIdentity,
  ContactPolicy,
  type ContactRule,
} from '../../conversations/contact-policy.js';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { customerIdentities } from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { WahaClient } from './waha-client.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The longest WAHA is asked about a new contact, per question (the map of stage 6: ≤ 3 s). */
export const NEW_CONTACT_TIMEOUT_MS = 3_000;

/** A person's chat, by its number or by its LID. */
export type PersonChat = { kind: 'phone'; number: string } | { kind: 'lid'; lid: string };

/** A person's chat while «Отвечать всем» is on: who it is, as far as is known. */
export interface AnsweredContact {
  /** Its number first, then its LID; at least one. */
  identities: ContactIdentity[];
  /** A customer has one of these identities already: not a new contact. */
  known: boolean;
}

/**
 * Who writes while «Отвечать всем» is on (stage 6, part 5; spec, section 8): the worker's side of
 * a person's chat the webhook admitted (WahaEventReader asks it). No contact is imported when the
 * number is linked: what the platform needs of a contact is asked when its first message comes.
 *
 * - The number of a chat by LID: the one `whatsapp_contacts` has for it (the LIDs of the
 *   exceptions, which `whatsapp.contacts` resolves), else that of the customer the LID is known
 *   for, else — for a message, not a receipt — WAHA's (`numberOfLid`, NEW_CONTACT_TIMEOUT_MS). A
 *   LID WAHA has no number for, or WAHA that does not answer: the customer is known by its LID
 *   alone; the AI answers it at its LID (ContactPolicy), its lead has no phone.
 * - An exception (`whatsapp.excludedNumbers`): `excluded` — the reader drops the event and the
 *   pipeline deletes it (the chat of an exception is kept nowhere).
 * - Whether a new contact — none of its identities is a customer's — talked to the account before
 *   it was connected (`preexisting`, spec, section 8): one question about its chats (`<number>@c.us`
 *   and `<lid>@lid`) within NEW_CONTACT_TIMEOUT_MS. WAHA that does not answer or is not
 *   configured: preexisting too — better a manager than the AI to an old client of the agency.
 *
 * Nothing is written here: the identities go to the customer with the message (ConversationsStore),
 * the mark to its conversation. The log names our id of the event and a yes or a no — never a
 * number, a LID or an error of WAHA (it may carry the address asked).
 */
@Injectable()
export class WhatsAppNewContacts {
  readonly #policy: ContactPolicy;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    private readonly contacts: WhatsAppContacts,
    settings: SettingsService,
    @InjectPinoLogger(WhatsAppNewContacts.name) private readonly logger: PinoLogger,
  ) {
    this.#policy = new ContactPolicy(settings);
  }

  /** The rule of the contacts as it is stored now. */
  rule(): Promise<ContactRule> {
    return this.#policy.rule('whatsapp');
  }

  /**
   * The contact behind a person's chat, or `excluded`. `resolve`: a LID no row names is asked of
   * WAHA (a message); otherwise (a receipt, an edit, a reaction) it stays a LID.
   */
  async contactOf(
    chat: PersonChat,
    excluded: readonly string[],
    resolve: boolean,
  ): Promise<AnsweredContact | 'excluded'> {
    const lid = chat.kind === 'lid' ? chat.lid : undefined;
    let number = chat.kind === 'phone' ? chat.number : undefined;
    if (lid !== undefined) {
      number =
        (await this.contacts.numberOfLid(lid)) ??
        (await this.#numberOfCustomerLid(lid)) ??
        (resolve ? await this.#askNumber(lid) : undefined);
    }
    if (number !== undefined && excluded.includes(number)) return 'excluded';
    const identities: ContactIdentity[] = [
      ...(number === undefined ? [] : [{ kind: 'phone' as const, externalId: number }]),
      ...(lid === undefined ? [] : [{ kind: 'lid' as const, externalId: lid }]),
    ];
    return { identities, known: await this.#known(identities) };
  }

  /** Whether a new contact talked to the account before `connectedAt`; true when WAHA cannot say. */
  async preexisting(
    identities: readonly ContactIdentity[],
    connectedAt: Date,
    eventId: string,
  ): Promise<boolean> {
    if (this.client === null) {
      this.logger.warn({ eventId }, 'whatsapp new contact not checked: WAHA is not configured');
      return true;
    }
    const signal = AbortSignal.timeout(NEW_CONTACT_TIMEOUT_MS);
    try {
      for (const identity of identities) {
        const chat =
          identity.kind === 'phone' ? `${identity.externalId}@c.us` : `${identity.externalId}@lid`;
        if (await this.client.hasMessageBefore(chat, connectedAt, signal)) {
          this.logger.info({ eventId, preexisting: true }, 'whatsapp new contact checked');
          return true;
        }
      }
    } catch {
      this.logger.warn({ eventId }, 'whatsapp new contact not checked: WAHA did not answer');
      return true;
    }
    this.logger.info({ eventId, preexisting: false }, 'whatsapp new contact checked');
    return false;
  }

  /** The number of the customer a LID is known for (its oldest), if it has one. */
  async #numberOfCustomerLid(lid: string): Promise<string | undefined> {
    const byLid = alias(customerIdentities, 'by_lid');
    const [row] = await withoutCustomerData('read the number of a LID', () =>
      this.db
        .select({ number: customerIdentities.externalId })
        .from(byLid)
        .innerJoin(
          customerIdentities,
          and(
            eq(customerIdentities.customerId, byLid.customerId),
            eq(customerIdentities.channel, 'whatsapp'),
            eq(customerIdentities.kind, 'phone'),
          ),
        )
        .where(and(eq(byLid.channel, 'whatsapp'), eq(byLid.kind, 'lid'), eq(byLid.externalId, lid)))
        .orderBy(asc(customerIdentities.createdAt))
        .limit(1),
    );
    return row?.number;
  }

  /** The number WAHA knows for a LID; undefined when it knows none or does not answer. */
  async #askNumber(lid: string): Promise<string | undefined> {
    if (this.client === null) return undefined;
    try {
      const number = await this.client.numberOfLid(lid, AbortSignal.timeout(NEW_CONTACT_TIMEOUT_MS));
      return number ?? undefined;
    } catch {
      this.logger.warn({}, 'whatsapp lid not resolved: WAHA did not answer');
      return undefined;
    }
  }

  /** Whether a customer has one of the identities already. */
  async #known(identities: readonly ContactIdentity[]): Promise<boolean> {
    const [row] = await withoutCustomerData('find a customer', () =>
      this.db
        .select({ id: customerIdentities.customerId })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.channel, 'whatsapp'),
            or(
              ...identities.map((identity) =>
                and(
                  eq(customerIdentities.kind, identity.kind),
                  eq(customerIdentities.externalId, identity.externalId),
                ),
              ),
            ),
          ),
        )
        .limit(1),
    );
    return row !== undefined;
  }
}
```

Затем правка скриптом:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/channels/whatsapp/waha-events.ts', [
    (
        "import { Injectable } from '@nestjs/common';\n",
        "import { Injectable, Optional } from '@nestjs/common';\n",
    ),
    (
        "import { WhatsAppContacts } from './whatsapp-contacts.js';\n",
        "import { WhatsAppContacts } from './whatsapp-contacts.js';\nimport { WhatsAppNewContacts } from './whatsapp-new-contacts.js';\n",
    ),
    (
        """/** The customer behind a chat: the listed number and the LID WAHA gave for it, if any. */
interface Customer {
  number: string;
  identities: ContactIdentity[];
  preexisting: boolean;
}
""",
        """/**
 * The customer behind a chat: its identities (the number first, then the LID), whether it is known
 * to be preexisting, and — while «Отвечать всем» is on — whether none of its identities is a
 * customer's yet (a new contact: WAHA is asked whether it is preexisting).
 */
interface Customer {
  identities: ContactIdentity[];
  preexisting: boolean;
  isNew?: boolean;
}
""",
    ),
    (
        """ * nothing, for a LID nobody resolved (the webhook drops those; a list changed in between ends
 * here). Both ids go to the customer, the number first.
""",
        """ * nothing, for a LID nobody resolved (the webhook drops those; a list changed in between ends
 * here). Both ids go to the customer, the number first. While «Отвечать всем» is on (stage 6, part
 * 5; WhatsAppNewContacts) any person's chat is a customer's but an exception's — every event of an
 * exception is `dropped` as `excluded`, and its stored event goes (ChannelEventProcessor); a LID no
 * row names is asked of WAHA for a message (≤ 3 s), and a new contact's first message, once it is
 * no history, makes WAHA say whether it is preexisting (≤ 3 s; no answer — preexisting).
""",
    ),
    (
        """export class WahaEventReader {
  constructor(private readonly contacts: WhatsAppContacts) {}
""",
        """export class WahaEventReader {
  constructor(
    private readonly contacts: WhatsAppContacts,
    /** «Отвечать всем»; none — the allow-list only (the tests of stages 3–5). */
    @Optional() private readonly answering?: WhatsAppNewContacts,
  ) {}
""",
    ),
    (
        """        if ((await this.#customerOf(event, ack)) === undefined) return [];
""",
        """        const known = await this.#customerOf(event, ack);
        if (known === undefined) return [];
        if (known === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
""",
    ),
    (
        """        if ((await this.#customerOf(event, edited)) === undefined) return [];
""",
        """        const known = await this.#customerOf(event, edited);
        if (known === undefined) return [];
        if (known === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
""",
    ),
    (
        """        if ((await this.#customerOf(event, sides)) === undefined) return [];
""",
        """        const known = await this.#customerOf(event, sides);
        if (known === undefined) return [];
        if (known === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
""",
    ),
    (
        """        if ((await this.#customerOf(event, reaction)) === undefined) return [];
""",
        """        const known = await this.#customerOf(event, reaction);
        if (known === undefined) return [];
        if (known === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
""",
    ),
    (
        """    const customer = await this.#customerOf(event, message);
    if (customer === undefined) return [{ kind: 'dropped', reason: 'unknown-chat' }];
""",
        """    const customer = await this.#customerOf(event, message, true);
    if (customer === undefined) return [{ kind: 'dropped', reason: 'unknown-chat' }];
    if (customer === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
""",
    ),
    (
        """    if (isHistory(occurredAt, connectedAt, event.receivedAt ?? new Date())) {
      return [{ kind: 'dropped', reason: 'before-connection' }];
    }
""",
        """    if (isHistory(occurredAt, connectedAt, event.receivedAt ?? new Date())) {
      return [{ kind: 'dropped', reason: 'before-connection' }];
    }
    // «Отвечать всем»: the customer's first message of a new contact — did the account talk to it
    // before it was connected? Asked once, now, before its conversation is made.
    const preexisting =
      customer.preexisting ||
      (customer.isNew === true &&
        !message.fromMe &&
        this.answering !== undefined &&
        (await this.answering.preexisting(customer.identities, connectedAt, event.id)));
""",
    ),
    (
        """        message: { ...common, ...(customer.preexisting ? { preexisting: true } : {}) },
""",
        """        message: { ...common, ...(preexisting ? { preexisting: true } : {}) },
""",
    ),
    (
        """  /** The listed customer behind the chat of a message, or undefined for any chat that is not one. */
  async #customerOf(event: StoredChannelEvent, sides: MessageSides): Promise<Customer | undefined> {
    const chat = chatOf(this.#chatOf(event, sides));
    let number: string | undefined;
""",
        """  /**
   * The customer behind the chat of a message. By the allow-list: the listed customer, or undefined
   * for any chat that is not one. While «Отвечать всем» is on: any person (WhatsAppNewContacts) —
   * `excluded` for an exception; `resolve` — a LID no row names is asked of WAHA (a message).
   */
  async #customerOf(
    event: StoredChannelEvent,
    sides: MessageSides,
    resolve = false,
  ): Promise<Customer | 'excluded' | undefined> {
    const chat = chatOf(this.#chatOf(event, sides));
    if (this.answering !== undefined && (chat.kind === 'phone' || chat.kind === 'lid')) {
      const rule = await this.answering.rule();
      if (rule.kind === 'all') {
        const contact = await this.answering.contactOf(chat, rule.excluded, resolve);
        if (contact === 'excluded') return 'excluded';
        return { identities: contact.identities, preexisting: false, isNew: !contact.known };
      }
    }
    let number: string | undefined;
""",
    ),
    (
        """    return {
      number,
      identities: [
        { kind: 'phone', externalId: number },
""",
        """    return {
      identities: [
        { kind: 'phone', externalId: number },
""",
    ),
])
edit('apps/api/src/channels/channel-gateway.ts', [
    (
        """ * id of the event and nothing of the message): `before-connection` — history the account had before
 * the number was linked (spec, section 8); `unknown-chat` — a chat that is no listed customer's.
 */
export type DropReason = 'before-connection' | 'unknown-chat';
""",
        """ * id of the event and nothing of the message): `before-connection` — history the account had before
 * the number was linked (spec, section 8); `unknown-chat` — a chat that is no listed customer's;
 * `excluded` — the chat of an exception of «Отвечать всем» (stage 6, part 5): its event is deleted.
 */
export type DropReason = 'before-connection' | 'unknown-chat' | 'excluded';
""",
    ),
    (
        """   * What the event means; none for an event that changes nothing. Reads the payload and what the
   * platform knows of the channel's contacts (WhatsApp: the LIDs of the listed numbers) — no call
   * outside the process and the database. Throws ChannelEventShapeError for a form it does not read.
""",
        """   * What the event means; none for an event that changes nothing. Reads the payload and what the
   * platform knows of the channel's contacts (WhatsApp: the LIDs of the listed numbers) — no call
   * outside the process and the database, but WhatsApp's about the first message of a new contact
   * while «Отвечать всем» is on (stage 6, part 5: its number, whether it is preexisting; ≤ 3 s
   * each, a failure is an answer, never an error). Throws ChannelEventShapeError for a form it does
   * not read.
""",
    ),
])
edit('apps/api/src/channels/channel-event-processor.ts', [
    (
        """      case 'dropped':
        // Nothing is written: the line of the log says why.
        return update.reason;
""",
        """      case 'dropped':
        // Nothing is written: the line of the log says why. The chat of an exception of «Отвечать
        // всем» is kept nowhere (stage 6, part 5): its event goes too.
        if (update.reason === 'excluded') {
          await this.db.delete(channelEvents).where(eq(channelEvents.id, eventId));
        }
        return update.reason;
""",
    ),
])
edit('apps/api/src/channels/channels-worker.module.ts', [
    (
        "import { WhatsAppContactsSync } from './whatsapp/whatsapp-contacts-sync.js';\n",
        "import { WhatsAppContactsSync } from './whatsapp/whatsapp-contacts-sync.js';\nimport { WhatsAppNewContacts } from './whatsapp/whatsapp-new-contacts.js';\n",
    ),
    (
        """        WhatsAppContacts,
        WahaEventReader,
""",
        """        WhatsAppContacts,
        // «Отвечать всем» (stage 6, part 5): who a new contact is, as the reader asks it.
        WhatsAppNewContacts,
        WahaEventReader,
""",
    ),
])
print('reading answers all')
PY
```

Expected: `reading answers all`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/answer-all-reading.int-spec.ts apps/api/test/waha-events.int-spec.ts apps/api/test/waha-pipeline.int-spec.ts apps/api/test/channel-event-processor.int-spec.ts`

Expected: PASS — @@T4_PASS@@

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; @@T4_CHECK@@

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/whatsapp/whatsapp-new-contacts.ts apps/api/src/channels/whatsapp/waha-events.ts apps/api/src/channels/channel-event-processor.ts apps/api/src/channels/channel-gateway.ts apps/api/src/channels/channels-worker.module.ts apps/api/test/answer-all-reading.int-spec.ts
git commit -m "feat(whatsapp): while «Отвечать всем» is on the worker asks WAHA once about a new contact (preexisting, else a manager's; the number of a LID), keeps a customer by its LID alone and deletes the event of an exception

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
