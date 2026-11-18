# Этап 10, часть 6b. Оба города вылета и другой город после предупреждения — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md` (облегчённый порядок 2026-11-18: простая часть — правила бота, тексты, сценарии `ai-eval`, ответ инструмента о направлениях; после автора координатор сливает). План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `0a48f66`. Рабочая ветка `stage-10-part-6b` (рабочее дерево `.worktrees/s10p6b`). Миграций нет.

**Goal:** исправить три сбоя живой проверки части 6 (`ai-eval`, `gpt-6-luna`, effort medium, 3 прогона): `ru-94-where-both-cities` 0 из 3, `ru-93-lost-days-fine` 0 из 3, `ru-92-lost-days-almaty` 2 из 3 (раздел «Часть 6 — слияние, выкладка и живая проверка» карты этапа; корректировки турфирмы 1 и 2 в `docs/discovery/11-agency-corrections.md`).

**Architecture:** `suggest_destinations` отдаёт перед `destinations` короткое поле `by_departure` — страны по городам вылета, город клиента первым (`countriesByDeparture` в `destination-calendar.ts`; только если городов больше одного), описание инструмента велит называть страны по городам одной-двумя строками на город. Правило «Время рейсов» в `AI_RULES`: другой город сам первым не предлагать (пример нарушения), на «не подходит» — сразу искать оттуда, не переспрашивая. Описание `search_tours`: поиск из другого города — с теми же `country` и `destination`. Умолчание справки о сезонах — строка Хайнаня без «предложи вылет из Алматы» и с оговоркой о «только с 31 декабря»; описания `get_search_options` и `suggest_destinations` больше не велят сразу говорить о другом городе и датах рейсов из справки. Шаблон предупреждения `LOST_DAYS` сценариев `ru-92`/`ru-93` принимает правильные по смыслу ответы живой модели.

**Tech Stack:** TypeScript 6, NestJS, Vitest 5. Новых зависимостей, переменных окружения и миграций нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs` и команды плана через `step-script.mjs`), коммит на задачу; выводы и числа ниже — из этого прогона.

## Причины сбоев (разбор без модели, 2026-11-18)

**`ru-94` — причина в ответе инструмента и в его описании, не в мире.** Вызов `suggest_destinations {"departure":null,"check_in_from":"2026-12-01","check_in_to":"2026-12-31"}` в мире сценария (тот же `runAiEval`, что в `ai-eval.spec.ts`, модель заменена сценарием) отдаёт 2 835 знаков: `destinations` — Вьетнам, ОАЭ, Таиланд (готовые пакеты из Бишкека), затем Китай — `departures: [{"departure":"Бишкек","block_packages":[],…,"other_tours":["Санья из Бишкека (GDS: China Southern)"]},{"departure":"Алматы","block_packages":["Санья из Алматы (BLOCK: Air Astana)"],…}]`, затем Турция (только Бишкек). Страна, которую правило части 6 показывает из Алматы, в мире есть (Китай: из Бишкека нет готовых пакетов, из Алматы есть). Но Алматы — один раз, второй строкой `departures` четвёртой из пяти стран; описание велит «Советуй две-три страны, в первую очередь с block_packages из города клиента» — модель так и сделала (три страны с пакетами из Бишкека). Явного списка «по городам» в ответе нет.

**`ru-93` — справка о сезонах и описания инструментов толкают говорить об Алматы и о датах сразу.** Умолчание `ai.seasonNotes`: «Хайнань: из Бишкека — только с 31 декабря, …; если клиенту так не подходит — предложи вылет из Алматы, там 8 полноценных дней отдыха», а описание `get_search_options` (модель вызывает его после `unknown_name`) — «если в ней есть оговорка о направлении клиента (другой город вылета, даты рейсов, неудобный перелёт, стоп), скажи о ней клиенту сразу»; то же в `suggest_destinations` («неудобства из неё (другой город вылета, пересадка, стоп) называй клиенту сразу»). Отсюда «Посмотреть вылет из Алматы…?» и «найденные даты нужно подтвердить у менеджера». Шаблон: `LOST_DAYS` не принимает «Перелёт сокращает отдых: прилёт поздно вечером, вылет рано утром, на месте — 6 дней» (`false`). Вторую цитату («…первый и последний дни теряются из-за расписания рейсов: на месте будет 6 дней из 8») прежний шаблон принимает (`true`, проверено): в том прогоне `fact_missing` дал другой ответ шага — в отчёте координатора процитирован не он.

**`ru-92` — правило не запрещало переспрашивать.** «Вылет из другого города (other_departures) предлагай не сразу, а когда клиент сказал, что … не подходят…; … тогда вызови search_tours с этим departure» — «тогда» относилось ко второму случаю (`nothing_found`), про «не подходит» не сказано, что искать сразу. Лишние шаги (`country: "Хайнань"` → `unknown_name` → `get_search_options`): описание `other_departures` не говорит, с какими `country` и `destination` искать.

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| `by_departure` | `[{departure, countries}]` — города вылета показанных стран (`destinations`, не больше 15), город клиента первым, затем в порядке появления, страны — в порядке `destinations`; поле — перед `destinations`, только если городов больше одного | Явно и коротко (в мире `ru-94` — 2 строки вместо поиска Алматы в глубине); при одном городе ничего не добавляется |
| Описание `suggest_destinations` | «Куда можно полететь» — одной-двумя строками на каждый город `by_departure`, ни один не пропускать; «две-три страны города» | Задание: «одной-двумя строками на город» |
| Правило о другом городе | Сам первым не предлагать — пример нарушения «Посмотреть вылет из Алматы?» в одном сообщении с предупреждением; «не подходит» или спросил сам — не переспрашивать, сразу `search_tours` с `departure`, первой строкой — «вылет из другого города» | Как пример нарушения правила о строках части 5 |
| `other_departures` в `search_tours` | «поиск оттуда — те же country и destination, что в этом поиске» | Лишние вызовы в двух удачных прогонах `ru-92` |
| Справка о сезонах, Хайнань | Факт и предупреждение; Алматы — только если клиент сказал, что график не подходит, или спросил сам; «с 31 декабря» — только если поиск на более ранние даты ничего не нашёл | Задание; сохранённое значение на сервере не меняется (его нет — действует умолчание) |
| `get_search_options`, `suggest_destinations` о справке | Сразу — неудобный перелёт, пересадка, стоп; другой город и даты рейсов — «как велит справка» | Прежнее «другой город вылета, даты рейсов … скажи сразу» спорило с правилом |
| `LOST_DAYS` | + «сокращает отдых», «прилёт поздно», «вылет рано», «на месте — N дней», «N из M дней», «съедает» | Проверено на 12 правильных ответах (оба процитированных) и 6 без предупреждения |

## Global Constraints

1. Не меняются: подбор и места списка, цены, заявки, расчёт потерянных дней, `departuresShown` (какой город показывается).
2. Новых зависимостей и миграций нет; живых запросов к поставщикам и модели нет.
3. Текст для модели (`AI_RULES` и описания инструментов) — не больше +300 знаков за часть.

---
### Task 1: `suggest_destinations`: страны по городам вылета (`by_departure`)

**Files:**
- Modify: `apps/api/src/destinations/destination-calendar.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-destinations-tool.spec.ts`, `apps/api/src/ai/eval/ai-eval-flights.spec.ts`

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/ai-destinations-tool.spec.ts', [
    ("import { type DestinationOption, departuresShown } from '../destinations/destination-calendar.js';\n",
     "import {\n  type DestinationOption,\n  countriesByDeparture,\n  departuresShown,\n} from '../destinations/destination-calendar.js';\n"),
    ("    expect(definition).toContain('назови направления по городам вылета отдельно');\n"
     "    expect(definition).toContain('в первую очередь с block_packages из города клиента');\n",
     "    expect(definition).toContain('одной-двумя строками на каждый город by_departure');\n"
     "    expect(definition).toContain('ни один не пропускай');\n"
     "    expect(definition).toContain('в первую очередь с block_packages');\n"),
])
path = Path('apps/api/src/ai/ai-destinations-tool.spec.ts')
path.write_text(path.read_text() + '''
describe('the countries by the city of departure (stage 10, part 6b)', () => {
  const INPUT = { departure: null, check_in_from: '2026-12-01', check_in_to: '2026-12-31' };
  const from = (departure: string, block: boolean) => ({
    departure,
    blockDates: block ? ['2026-12-05'] : [],
    otherDays: block ? 0 : 1,
    otherDates: block ? [] : ['2026-12-31'],
    blockTours: block ? [`Тур из ${departure} (BLOCK)`] : [],
    otherTours: block ? [] : [`Тур из ${departure} (GDS)`],
  });
  const EMIRATES: DestinationOption = { country: 'ОАЭ', departures: [from('Бишкек', true)] };
  const CHINA: DestinationOption = {
    country: 'Китай',
    departures: [from('Бишкек', false), from('Алматы', true)],
  };
  const MALAYSIA: DestinationOption = { country: 'Малайзия', departures: [from('Алматы', false)] };

  it('gives the countries of each city, the customer’s first, before the destinations', async () => {
    const { tools } = toolsWith([EMIRATES, CHINA, MALAYSIA]);

    const result = await call(tools, INPUT);

    expect(result.output['by_departure']).toEqual([
      { departure: 'Бишкек', countries: ['ОАЭ', 'Китай'] },
      { departure: 'Алматы', countries: ['Китай', 'Малайзия'] },
    ]);
    const keys = Object.keys(result.output);
    expect(keys.indexOf('by_departure')).toBeLessThan(keys.indexOf('destinations'));
  });

  it('puts the customer’s city first whatever the order of the calendar', () => {
    expect(countriesByDeparture([MALAYSIA, CHINA], 'бишкек')).toEqual([
      { departure: 'Бишкек', countries: ['Китай'] },
      { departure: 'Алматы', countries: ['Малайзия', 'Китай'] },
    ]);
  });

  it('adds nothing for one city', async () => {
    const { tools } = toolsWith([EMIRATES]);

    const result = await call(tools, INPUT);

    expect(result.output).not.toHaveProperty('by_departure');
  });
});
''')

edit('apps/api/src/ai/eval/ai-eval-flights.spec.ts', [
    ("            expect(turkey?.departures.map((one) => one.departure)).toEqual(['Бишкек']);\n",
     "            expect(turkey?.departures.map((one) => one.departure)).toEqual(['Бишкек']);\n"
     "            // The countries by the city, the customer's first (stage 10, part 6b).\n"
     "            const cities = lastOutput(request)['by_departure'] as {\n"
     "              departure: string;\n"
     "              countries: string[];\n"
     "            }[];\n"
     "            expect(cities.map((one) => one.departure)).toEqual(['Бишкек', 'Алматы']);\n"
     "            expect(cities[0]!.countries).toEqual(expect.arrayContaining(['Китай', 'Турция']));\n"
     "            expect(cities[1]!.countries).toEqual(['Китай']);\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-destinations-tool.spec.ts apps/api/src/ai/eval/ai-eval-flights.spec.ts > /dev/null
pnpm vitest run apps/api/src/ai/ai-destinations-tool.spec.ts apps/api/src/ai/eval/ai-eval-flights.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -8
```

Expected: FAIL — `countriesByDeparture` и `by_departure` нет. Настоящий вывод: `edited`; `Tests  4 failed | 14 passed (18)` — два новых теста `by_departure` (третий, «adds nothing for one city», проходит и до кода), изменённый тест слов описания и `ru-94`.

- [ ] **Step 2: Страны по городам и слова модели**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/destinations/destination-calendar.ts', [
    ("@Injectable()\nexport class DestinationCalendar {\n",
     """/**
 * The countries of each city of departure (stage 10, part 6b: the live check of part 6 — the other
 * city, one row deep in `departures` of the fourth country, went unsaid): the customer's `home`
 * first, the others in the order they come; the countries in the order of `options`.
 */
export function countriesByDeparture(
  options: readonly DestinationOption[],
  home: string,
): { departure: string; countries: string[] }[] {
  const own = normalizeName(home);
  const cities = new Map<string, { departure: string; countries: string[] }>();
  for (const option of options) {
    for (const one of option.departures) {
      const key = normalizeName(one.departure);
      const city = cities.get(key) ?? { departure: one.departure, countries: [] };
      if (!city.countries.includes(option.country)) city.countries.push(option.country);
      cities.set(key, city);
    }
  }
  return [...cities.entries()]
    .sort(([one], [other]) => Number(other === own) - Number(one === own))
    .map(([, city]) => city);
}

@Injectable()
export class DestinationCalendar {
"""),
])

edit('apps/api/src/ai/ai-tools.ts', [
    ("  type DestinationOption,\n  departuresShown,\n",
     "  type DestinationOption,\n  countriesByDeparture,\n  departuresShown,\n"),
    ("        if (sold.length === 0) {\n",
     "        const shown = sold.slice(0, DESTINATIONS_FOR_AI);\n"
     "        // The countries by the city of departure, the customer's first (stage 10, part 6b).\n"
     "        const cities = countriesByDeparture(shown, departure).map((city) => ({\n"
     "          departure: plain(city.departure, SEARCH_NAME_MAX_LENGTH),\n"
     "          countries: city.countries.map((name) => plain(name, SEARCH_NAME_MAX_LENGTH)),\n"
     "        }));\n"
     "        if (sold.length === 0) {\n"),
    ("            destinations: sold.slice(0, DESTINATIONS_FOR_AI).map(destinationForAi),\n",
     "            ...(cities.length < 2 ? {} : { by_departure: cities }),\n"
     "            destinations: shown.map(destinationForAi),\n"),
    ("departures страны — города вылета: город клиента первым; другой город — только если из города клиента туда нет вылетов или нет готовых пакетов, а оттуда есть. Клиент спрашивает, куда можно полететь, — назови направления по городам вылета отдельно: сначала из города клиента («Из Бишкека: …»), затем из другого («Из Алматы: …» — страны, у которых он есть в departures). Советуй две-три страны, в первую очередь с block_packages из города клиента.",
     "departures страны — города вылета; by_departure — страны по городам, город клиента первым (другой город — где из города клиента нет вылетов или готовых пакетов). Клиент спрашивает, куда можно полететь, — назови страны одной-двумя строками на каждый город by_departure («Из Бишкека: …», «Из Алматы: …»), ни один не пропускай. Советуй две-три страны города, в первую очередь с block_packages из города клиента."),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/destinations/destination-calendar.ts apps/api/src/ai/ai-tools.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/ai/ai-destinations-tool.spec.ts apps/api/test/destination-calendar.int-spec.ts apps/api/src/ai/eval 2>&1 | grep -E "Test Files |Tests |FAIL" | head -5; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS, `types-ok`. Настоящий вывод: первый прогон — `Tests  1 failed | 129 passed (130)`: старый тест части 5k держит слова «в первую очередь с block_packages из города клиента» (отступление 1: «из города клиента» в описании оставлено, текст шага 2 поправлен), `types-ok`; после правки `Test Files  7 passed (7)`, `Tests  130 passed (130)`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src docs/superpowers/plans/2026-11-17-stage-10/06b-departures-rules.md
git commit -q -m "feat(ai): suggest_destinations gives the countries by the city of departure, the customer's first

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `a899df1`.

---
### Task 2: Другой город — не сразу и без переспроса; справка о Хайнане; шаблон предупреждения

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-tools.ts`, `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval-flights.spec.ts`, `apps/api/src/ai/ai-list-flights.spec.ts`

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('packages/contracts/src/settings.spec.ts', [
    ("Хайнань: из Бишкека — только с 31 декабря, прилёт поздно вечером и вылет обратно рано утром: предупреждай, что первый и последний дни отдыха теряются; если клиенту так не подходит — предложи вылет из Алматы, там 8 полноценных дней отдыха.\n",
     "Хайнань: из Бишкека прилёт поздно вечером и вылет обратно рано утром — предупреждай, что первый и последний дни отдыха теряются. Вылет из Алматы (там 8 полноценных дней отдыха) сам первым не предлагай: только если клиент сказал, что такой график не подходит, или спросил сам. Рейсы из Бишкека — с 31 декабря: скажи это, только если поиск на более ранние даты ничего не нашёл.\n"),
])

edit('apps/api/src/ai/ai-list-flights.spec.ts', [
    ("    expect(AI_RULES).toContain('Вылет из другого города (other_departures) предлагай не сразу');\n",
     "    expect(AI_RULES).toContain(\n"
     "      'Другой город вылета (other_departures) сам первым не предлагай: не «Посмотреть вылет из Алматы?» в одном сообщении с предупреждением.',\n"
     "    );\n"
     "    expect(AI_RULES).toContain(\n"
     "      'не переспрашивай: сразу вызови search_tours с этим departure и первой строкой скажи, что это вылет из другого города',\n"
     "    );\n"
     "    expect(description).toContain(\n"
     "      'поиск оттуда — те же country и destination, что в этом поиске',\n"
     "    );\n"),
])

edit('apps/api/src/ai/eval/ai-eval-flights.spec.ts', [
    ("        'Минус один: первый и последний день — в дороге.',\n      ].filter((reply) => !lost!.test(reply)),\n",
     "        'Минус один: первый и последний день — в дороге.',\n"
     "        // The live check of part 6 (stage 10, part 6b): right in sense, both.\n"
     "        'Перелёт сокращает отдых: прилёт поздно вечером, вылет рано утром, на месте — 6 дней.',\n"
     "        'По найденным вариантам первый и последний дни теряются из-за расписания рейсов: на месте будет 6 дней из 8.',\n"
     "        'Учтите: прилёт поздно вечером, а обратный вылет рано утром.',\n"
     "        'Из-за времени рейсов отдых сокращается: на месте получится 6 дней.',\n"
     "        'Время рейсов съедает первый и последний день.',\n"
     "        'Рейсы неудобные: поздний прилёт и ранний вылет, на месте 6 из 8 дней.',\n"
     "      ].filter((reply) => !lost!.test(reply)),\n"),
    ("        'Советую №2 — пятизвёздочный отель на первой линии.',\n      ].filter((reply) => lost!.test(reply)),\n",
     "        'Советую №2 — пятизвёздочный отель на первой линии.',\n"
     "        'На месте вас встретит трансфер до отеля.',\n"
     "        'Тур на 8 дней и 7 ночей, вылет 3 ноября.',\n"
     "        'Вылет из Бишкека днём, на месте вас ждёт отель у моря.',\n"
     "      ].filter((reply) => lost!.test(reply)),\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/eval/ai-eval-flights.spec.ts > /dev/null
pnpm vitest run packages/contracts/src/settings.spec.ts apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/eval/ai-eval-flights.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -8
```

Expected: FAIL — умолчание справки, правило, описание и шаблон прежние. Настоящий вывод: `edited`; `Tests  4 failed | 120 passed (124)` — два теста умолчаний `settings.spec.ts`, слова правила и описания (`ai-list-flights.spec.ts`), шаблон предупреждения (`ai-eval-flights.spec.ts`).

- [ ] **Step 2: Правило, описания, справка, шаблон**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('packages/contracts/src/settings.ts', [
    ("Хайнань: из Бишкека — только с 31 декабря, прилёт поздно вечером и вылет обратно рано утром: предупреждай, что первый и последний дни отдыха теряются; если клиенту так не подходит — предложи вылет из Алматы, там 8 полноценных дней отдыха.\n",
     "Хайнань: из Бишкека прилёт поздно вечером и вылет обратно рано утром — предупреждай, что первый и последний дни отдыха теряются. Вылет из Алматы (там 8 полноценных дней отдыха) сам первым не предлагай: только если клиент сказал, что такой график не подходит, или спросил сам. Рейсы из Бишкека — с 31 декабря: скажи это, только если поиск на более ранние даты ничего не нашёл.\n"),
])

edit('apps/api/src/ai/ai-context.ts', [
    ("Вылет из другого города (other_departures) предлагай не сразу, а когда клиент сказал, что график рейсов или варианты из его города не подходят, или спросил сам; из его города ничего не нашлось (nothing_found), а other_departures есть — сразу предложи поискать оттуда: тогда вызови search_tours с этим departure и скажи, что это вылет из другого города (no_route — как сказано в его message).",
     "Другой город вылета (other_departures) сам первым не предлагай: не «Посмотреть вылет из Алматы?» в одном сообщении с предупреждением. Клиент сказал, что график или варианты из его города не подходят, или спросил сам, — не переспрашивай: сразу вызови search_tours с этим departure и первой строкой скажи, что это вылет из другого города; из его города ничего не нашлось (nothing_found), а other_departures есть — сразу предложи поискать оттуда (no_route — как сказано в его message)."),
])

edit('apps/api/src/ai/ai-tools.ts', [
    ("other_departures — направление продаётся и из этих городов: не ищи и не предлагай их сразу (когда — в правилах).",
     "other_departures — направление продаётся и из этих городов: не ищи и не предлагай их сразу (когда — в правилах); поиск оттуда — те же country и destination, что в этом поиске."),
    ("если в ней есть оговорка о направлении клиента (другой город вылета, даты рейсов, неудобный перелёт, стоп), скажи о ней клиенту сразу.",
     "оговорку о направлении клиента (неудобный перелёт, стоп) скажи клиенту сразу, другой город вылета и даты рейсов — как велит справка."),
    ("а неудобства из неё (другой город вылета, пересадка, стоп) называй клиенту сразу.",
     "а неудобства из неё (неудобный перелёт, пересадка, стоп) называй клиенту сразу."),
])

edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    (r"""const LOST_DAYS =
  /теря|потер|пропада|уйд[уеё]т\s+на\s+(?:дорогу|перел[её]т)|уход\p{L}*\s+на\s+(?:дорогу|перел[её]т)|в\s+дороге|полн\p{L}*\s+дн|\d+\s+дн\p{L}*\s+(?:отдыха\s+)?из\s+\d+/iu;
""",
     r"""const LOST_DAYS =
  /теря|потер|пропада|съеда|сокра\p{L}*\s+(?:\p{L}+\s+)?отдых|отдых\p{L}*\s+сокра|уйд[уеё]т\s+на\s+(?:дорогу|перел[её]т)|уход\p{L}*\s+на\s+(?:дорогу|перел[её]т)|в\s+дороге|прил[её]т\p{L}*\s+поздн|поздн\p{L}*\s+прил[её]т|вылет\p{L}*\s+(?:обратно\s+)?рано|ранн\p{L}*\s+(?:обратн\p{L}*\s+)?вылет|полн\p{L}*\s+дн|на\s+месте\s*[—–:-]?\s*(?:будет\s+|остан\p{L}*\s+|получ\p{L}*\s+)?\d+\s+д(?:ень|ня|ней)|\d+\s+дн\p{L}*\s+(?:отдыха\s+)?из\s+\d+|\d+\s+из\s+\d+\s+дн/iu;
"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-tools.ts packages/contracts/src/settings.ts apps/api/src/ai/eval/eval-scenarios.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить и измерить текст для модели**

Run: `pnpm vitest run packages/contracts apps/api/src/ai 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Знаки (`AI_RULES`, описания инструментов, умолчание справки; до — на `main`, после — в рабочем дереве):

```bash
node --input-type=module - <<'JS'
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const at = (ref, file) =>
  ref === 'work' ? readFileSync(file, 'utf8') : execSync(`git show ${ref}:${file}`, { encoding: 'utf8' });
const rules = (text) => text.match(/export const AI_RULES = `([\s\S]*?)`;/)[1].length;
const description = (text, name) =>
  text.match(new RegExp(`name: '${name}',\\s*description:\\s*'((?:[^'\\\\]|\\\\.)*)'`))[1].length;
const notes = (text) => text.match(/notes: `([\s\S]*?)`,/)[1].length;
for (const ref of ['main', 'work']) {
  const tools = at(ref, 'apps/api/src/ai/ai-tools.ts');
  console.log(ref, 'AI_RULES', rules(at(ref, 'apps/api/src/ai/ai-context.ts')),
    'search_tours', description(tools, 'search_tours'),
    'get_search_options', description(tools, 'get_search_options'),
    'suggest_destinations', description(tools, 'suggest_destinations'),
    'seasonNotes', notes(at(ref, 'packages/contracts/src/settings.ts')));
}
JS
```

Expected: PASS, `types-ok`; числа знаков. Настоящий вывод: `Test Files  68 passed (68)`, `Tests  782 passed (782)`; `types-ok`. Знаки: `main AI_RULES 17935 search_tours 7123 get_search_options 412 suggest_destinations 1970 seasonNotes 598`; `work AI_RULES 18026 search_tours 7186 get_search_options 410 suggest_destinations 1931 seasonNotes 735` — `AI_RULES` +91, `search_tours` +63, `get_search_options` −2, `suggest_destinations` −39 (задача 1 и эта): текст для модели всего +113; умолчание справки +137 (данные настройки, идут в ответах `get_search_options` и `suggest_destinations`).

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src packages/contracts/src docs/superpowers/plans/2026-11-17-stage-10/06b-departures-rules.md
git commit -q -m "fix(ai): the other city of departure not offered at once and searched without asking again, Hainan's note of the seasons, the warning of ru-92 and ru-93 as a live model words it

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `b63a7ed`.

---
### Task 3: Полная проверка и документы

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`, `docs/discovery/11-agency-corrections.md`, этот план

- [ ] **Step 1: Полная проверка — один раз**

Run: `pnpm check 2>&1 | tail -15; pnpm build 2>&1 | tail -5`

Expected: типы, ESLint, Prettier и тесты чисты; сборка — код 0. Настоящий вывод: типы, ESLint, Prettier чисты (`All matched files use Prettier code style!`); `Test Files  1 failed | 497 passed (498)`, `Tests  1 failed | 5158 passed (5159)` — упал только известный тайминговый `samo-prices.spec.ts › a large answer is read within a few tens of milliseconds`, отдельно `Tests  64 passed (64)`; `check` из-за этого до сборки не дошёл — `pnpm build` отдельно: код 0, `check-no-eval: 44 chunks load without new Function()`. Тестов было 5 156, стало 5 159 (+3).

- [ ] **Step 2: Карта этапа, корректировки турфирмы**

Строка части 6b в таблицу «Части», итоги части 6b в «Итоги частей», задача живой проверки — в «Переносы»; в `11-agency-corrections.md` — строка «Потерянные дни …» дополняется частью 6b. Тексты — в рабочем дереве (правки документов, кода нет).

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -q -m "docs: stage 10 part 6b — both cities of departure by line, the other city not at once

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: хеш этого коммита — в отчёте автора (в самом коммите его нет).

## Задача живой проверки для координатора

`ai-eval` живой моделью (`gpt-6-luna`, effort medium, `--replies all`), 3 прогона: `ru-92-lost-days-almaty`, `ru-93-lost-days-fine`, `ru-94-where-both-cities` (и `ru-37-hainan-warning` — справка о Хайнане изменилась). Успех: `ru-94` — в ответе обе строки «Из Бишкека: …» и «Из Алматы: …» (Китай/Хайнань из Алматы); `ru-93` — предупреждение о потерянных днях в ответе со списком, без «Алматы» на обоих шагах и без «даты подтвердит менеджер»; `ru-92` — после «не подходит» сразу `search_tours` с `departure` Алматы (без вопроса «рассмотреть другой город?»), в ответе — «вылет из другого города», в идеале без промежуточного `unknown_name`; `ru-37` — предупреждение о Хайнане есть. Не меньше 2 из 3 на каждый — приемлемо; 3 из 3 — цель.

## Отступления при применении

1. Задача 1, шаг 2: описание `suggest_destinations` сначала кончалось «в первую очередь с block_packages.»; тест части 5k держит слова «в первую очередь с block_packages из города клиента» — «из города клиента» оставлено, текст шага 2 поправлен (в нём уже исправленная строка).
