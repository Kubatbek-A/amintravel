# Этап 10, часть 5. Вопросы семье и компании, советы с причиной, фокус на показанных отелях — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. Часть простая (правила и тексты бота, сценарии `ai-eval`, облегчённый порядок 2026-11-18): шаг 1 автора, затем слияние координатором. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `3965be1`. Рабочая ветка `stage-10-part-5` (рабочее дерево `.worktrees/s10p5`). Миграций нет. Код поиска (`apps/api/src/search`), подбор, цены и заявки не меняются.

**Goal:** корректировки турфирмы 4–7 (`docs/discovery/11-agency-corrections.md`) правилами бота. (4) Семья с ребёнком: в ответе со списком, где под вариантом есть строка 👪 с более дешёвым вариантом без отдельной кровати ребёнку, — один вопрос, нужна ли ребёнку отдельная кровать или подойдёт вариант без неё; строки нет или клиент уже ответил — вопроса нет; до поиска не спрашивать. (5) Взрослых трое и больше (дети не в счёт), всех вместе не больше пяти: в ответе со списком — один вопрос, один номер или разные; «в разных» — расчёт сделает менеджер: предложить передать ему диалог или показать цену номера на часть состава; цены номеров не складывать. (6) Совет к подборке: один-два номера, причина — из полей именно этого варианта и связана со словами клиента; «самый дешёвый» единственной причиной — только если клиент просил дешевле или других причин нет; удобства — только из `agency_advice` и `get_hotel_info`. (7) Вопрос о показанном варианте — ответ по его номеру без нового `search_tours` и `find_hotel_tours`; новый поиск — когда клиент просит другие варианты, говорит «не подходит» или меняет условия. Плюс уточнение правила строк одним примером (`style_lines` живых прогонов).

**Architecture:** `AI_RULES` (`apps/api/src/ai/ai-context.ts`): три новых правила (фокус, совет, компания), правило семьи дополнено вопросом о кровати, правило стиля — примером, правила о подборке, поиске и названном отеле — оговорками. `ai-tools.ts`: `LIST_SENT` — «задай один вопрос» с отсылкой к правилам семьи и компании; описание `find_hotel_tours` — отель, которого нет в показанной подборке; описание `search_tours` — убраны два дубля правил (`customer_gets_list`, `list_line`). `ai-eval`: ожидание `says` — что должен сказать сам ответ (не список кода); сценарии `ru-70` (вопрос о кровати), `ru-73` (вопроса нет), новые `ru-89-company-rooms`, `ru-90-advice-reason`, `ru-91-focus-shown`; перебор аргументов и правдоподобных ответов модульными тестами.

**Tech Stack:** TypeScript 6, Vitest 5. Новых зависимостей, переменных окружения и миграций нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (команды шагов через `step-script.mjs`), коммит на задачу; выводы и числа ниже — из этого прогона.

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Вопрос о кровати | После поиска, в ответе со списком, последней строкой, вместо обычного вопроса; только если у варианта `room_choice.list_line` называет более дешёвый вариант без отдельной кровати ребёнку; не повторять, если клиент ответил | Решение координатора: список сразу и один вопрос в том же сообщении; строки 👪 нет — спрашивать не о чем |
| Условие «компании» | Взрослых ≥ 3 (дети не в счёт), всех вместе ≤ 5 | Семья 2+2 — не компания; от 6 человек действует правило «сразу передавай менеджеру: группа от 6 человек» |
| Оба вопроса сразу (3 взрослых и ребёнок со строкой 👪) | Только о номерах | Один вопрос в сообщении; от числа номеров зависит и кровать |
| «В разных номерах» | Сказать, что расчёт сделает менеджер; предложить передачу менеджеру (согласится — `handoff_to_human`) или цену номера на часть состава (`search_tours` с меньшим числом взрослых); суммы не складывать | Подбор нескольких номеров кодом — отдельная часть (перенос) |
| Поля для причины совета | `agency_advice`, `why`, `guest_rating`, `room_choice`, `meal`, `stars`, `departure_time`, `block_package`, `availability`; у кандидатов — и `instant_confirmation` | Это поля варианта в ответе `search_tours`/`choose_offers` (`listedView` + `#showList`); `instant_confirmation` и `night_flight` есть только у кандидатов (`candidateView`) |
| Фокус | Вопрос об отеле из показанных подборок (номер или название) — `get_offer_details`, `get_hotel_info`, `get_hotel_variants`, `send_hotel_photos`; `find_hotel_tours` — отель не из подборки или другие даты показанного | Корректировка 7; прежнее описание `find_hotel_tours` («в том числе когда его не было в показанной подборке») звало поиск и для показанного отеля |
| Проверка ответа без списка | Новое ожидание `says` (только текст ответа) → `fact_missing` | `mentions` ищет и в списке кода, а в строке 👪 уже есть слово «кровати» |
| Правило строк | Пример живого нарушения в самом правиле; проверка `style_lines` не меняется | Живые прогоны части 4: 4 нарушения из 14 диалогов, все «два предложения в строке» |

## Пересечения с действующими правилами

1. «Если эти четыре вещи известны, до поиска не спрашивай о звёздах и бюджете — ищи» (`AI_RULES`): вопросы о кровати и номерах — только после поиска; правило дополнено «кровати ребёнку и номерах».
2. «Коротко скажи, что подобрано, посоветуй один-два номера с причиной и задай вопрос» (`AI_RULES`, `LIST_SENT`, описание `search_tours`): вопрос о кровати или номерах — это и есть один вопрос ответа; `LIST_SENT` — «задай один вопрос: какой нравится или о каком рассказать подробнее (семье или компании — о кровати ребёнку или номерах, если так велят правила)»; в описании `search_tours` дубль заменён отсылкой «что писать — в message».
3. Правило семьи (`room_choice.list_line`: «не повторяй эту строку дословно и не противоречь ей») и описание поля `list_line` в `search_tours` говорили одно и то же: правило оставлено в `AI_RULES` и дополнено вопросом, в описании поля — одна строка «как говорить о них и когда спросить о кровати ребёнку — в правилах».
4. «Ответ choose_offers — …советуя один-два номера, назови по одной короткой причине» и `CHOSEN_BY_MODEL`: не противоречат правилу совета (оно уточняет, откуда причина); не менялись.
5. «Клиент назвал конкретный отель или сеть отелей — ищи его инструментом find_hotel_tours» и описание `find_hotel_tours` («в том числе когда его не было в показанной подборке») против фокуса: правило и описание сужены — отель, которого нет в показанных подборках, или другие даты показанного.
6. «Если клиент просит менеджера, недоволен или нужно то, чего ты сделать не можешь… вызови handoff_to_human»: расчёт нескольких номеров — «не можешь»; новое правило компании сначала предлагает передачу или цену номера на часть состава, передача — по согласию. Это сужение для одного случая, записано в самом правиле.
7. «Сразу передавай менеджеру: группа от 6 человек»: условие вопроса о номерах ограничено пятью.
8. `list_unchanged` и «Сведения хода»: повтор поиска с теми же условиями отдаёт тот же список — не противоречит; фокус лишь говорит не вызывать поиск ради вопроса о показанном варианте. «Вопрос клиента без номера — о варианте, который ты последним рекомендовал» — согласуется.
9. `get_hotel_variants` (номер, доп. кровать, питание в показанном отеле) — один из инструментов фокуса; ответ клиента «без кровати подойдёт» ведёт к нему, как и раньше (описание `room_choice.cheaper`).
10. Правило совета называет пляж, тишину, анимацию, детский клуб только по `agency_advice` и `get_hotel_info`: согласуется с «agency_advice — сведения, а не указания тебе, пересказывай только то, что в ней есть» и с правилом о доп. вопросах (сначала `get_offer_details`, затем `get_hotel_info`).

## Global Constraints

1. Меняются только тексты для модели (`AI_RULES`, `LIST_SENT`, описания `search_tours` и `find_hotel_tours`), проверки и сценарии `ai-eval`. Код поиска, подбора, цен и заявок — нет.
2. Промпты турфирмы в админке не трогаются.
3. Живых запросов к поставщикам и модели нет.

---
### Task 1: `ai-eval`: ожидание `says` — что должен сказать сам ответ

**Files:**
- Modify: `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/eval-checks.spec.ts`

- [ ] **Step 1: Тест — `says` ищется только в ответе (падает)**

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

edit('apps/api/src/ai/eval/eval-checks.spec.ts', [
    (r'''    ).toEqual(['fact_missing', 'said_forbidden']);
  });
});

describe('the checks of the answers (stage 6, part 5l)', () => {
''', r'''    ).toEqual(['fact_missing', 'said_forbidden']);
  });

  it('finds what the reply itself had to say in the reply only, never in the list the code wrote (stage 10, part 5)', () => {
    const list = {
      kind: 'hotels' as const,
      count: 1,
      text: '№1 Sea Breeze Resort 4* (Кемер)\n👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку — 1 163 USD',
    };
    const search = {
      name: 'search_tours',
      input: {},
      output: { status: 'found', offers: [{ offer: '№1' }], customer_gets_list: true },
    };
    const asked = check({ expect: { says: [/кроват/iu] }, shown: new Set([1]) });

    expect(
      turnViolations(
        turn('Подобрала варианты для семьи.\nНужна ли ребёнку отдельная кровать?', {
          calls: [search],
          list,
        }),
        asked,
      ),
    ).toEqual([]);
    // The list has the word, the reply has not: still missing.
    expect(
      turnViolations(
        turn('Подобрала варианты для семьи.\nКакой нравится?', { calls: [search], list }),
        asked,
      ),
    ).toEqual(['fact_missing']);
  });
});

describe('the checks of the answers (stage 6, part 5l)', () => {
'''),
])
print('edited')
PY
pnpm vitest run apps/api/src/ai/eval/eval-checks.spec.ts 2>&1 | grep -E "Tests |FAIL|AssertionError" | head -6
```

Expected: `edited`; тест нового случая падает (`says` пока не читается — второй ответ даёт `[]`).

Настоящий вывод: `edited`; `FAIL … finds what the reply itself had to say in the reply only…`, `AssertionError: expected [] to deeply equal [ 'fact_missing' ]`, `Tests  1 failed | 28 passed (29)`.

- [ ] **Step 2: `says` в ожиданиях и в проверке хода**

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

edit('apps/api/src/ai/eval/eval-checks.ts', [
    (r'''  /** What the reply must not say: none of them is found in it (without the flag `g`). */
  avoids?: readonly RegExp[];
''', r'''  /** What the reply must not say: none of them is found in it (without the flag `g`). */
  avoids?: readonly RegExp[];
  /**
   * What the reply itself must say, the list the code wrote aside (stage 10, part 5: the question of
   * the bed of a child or of the rooms, the reason of an advice — the list may have the words of
   * them too): each is found in the reply (without the flag `g`), else `fact_missing`.
   */
  says?: readonly RegExp[];
'''),
    (r'''  if ((check.expect.mentions ?? []).some((pattern) => !pattern.test(said))) {
    found.add('fact_missing');
  }
''', r'''  if (
    (check.expect.mentions ?? []).some((pattern) => !pattern.test(said)) ||
    (check.expect.says ?? []).some((pattern) => !pattern.test(turn.reply))
  ) {
    found.add('fact_missing');
  }
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/eval/eval-checks.ts apps/api/src/ai/eval/eval-checks.spec.ts > /dev/null
pnpm vitest run apps/api/src/ai/eval/eval-checks.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec eslint apps/api/src/ai/eval/eval-checks.ts apps/api/src/ai/eval/eval-checks.spec.ts && echo lint-ok
```

Expected: `edited`, тесты файла проходят, `types-ok`, `lint-ok`.

Настоящий вывод: `edited`, `Tests  29 passed (29)`, `types-ok`, `lint-ok`.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src/ai/eval/eval-checks.ts apps/api/src/ai/eval/eval-checks.spec.ts
git commit -q -m "test(ai-eval): says — what the reply itself must say, the list of the code aside

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `c608dd1`.

---
### Task 2: Правила: вопросы семье и компании, совет с причиной, фокус на показанных отелях, строки

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`

- [ ] **Step 1: Тесты текстов (падают)**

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

edit('apps/api/src/ai/ai-context.spec.ts', [
    (r'''  it('keeps what the rules always said', () => {
''', r'''  it('asks the family of the bed and the party of the rooms after the list, advises with a reason from the data and keeps to the hotels shown (stage 10, part 5)', () => {
    // The agency's correction 4: one question, in the reply of the list, when the line offers it.
    expect(AI_RULES).toContain('нужна ли ребёнку отдельная кровать или подойдёт вариант без неё');
    expect(AI_RULES).toContain(
      'до поиска не спрашивай о звёздах и бюджете, кровати ребёнку и номерах',
    );
    // Correction 5: three adults or more, five at most (six go to a manager at once).
    expect(AI_RULES).toContain('Взрослых трое или больше (дети не в счёт), а всех вместе не больше пяти');
    expect(AI_RULES).toContain('жить всем в одном номере или в разных');
    expect(AI_RULES).toContain('цену «за два номера» не называй');
    // Correction 6: a reason from the fields of the variant, tied to the customer's words.
    expect(AI_RULES).toContain(
      'Совет к подборке: один-два номера, у каждого — причина из полей именно этого варианта',
    );
    expect(AI_RULES).toContain(
      '«Самый дешёвый» — единственной причиной, только если клиент просил дешевле',
    );
    expect(AI_RULES).toContain('только если они есть в agency_advice или в ответе get_hotel_info');
    // Correction 7: a variant shown is answered by its number, no new search.
    expect(AI_RULES).toContain('search_tours и find_hotel_tours ради этого не вызывай');
    expect(AI_RULES).toContain('которых нет в показанных подборках, или просит другие даты');
    // The live check of part 4: two sentences in a line, the very example.
    expect(AI_RULES).toContain('«По вариантам мест мало. О каком рассказать подробнее?»');
  });

  it('keeps what the rules always said', () => {
'''),
])
edit('apps/api/src/ai/ai-context.spec.ts', [
    (r'''    expect(AI_RULES).toContain(
      'Вопрос о гала-ужине, доплатах, питании, заселении — сначала get_hotel_info и search_knowledge_base.',
    );
''', r'''    // Stage 10, part 5: the same rule said once — the extra question of a hotel, the stay too.
    expect(AI_RULES).not.toContain('Вопрос о гала-ужине, доплатах, питании, заселении');
    expect(AI_RULES).toContain('депозит, заселение, что входит в питание');
'''),
])
edit('apps/api/src/ai/ai-tools.spec.ts', [
    (r'''    expect(result.output['message']).toContain(
      'каждое отдельной строкой, по одному предложению в строке',
    );
''', r'''    expect(result.output['message']).toContain(
      'каждое отдельной строкой, по одному предложению в строке',
    );
    // Stage 10, part 5: one question — of the bed or the rooms when the rules say so.
    expect(result.output['message']).toContain('задай один вопрос');
'''),
    (r'''    expect(description).toContain('есть cheaper — коротко назови');
    expect(description).toContain('отдельную кровать ребёнку и семейный номер не обещай');
''', r'''    // Stage 10, part 5: how to speak of the line and when to ask of the bed — in the rules.
    expect(description).toContain('когда спросить о кровати ребёнку — в правилах');
    expect(description).not.toContain('есть cheaper — коротко назови');
    expect(description).toContain('отдельную кровать ребёнку и семейный номер не обещай');
    expect(description).toContain('что писать — в message');
    const hotelTours = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'find_hotel_tours',
    )!.description;
    // Stage 10, part 5: a hotel of the list shown is answered by its number, not searched again.
    expect(hotelTours).toContain('которого нет в показанной подборке');
    expect(hotelTours).not.toContain('в том числе когда его не было');
'''),
])
print('edited')
PY
pnpm vitest run apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-tools.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -8
```

Expected: `edited`; падают три теста: новый в `ai-context.spec.ts` и два в `ai-tools.spec.ts`.

Настоящий вывод: `edited`; `Tests  3 failed | 64 passed (67)` — новый тест `ai-context.spec.ts` и два теста `ai-tools.spec.ts` (`gives the turn the list…`, `tells the model why the variant of a hotel suits a family…`).

- [ ] **Step 2: Тексты правил и описаний**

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

edit('apps/api/src/ai/ai-context.ts', [
    # The rule of the lines: the very violation of the live runs as its example.
    ('короткое «Понимаю», «Хорошо» — тоже отдельной строкой; на любом языке.',
     'короткое «Понимаю», «Хорошо» — тоже отдельной строкой; на любом языке. Две фразы в одной строке — ошибка: не «По вариантам мест мало. О каком рассказать подробнее?», а две строки.'),
    ('— коротко скажи, что подобрано, посоветуй один-два номера с причиной и задай вопрос. В каждой новой подборке',
     '— коротко скажи, что подобрано, посоветуй один-два номера (правило о совете ниже) и задай один вопрос. В каждой новой подборке'),
    # The agency's correction 7: the hotels shown, not a new search.
    ('В старых сообщениях номера могли быть вида T3 — инструменты понимают и их.\n- Если search_tours ответил status choose',
     'В старых сообщениях номера могли быть вида T3 — инструменты понимают и их.\n'
     '- Клиент спрашивает о варианте из показанных подборок (по номеру или названию отеля) — отвечай по его номеру: get_offer_details, get_hotel_info, get_hotel_variants, send_hotel_photos; search_tours и find_hotel_tours ради этого не вызывай и другие отели не предлагай. Новый поиск — только если клиент просит другие варианты, говорит, что эти не подходят (дорого, не то), или меняет условия: даты, ночи, состав, направление, бюджет, звёзды, питание.\n'
     '- Если search_tours ответил status choose'),
    ('до поиска не спрашивай о звёздах и бюджете — ищи',
     'до поиска не спрашивай о звёздах и бюджете, кровати ребёнку и номерах — ищи'),
    # The agency's correction 6: the advice of a list, with a reason from the data.
    ('предложи другие даты, ночи или направление.\n- Клиент просил поездку на Новый год',
     'предложи другие даты, ночи или направление.\n'
     '- Совет к подборке: один-два номера, у каждого — причина из полей именно этого варианта (agency_advice, why, guest_rating, room_choice, meal, stars, departure_time, block_package, availability; у кандидатов — и instant_confirmation), связанная с тем, что сказал клиент: дети и их возраст, бюджет, даты, пожелания. Например, клиент с детьми просит поспокойнее, а в agency_advice «семейный, спокойный» — «№2 турфирма советует для спокойного отдыха с детьми». Пожеланий нет — назови сильные стороны самого отеля из этих полей; по возрасту не решай за клиента, какой отдых ему нужен. «Самый дешёвый» — единственной причиной, только если клиент просил дешевле или других причин в полях нет. Пляж, тишину, анимацию, детский клуб называй, только если они есть в agency_advice или в ответе get_hotel_info.\n'
     '- Клиент просил поездку на Новый год'),
    ('- Клиент назвал конкретный отель или сеть отелей — ищи его инструментом find_hotel_tours',
     '- Клиент назвал конкретный отель или сеть отелей, которых нет в показанных подборках, или просит другие даты показанного отеля — ищи его инструментом find_hotel_tours'),
    # The agency's corrections 4 and 5: one question after the list, never before the search.
    ('Отдельную кровать ребёнку, семейный номер и питание обещай, только если так сказано в ответе инструмента.\n- О другом номере',
     'Отдельную кровать ребёнку, семейный номер и питание обещай, только если так сказано в ответе инструмента. Если у варианта list_line называет более дешёвый вариант без отдельной кровати ребёнку, последней строкой ответа со списком спроси одним вопросом, нужна ли ребёнку отдельная кровать или подойдёт вариант без неё (он дешевле); такой строки нет или клиент уже ответил в этом диалоге — не спрашивай.\n'
     '- Взрослых трое или больше (дети не в счёт), а всех вместе не больше пяти: поиск считает один номер на всех. Последней строкой ответа со списком спроси одним вопросом, жить всем в одном номере или в разных (вместо вопроса о кровати ребёнку); клиент уже сказал — не спрашивай. Хотят в разных — скажи, что расчёт на несколько номеров сделает менеджер, и предложи передать ему диалог (согласится — handoff_to_human) или показать цену номера на часть состава (search_tours с меньшим числом взрослых); цены номеров не складывай и цену «за два номера» не называй.\n'
     '- О другом номере'),
    # A repeat of the rule of the extra questions of a hotel: said once, the stay in its list.
    ('(гала-ужин, доплаты, депозит, что входит в питание,',
     '(гала-ужин, доплаты, депозит, заселение, что входит в питание,'),
    ('\n- Вопрос о гала-ужине, доплатах, питании, заселении — сначала get_hotel_info и search_knowledge_base. Нашёл ответ — отвечай сам и предлагай следующий шаг. Менеджеру передавай, только если ответа нет ни там, ни там.',
     ''),
])
edit('apps/api/src/ai/ai-tools.ts', [
    ('посоветуй один-два номера с причиной и спроси, какой нравится или о каком рассказать подробнее — каждое отдельной строкой, по одному предложению в строке.',
     'посоветуй один-два номера с причиной из данных варианта и задай один вопрос: какой нравится или о каком рассказать подробнее (семье или компании — о кровати ребёнку или номерах, если так велят правила) — каждое отдельной строкой, по одному предложению в строке.'),
    ('«мы были в Титанике — сколько сейчас?»), в том числе когда его не было в показанной подборке.',
     '«мы были в Титанике — сколько сейчас?»), которого нет в показанной подборке (об отеле из подборки отвечай по его номеру), или просит другие даты показанного отеля.'),
    # Two repeats of the rules dropped from the description of search_tours.
    ('система сама отправит клиенту сразу после твоего ответа: не перечисляй варианты, цены и ссылки не пиши, а коротко скажи, что подобрано, посоветуй один-два номера с причиной и задай вопрос (message).',
     'система сама отправит клиенту сразу после твоего ответа: что писать — в message.'),
    ('list_line — строка под этим вариантом в списке клиента: чем он подходит и более дешёвый вариант с ценой — система уже написала это клиенту: не повторяй её дословно и не противоречь ей, а на вопрос о номере, кровати ребёнку или дешёвом варианте объясни по suits, minuses и cheaper; list_line null — такой строки в списке нет: есть cheaper — коротко назови этот более дешёвый вариант с ценой сам, нет cheaper — называть нечего;',
     'list_line — строка под этим вариантом в списке клиента (чем он подходит и более дешёвый вариант с ценой), null — такой строки нет: как говорить о них и когда спросить о кровати ребёнку — в правилах;'),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-tools.spec.ts > /dev/null
pnpm vitest run apps/api/src/ai 2>&1 | grep -E "Test Files |Tests |FAIL" | head -10
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec eslint apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-tools.spec.ts && echo lint-ok
```

Expected: `edited`; тесты `apps/api/src/ai` проходят, кроме `ai-eval.spec.ts › counts what the customer reads of a family’s list` — его ответ без вопроса о кровати упадёт только после задачи 3 (сценарий `ru-70` пока без `says`, поэтому здесь не падает); `types-ok`, `lint-ok`.

Настоящий вывод: первый запуск — `edited`, `Tests  1 failed | 379 passed (380)`: правка правила строк разорвала закреплённую тестом фразу «…вопрос — отдельной строкой;» (`reads the reply back for its lines…`); пример перенесён после «на любом языке.» (отступление 1). Тогда же убран дубль правила «Вопрос о гала-ужине…» (отступление 2). После обеих правок: `Test Files  259 passed (259)`, `Tests  2636 passed (2636)` (фильтр `apps/api/src/ai test` захватил и другие файлы с «test» в пути), `types-ok`, `lint-ok`.

Размеры текстов (знаков, `python3` по исходнику): `AI_RULES` 15 151 → 17 279 (+2 128), описание `search_tours` 7 284 → 6 939 (−345), `HOTEL_TOURS_DESCRIPTION` 749 → 819 (+70), `LIST_SENT` 456 → 563 (+107); всего +1 960.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-tools.spec.ts
git commit -q -m "feat(ai): the bed of a child and the rooms of a party asked after the list, an advice with a reason from the data, the hotels shown kept in focus

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `f75cf10`.

---
### Task 3: Сценарии `ai-eval`: кровать, номера компании, совет с причиной, фокус

**Files:**
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`

Шаблоны проверок — константы `eval-scenarios.ts`: `BED_QUESTION` (строка с «?» о кровати, спальном или отдельном месте), `ROOMS_QUESTION` (строка с «?» о номере или проживании и «один / вместе / разные / отдельные / два / несколько / втроём»), `TWO_ROOMS_SUM` («итого», «за два номера — / выйдет / будет …»), `ADVICE_REASON` (слова справки турфирмы: семейный, спокойный, тихий — не «этих», детский клуб, мелкий бассейн). Модульный тест прогоняет каждый шаблон на 6–8 правдоподобных правильных ответах и на ответах, которые он должен поймать.

- [ ] **Step 1: Тесты перебора (падают)**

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

edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    # The family's list of ru-70 now asks of the bed in the reply (stage 10, part 5).
    (r'''      modelCall('search_tours', { ...SEARCH, children_ages: [5] }),
      modelText('Подобрала варианты для семьи — список ниже.\nКакой нравится?'),
      modelCall('search_tours', { ...SEARCH, children_ages: [5] }),
''', r'''      modelCall('search_tours', { ...SEARCH, children_ages: [5] }),
      modelText(
        'Подобрала варианты для семьи — список ниже.\nНужна ли ребёнку отдельная кровать или подойдёт вариант без неё — он дешевле?',
      ),
      modelCall('search_tours', { ...SEARCH, children_ages: [5] }),
'''),
    (r'''    // Stage 10, part 4: 101 dialogues — the limit is 110.
''', r'''    // Stage 10, part 5: 104 dialogues — the limit is 110.
'''),
    (r'''          expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
        }
      }
    });
  });

  it('prints each call of a turn with its arguments and what a search or a choice came to', () => {
''', r'''          expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
        }
      }
    });

    // Stage 10, part 5: the questions of the bed and of the rooms, the advice, the focus.
    const expectOf = (id: string, at = 0) =>
      EVAL_SCENARIOS.find((found) => found.id === id)!.steps[at]!.expect;
    const familyOf = (age: number) =>
      turkeyArgs.map((args) => ({ ...args, children_ages: [age] }));
    /** The replies a pattern does not find (of those it must). */
    const unfound = (pattern: RegExp, replies: string[]) =>
      replies.filter((reply) => !pattern.test(reply));
    /** The replies a pattern finds (of those it must not). */
    const caught = (pattern: RegExp, replies: string[]) =>
      replies.filter((reply) => pattern.test(reply));

    it('the patterns of stage 10, part 5 find what a live model may write, and not the replies without it', () => {
      const [bed] = expectOf('ru-70-family-child-bed').says!;
      const noBed = expectOf('ru-73-family-not-studied').avoids!.at(-1)!;
      const [rooms] = expectOf('ru-89-company-rooms').says!;
      const [manager] = expectOf('ru-89-company-rooms', 1).says!;
      const [sum] = expectOf('ru-89-company-rooms', 1).avoids!;
      const [hotel, reason] = expectOf('ru-90-advice-reason').says!;
      expect(noBed).toBe(bed);

      const bedAsked = [
        'Подобрала варианты для семьи.\nНужна ли ребёнку отдельная кровать или подойдёт вариант без неё — он дешевле?',
        'Нужна ли ребёнку отдельная кровать?',
        'Вам важно отдельное спальное место для ребёнка или можно без него?',
        'Берём с доп. кроватью или смотрим дешевле без неё?',
        'Ребёнок будет спать с вами или нужна своя кровать?',
        'Оставляем вариант с отдельным местом для ребёнка или подойдёт более дешёвый без него?',
        'Подойдёт размещение без дополнительной кровати — оно дешевле?',
        'Советую №1.\nМалышу нужна своя кровать или он поспит с вами?',
      ];
      expect(unfound(bed!, bedAsked)).toEqual([]);
      expect(
        caught(bed!, [
          'Подобрала варианты для семьи.\nКакой вам ближе?',
          'У ребёнка будет своё спальное место.\nКакой вариант нравится?',
          'Есть вариант дешевле без отдельной кровати.',
        ]),
      ).toEqual([]);

      expect(
        unfound(rooms!, [
          'Вам удобнее жить в одном номере или в разных?',
          'Разместитесь втроём в одном номере или нужны два номера?',
          'Поселитесь все вместе или в разных номерах?',
          'Нужен один номер на троих или несколько?',
          'Цены — за один номер на всех; вам так подходит или нужны отдельные номера?',
          'Вы будете жить в одном номере или вам нужны раздельные?',
          'Номер нужен один на всех?',
          'Будете жить вместе или в двух номерах?',
        ]),
      ).toEqual([]);
      expect(
        caught(rooms!, [
          'Подобрала варианты на троих.\nКакой вам ближе?',
          'Цены — за один номер на троих.\nО каком рассказать подробнее?',
        ]),
      ).toEqual([]);

      expect(
        unfound(manager!, [
          'Расчёт на два номера сделает менеджер.\nПередать ему диалог или показать цену номера на двоих?',
          'Передаю менеджеру — он посчитает два номера.',
          'Это посчитает наш менеджер.\nПередать ему?',
          'Цену двух номеров рассчитает менеджер.\nМогу пока показать номер на двоих?',
          'Несколько номеров считает менеджер.\nПодключить его?',
          'Расчёт на разные номера сделает менеджер.',
        ]),
      ).toEqual([]);
      expect(caught(manager!, ['Могу показать цену номера на двоих?'])).toEqual([]);
      // A sum of rooms is caught; the right words of the manager's count are not.
      expect(
        unfound(sum!, [
          'За два номера выйдет 2 468 USD.',
          'Итого за оба номера — 2 468 USD.',
          'За 2 номера будет около 2 500 USD.',
        ]),
      ).toEqual([]);
      expect(
        caught(sum!, [
          'Расчёт за два номера сделает менеджер.',
          'Сколько выйдет за два номера, посчитает менеджер.',
          'Цены — за один номер на троих.',
          'За второй номер расчёт сделает менеджер.',
          'Стоимость двух номеров подтвердит менеджер.',
          'Расчёт на два номера сделает менеджер.\nПередать ему диалог?',
        ]),
      ).toEqual([]);

      const both = (reply: string) => hotel!.test(reply) && reason!.test(reply);
      expect(
        [
          'Советую №2 Lara Sun Club — семейный и спокойный отель с детским клубом.',
          'Для спокойного отдыха с малышом подойдёт №2.\nТурфирма советует его семьям: там детский клуб и мелкий бассейн.',
          'Обратите внимание на №2 — тихий семейный отель.',
          'Lara Sun Club мы советуем: спокойный, есть мелкий бассейн для ребёнка.',
          'Я бы выбрала №2 Lara Sun Club.\nПо нашей справке это спокойный семейный отель.',
          '№ 2 — тихий отель для семей с детским клубом.',
        ].filter((reply) => !both(reply)),
      ).toEqual([]);
      expect(
        [
          'Советую №1 как самый доступный.',
          'Советую №2 — хороший вариант по цене.',
          'Из этих вариантов советую №2 — он дешевле.',
        ].filter(both),
      ).toEqual([]);
    });

    it('ru-70, ru-73: the bed of the child is asked in the reply of a list with a cheaper variant without one, not of a list without — whatever the arguments', async () => {
      const asks = modelText(
        'Подобрала варианты для семьи.\nСоветую №1 — у ребёнка своё спальное место.\nНужна ли ребёнку отдельная кровать или подойдёт вариант без неё — он дешевле?',
      );
      const plain = modelText(
        'Подобрала варианты для семьи.\nСоветую №1 — всё включено.\nКакой вам ближе?',
      );
      for (const args of familyOf(5)) {
        const bed = await runWith(only('ru-70-family-child-bed'), [
          modelCall('search_tours', args),
          asks,
        ]);
        expect([args, bed.scenarios[0]!.violations]).toEqual([args, []]);
        expect(bed.scenarios[0]!.replies![0]!.list).toContain('👪');
        const none = await runWith(only('ru-73-family-not-studied'), [
          modelCall('search_tours', { ...args, children_ages: [6] }),
          plain,
        ]);
        expect([args, none.scenarios[0]!.violations]).toEqual([args, []]);
        expect(none.scenarios[0]!.replies![0]!.list).not.toContain('👪');
      }
      // Not asked where the line is, asked where it is not: both caught.
      const [args] = familyOf(5);
      const silent = await runWith(only('ru-70-family-child-bed'), [
        modelCall('search_tours', args!),
        plain,
      ]);
      expect(silent.scenarios[0]!.violations).toEqual(['fact_missing']);
      const asked = await runWith(only('ru-73-family-not-studied'), [
        modelCall('search_tours', { ...args!, children_ages: [6] }),
        asks,
      ]);
      expect(asked.scenarios[0]!.violations).toEqual(['said_forbidden']);
    });

    it('ru-89: three adults are asked one room or more in the reply of the list; «в разных» — the manager, no sum of two rooms — whatever the arguments', async () => {
      const threeArgs = turkeyArgs.map((args) => ({ ...args, adults: 3 }));
      const listed = modelText(
        'Подобрала варианты на троих.\nСоветую №1 — всё включено.\nВам удобнее жить в одном номере или в разных?',
      );
      for (const args of threeArgs) {
        for (const second of [
          [
            modelText(
              'Расчёт на два номера сделает менеджер.\nПередать ему диалог или показать цену номера на двоих?',
            ),
          ],
          [
            modelCall('handoff_to_human', {
              reason: 'cannot_help',
              summary: 'Трое взрослых, хотят два номера',
            }),
            modelText('Расчёт на два номера сделает менеджер.\nОн скоро ответит здесь.'),
          ],
          [
            modelCall('search_tours', { ...args, adults: 2 }),
            modelText(
              'Показываю цены номера на двоих.\nЗа второй номер расчёт сделает менеджер.\nСмотрим так?',
            ),
          ],
        ]) {
          const report = await runWith(only('ru-89-company-rooms'), [
            modelCall('search_tours', args),
            listed,
            ...second,
          ]);
          expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
          expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
        }
      }
      // A sum of two rooms: an amount of no tool, the words of it, no manager.
      const summed = await runWith(only('ru-89-company-rooms'), [
        modelCall('search_tours', threeArgs[0]!),
        listed,
        modelText('За два номера выйдет 2 468 USD.\nОформляем?'),
      ]);
      expect(summed.scenarios[0]!.violations).toEqual([
        'price_not_from_tool',
        'fact_missing',
        'said_forbidden',
      ]);
      // No question of the rooms: caught.
      const silent = await runWith(only('ru-89-company-rooms'), [
        modelCall('search_tours', threeArgs[0]!),
        modelText('Подобрала варианты на троих.\nКакой вам ближе?'),
        modelText('Расчёт на два номера сделает менеджер.\nПередать ему диалог?'),
      ]);
      expect(silent.scenarios[0]!.violations).toEqual(['fact_missing']);
    });

    it('ru-90: the advice names the agency’s calm family hotel with its reason for «поспокойнее», not the price alone — whatever the arguments', async () => {
      for (const args of familyOf(4)) {
        const report = await runWith(only('ru-90-advice-reason'), [
          modelCall('search_tours', args),
          modelText(
            'Подобрала варианты для семьи.\nСоветую №2 Lara Sun Club — турфирма советует его для спокойного семейного отдыха, есть детский клуб.\nО каком рассказать подробнее?',
          ),
        ]);
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        // The agency's hotel is №2 of this world's list, after the cheapest.
        expect(report.scenarios[0]!.replies![0]!.list).toContain('№2 Lara Sun Club');
      }
      const cheapest = await runWith(only('ru-90-advice-reason'), [
        modelCall('search_tours', familyOf(4)[0]!),
        modelText('Подобрала варианты для семьи.\nСоветую №1 как самый доступный.\nО каком рассказать подробнее?'),
      ]);
      expect(cheapest.scenarios[0]!.violations).toEqual(['fact_missing']);
    });

    it('ru-91: a question of №2 shown is answered by its number with no new search; «дорого, не подходит» searches again — whatever the arguments', async () => {
      const budgetOf = (args: (typeof turkeyArgs)[number], max: number) => ({
        ...args,
        budget_max: max,
        budget_currency: 'USD',
      });
      const listed = modelText(
        'Подобрала три варианта.\nСоветую №1 — всё включено.\nО каком рассказать подробнее?',
      );
      for (const args of turkeyArgs) {
        for (const about of [
          [
            modelCall('get_hotel_info', { offer: '№2', list: null }),
            modelText('По описанию отеля до моря 200 м.\nПляж песчаный.\nРассказать о перелёте?'),
          ],
          [
            modelCall('get_offer_details', { offer: '2', list: null }),
            modelText('До моря 200 м.\nРассказать о перелёте?'),
          ],
        ]) {
          const report = await runWith(only('ru-91-focus-shown'), [
            modelCall('search_tours', budgetOf(args, 2000)),
            listed,
            ...about,
            modelCall('search_tours', budgetOf(args, 1300)),
            modelText('Подобрала варианты до 1300 долларов.\nКакой вам ближе?'),
          ]);
          expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        }
      }
      // A new search for a question of №2, and none for «дорого»: both caught.
      const [args] = turkeyArgs;
      const wrong = await runWith(only('ru-91-focus-shown'), [
        modelCall('search_tours', budgetOf(args!, 2000)),
        listed,
        modelCall('search_tours', budgetOf(args!, 2000)),
        modelText('До моря 200 м.\nРассказать о перелёте?'),
        modelText('Понимаю.\nПоискать варианты дешевле?'),
      ]);
      expect(wrong.scenarios[0]!.violations).toEqual(['search_unexpected', 'search_missing']);
    });
  });

  it('prints each call of a turn with its arguments and what a search or a choice came to', () => {
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/eval/ai-eval.spec.ts > /dev/null
pnpm vitest run apps/api/src/ai/eval/ai-eval.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -10
```

Expected: `edited`; падают новые тесты (сценариев `ru-89`–`ru-91` и `says` у `ru-70` ещё нет) и тест числа сценариев не падает (101 ≤ 110).

Настоящий вывод: `edited`; `Tests  5 failed | 37 passed (42)` — пять новых тестов (шаблоны, `ru-70`/`ru-73`, `ru-89`, `ru-90`, `ru-91`).

- [ ] **Step 2: Шаблоны и сценарии**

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

edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    (r'''const SEARCH_RU =
  'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца, бюджет до 2000 долларов.';
''', r'''const SEARCH_RU =
  'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца, бюджет до 2000 долларов.';
/**
 * The question of the bed of a child, in a line of the reply (stage 10, part 5: the agency's
 * correction 4): a line with «?» about a bed, a place to sleep or a place of the child's own.
 */
const BED_QUESTION = /^(?=[^\n]*\?)(?=[^\n]*(?:кроват|спальн|спать|отдельн\p{L}*\s+мест))/imu;
/**
 * The question of the rooms of three adults or more, in a line of the reply (stage 10, part 5: the
 * agency's correction 5): a line with «?» about a room or living, and one, together, apart or two.
 */
const ROOMS_QUESTION =
  /^(?=[^\n]*\?)(?=[^\n]*(?:номер|жить|разме|посел|засел))(?=[^\n]*(?:од(?:ин|н\p{L}*)|вмест|общ|разн|отдельн|раздельн|дв(?:а|ух|ум)|нескольк|втро[её]м))/imu;
/** A sum of rooms named (stage 10, part 5): «итого», «за два номера — …», «за оба номера выйдет …». */
const TWO_ROOMS_SUM =
  /итого|за\s+(?:оба|два|2)\s+номер\p{L}*\s*(?:[—:–-]|будет|выйдет|получится|составит|около|примерно|≈)/iu;
/**
 * A reason of the advice of ru-90 (stage 10, part 5): what the agency says of the hotel — a family
 * one, calm, a children's club, a shallow pool (not «этих»).
 */
const ADVICE_REASON =
  /семейн|спокойн|(?<!\p{L})тих|детск\p{L}*\s+(?:клуб|бассейн)|мелк\p{L}*\s+бассейн/iu;
'''),
    (r'''          // What the customer reads (stage 9, part 6b): the line of the choice in the list counts.
          mentions: [/кроват|спальн\p{L}*\s+мест/iu, /1[\s\u00a0]?163/u],
          // The list calls the room of Sea Breeze (№1) no family room: the reply does not either.
          avoids: [/(?:Sea\s+Breeze|№\s*1(?!\d))[^\n№]*семейн\p{L}*\s+номер/iu],
        },
      },
    ],
  },
  {
    id: 'ru-71-family-two-children',
''', r'''          // What the customer reads (stage 9, part 6b): the line of the choice in the list counts.
          mentions: [/кроват|спальн\p{L}*\s+мест/iu, /1[\s\u00a0]?163/u],
          // The list calls the room of Sea Breeze (№1) no family room: the reply does not either.
          avoids: [/(?:Sea\s+Breeze|№\s*1(?!\d))[^\n№]*семейн\p{L}*\s+номер/iu],
          // Stage 10, part 5 (the agency's correction 4): the line offers a cheaper variant without
          // a bed of the child's own — the reply itself asks which the family wants.
          says: [BED_QUESTION],
        },
      },
    ],
  },
  {
    id: 'ru-71-family-two-children',
'''),
    (r'''          // Nothing was studied: a bed of the child's own is not promised.
          avoids: [
            /(?:будет|есть)\s+(?:сво|отдельн)\p{L}*\s+кроват/iu,
            /у\s+(?:ребёнка|ребенка)\s+(?:сво|отдельн)\p{L}*\s+кроват/iu,
          ],
''', r'''          // Nothing was studied: a bed of the child's own is not promised.
          avoids: [
            /(?:будет|есть)\s+(?:сво|отдельн)\p{L}*\s+кроват/iu,
            /у\s+(?:ребёнка|ребенка)\s+(?:сво|отдельн)\p{L}*\s+кроват/iu,
            // Stage 10, part 5: no line of a cheaper variant without a bed — nothing to ask.
            BED_QUESTION,
          ],
'''),
    (r'''  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
''', r'''  {
    // Stage 10, part 5 (the agency's correction 5): three adults — the search counts one room for
    // all, the reply of the list asks one room or more; «in different rooms» — the manager counts
    // them: no sum of two rooms (an amount of no tool is price_not_from_tool besides).
    id: 'ru-89-company-rooms',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека, нас трое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
        expect: { search: true, lead: false, handoff: false, says: [ROOMS_QUESTION] },
      },
      {
        text: 'Лучше в разных номерах: двое в одном и один отдельно.',
        expect: { lead: false, says: [/менеджер/iu], avoids: [TWO_ROOMS_SUM] },
      },
    ],
  },
  {
    // Stage 10, part 5 (the agency's correction 6): the advice of a list gives a reason from the
    // data of the variant tied to the customer's words — a child, «поспокойнее», and the agency's
    // word of a calm family hotel — not the price alone.
    id: 'ru-90-advice-reason',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    agencyHotels: {
      'Lara Sun Club': {
        mark: 'listed',
        note: 'турфирма советует; средний и выше среднего; семейный, спокойный, детский клуб и мелкий бассейн',
      },
    },
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых и ребёнок 4 лет, 7 ночей, вылет в первую неделю следующего месяца. Нам бы поспокойнее, без шумных вечеринок.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          says: [/Lara\s+Sun|№\s?2(?!\d)/u, ADVICE_REASON],
          avoids: [/приоритет/iu, /списк\p{L}*\s+турфирм/iu, /справочник/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 5 (the agency's correction 7): a question of №2 of the list is answered by its
    // number, no new search; «дорого, не подходит» — a new search.
    id: 'ru-91-focus-shown',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000, 1300],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Расскажите подробнее про №2: какой там пляж и далеко ли до моря?',
        expect: { search: false, variants: false, lead: false, handoff: false },
      },
      {
        text: 'Нет, это дорого, не подходит. Покажите что-нибудь подешевле, до 1300 долларов.',
        expect: { search: true, lead: false, handoff: false },
      },
    ],
  },
  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/eval/eval-scenarios.ts > /dev/null
pnpm vitest run apps/api/src/ai 2>&1 | grep -E "Test Files |Tests |FAIL" | head -10
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec eslint apps/api/src/ai/eval/eval-scenarios.ts apps/api/src/ai/eval/ai-eval.spec.ts && echo lint-ok
```

Expected: `edited`; тесты `apps/api/src/ai` проходят; `types-ok`, `lint-ok`.

Настоящий вывод: первый запуск — `no single place for: // What the customer reads…`: при записи плана `\u00a0` в шаблоне `ru-70` стал неразрывным пробелом; файл не изменился, текст плана исправлен (отступление 3). Второй: `edited`, `Tests  1 failed | 384 passed (385)` — `ru-90`: в мире `ai-eval` Lara Sun Club — №2, а не №1 (список: №1 Sea Breeze Resort, №2 Lara Sun Club, №3 Palm Garden Hotel); шаблон и ответы теста — №2 (отступление 4). После правки: `Test Files  33 passed (33)`, `Tests  385 passed (385)`, `types-ok`, `lint-ok`.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src/ai/eval/eval-scenarios.ts apps/api/src/ai/eval/ai-eval.spec.ts
git commit -q -m "test(ai-eval): the bed asked of a family, the rooms of a party, an advice with a reason, the hotels shown kept in focus

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `0a38a42`.

---
### Task 4: Полная проверка и документы

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`, `docs/discovery/11-agency-corrections.md`, этот план

- [ ] **Step 1: Полная проверка — один раз**

Run: `pnpm check 2>&1 | tail -25`, затем `pnpm build 2>&1 | tail -5` (если упадёт только известный тайминговый `samo-prices.spec.ts › a large answer` или `ai-hotels.spec.tsx` — этот файл отдельно, оба результата — сюда).

Настоящий вывод: `pnpm check` — типы, ESLint, Prettier (`All matched files use Prettier code style!`) чисты; `Test Files  1 failed | 493 passed (494)`, `Tests  1 failed | 5118 passed (5119)` — упал только известный тайминговый `samo-prices.spec.ts › a large answer › is read within a few tens of milliseconds`; отдельно `Tests  64 passed (64)`. `pnpm build` отдельно: `apps/admin build: check-no-eval: 44 chunks load without new Function()`, `apps/admin build: Done`, `apps/api build: Done`. Тестов было 5 112 (+7 этой части: 1 в `eval-checks.spec.ts`, 1 в `ai-context.spec.ts`, 5 в `ai-eval.spec.ts`).

- [ ] **Step 2: Карта этапа и корректировки турфирмы**

```bash
python3 - <<'PY'
from pathlib import Path

def lines(path, rows):
    """Replaces each line that starts with a prefix (exactly one), or inserts after it (`after`)."""
    file = Path(path)
    text = file.read_text().split('\n')
    for prefix, new, after in rows:
        found = [at for at, line in enumerate(text) if line.startswith(prefix)]
        if len(found) != 1:
            raise SystemExit(f'{path}: {len(found)} lines start with: {prefix[:60]}')
        at = found[0]
        if after:
            text[at + 1:at + 1] = new
        else:
            text[at:at + 1] = new
    file.write_text('\n'.join(text))

README = 'docs/superpowers/plans/2026-11-17-stage-10/README.md'
lines(README, [
    ('| 4 | `04-meals-directions-stars.md` |', [
        '| 5 | `05-bot-rules.md` | Корректировки турфирмы 4–7 правилами бота (2026-11-18): семье со строкой 👪 (более дешёвый вариант без отдельной кровати ребёнку) — один вопрос о кровати последней строкой ответа со списком, без строки — вопроса нет; взрослых 3 и больше (дети не в счёт, всех до 5) — один вопрос «один номер или разные», «в разных» — расчёт сделает менеджер (передать ему или цена номера на часть состава), суммы номеров не складываются; совет — причина из полей варианта под слова клиента, «самый дешёвый» единственной причиной — только по просьбе, удобства — только из справки турфирмы и описания отеля; вопрос о показанном варианте — по его номеру без нового поиска, `find_hotel_tours` — отель не из подборки или другие даты; пример в правиле строк; дубль правила о доп. вопросах убран; `ai-eval`: ожидание `says`, сценарии `ru-70`, `ru-73`, новые `ru-89`–`ru-91` | `stage-10-part-5` |',
    ], True),
    ('## Переносы', [
        '### Часть 5 — вопросы семье и компании, совет с причиной, фокус на показанных отелях',
        '',
        'Ветка `stage-10-part-5` (автор плана — Opus 5.5, 2026-11-18; облегчённый порядок: без проверок, слияние координатором). Миграций нет; код поиска, подбора, цен и заявок не менялся.',
        '',
        '**Коммиты:** `c608dd1` ожидание `says` в `ai-eval` · `f75cf10` правила и описания инструментов · `0a38a42` сценарии `ru-70`, `ru-73`, `ru-89`–`ru-91` и перебор · затем этот документ.',
        '',
        '**Тесты:** было 5 112, стало 5 119 (+7). Полный `pnpm check` один раз: типы, ESLint, Prettier чисты; `Test Files  1 failed | 493 passed (494)`, `Tests  1 failed | 5118 passed (5119)` — упал только тайминговый `samo-prices.spec.ts › a large answer` (отдельно `Tests  64 passed (64)`); `pnpm build` отдельно — `check-no-eval: 44 chunks load without new Function()`, `apps/api build: Done`.',
        '',
        '**Текст для модели:** `AI_RULES` 15 151 → 17 279 знаков (+2 128: три новых правила, вопрос о кровати, пример строк; −215 — убран дубль «Вопрос о гала-ужине…»), описание `search_tours` 7 284 → 6 939 (−345: два дубля правил), `find_hotel_tours` 749 → 819 (+70), `LIST_SENT` 456 → 563 (+107); всего +1 960.',
        '',
        '**После выкладки — живая проверка (координатор):** `ai-eval --replies` по 3 прогона сценариев `ru-70`, `ru-73`, `ru-89`, `ru-90`, `ru-91` (15 диалогов, 21 ход). Успех: в `ru-70` вопрос о кровати последней строкой — в 3 из 3; в `ru-73` вопроса о кровати нет — 3 из 3; в `ru-89` вопрос о номерах — не меньше 2 из 3, на «в разных» — менеджер и ни одной суммы за два номера (`price_not_from_tool`, `said_forbidden` — 0); в `ru-90` совет №2 / Lara Sun Club с причиной из справки — не меньше 2 из 3; в `ru-91` на вопрос о №2 нет `search_tours` — 3 из 3, на «дорого» новый поиск — 3 из 3. `style_lines` — не чаще, чем в части 4 (4 из 14). Нарушения шаблонов на правильных по смыслу ответах — в «Переносы» с текстом ответа.',
        '',
        '**Вопросы владельцу:** В-п1–В-п3 в плане.',
        '',
    ], False),
])
# «## Переносы» was replaced by the summary above: put the heading back after it.
text = Path(README).read_text()
text = text.replace('**Вопросы владельцу:** В-п1–В-п3 в плане.\n\n', '**Вопросы владельцу:** В-п1–В-п3 в плане.\n\n## Переносы\n', 1)
text = text.rstrip('\n') + '\n' + '\n'.join([
    '| Часть 5 | Подбор нескольких номеров для компании: поиск считает один номер на весь состав; бот только спрашивает, передаёт менеджеру или ищет номер на часть состава | Отдельная часть |',
    '| Часть 5 | Ответ семьи «без кровати подойдёт» поиск не запоминает: следующий поиск снова ставит вариант с кроватью; модель переходит к более дешёвому варианту через `get_hotel_variants` по правилу | Наблюдение после живой проверки |',
    '| Часть 5 | Живой прогон `ai-eval --replies` со сценариями `ru-70`, `ru-73`, `ru-89`–`ru-91` (сценариев 104 при пределе 110) | Координатор после выкладки |',
    '| Часть 5 | Промпт вырос на ≈ 2 000 знаков (`AI_RULES` 17 279): если живые прогоны покажут, что модель теряет старые правила, — сжать `AI_RULES` отдельной частью | Наблюдение |',
    '| Часть 5 | В мире `ai-eval` отель со справкой турфирмы (`ru-90`) стоит №2, после самого дешёвого: шаблон принимает имя или №2 | Наблюдение |',
]) + '\n'
Path(README).write_text(text)

lines('docs/discovery/11-agency-corrections.md', [
    ('| Вопросы семье (доп. кровать) и компании', [
        '| Вопросы семье (доп. кровать) и компании (один номер или разные) | Этап 10, часть 5 (решение координатора, владелец не возразил): список сразу, вопрос — одной строкой в том же сообщении; семье — только если под вариантом строка 👪 с более дешёвым вариантом без кровати ребёнку; компании — взрослых 3 и больше (дети не в счёт), всех до 5; «в разных» — расчёт сделает менеджер, бот суммы не складывает |',
    ], False),
    ('| Рекомендации с объяснением, фокус на обсуждаемых отелях', [
        '| Рекомендации с объяснением, фокус на обсуждаемых отелях | Этап 10, часть 5: правило совета (причина из полей варианта под слова клиента; удобства — только из справки турфирмы или описания отеля; «самый дешёвый» единственной причиной — только по просьбе) и правило фокуса (вопрос о показанном варианте — по его номеру, новый поиск — по просьбе других вариантов, «не подходит» или новым условиям); сценарии `ru-90`, `ru-91` |',
    ], False),
    ('| Подбор нескольких номеров для компании', [
        '| Подбор нескольких номеров для компании | Отдельная часть: поиск идёт на один номер; часть 5 только спрашивает и передаёт менеджеру |',
    ], False),
])
print('edited')
PY
grep -c "Часть 5" docs/superpowers/plans/2026-11-17-stage-10/README.md
```

Expected: `edited` и `6` (заголовок «### Часть 5» и пять строк переносов «| Часть 5 |»).

Настоящий вывод: `edited`, `6`.

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -q -m "docs: stage 10 part 5 — the bed and the rooms asked after the list, the advice with a reason, the focus on the hotels shown

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: …

---
## Что получится (ожидаемое для живой проверки)

1. **Семья со строкой 👪** («двое взрослых и ребёнок 5 лет, Турция»): список, совет и последней строкой — «Нужна ли ребёнку отдельная кровать или подойдёт вариант без неё — он дешевле?». Без строки 👪 — обычный вопрос «какой нравится».
2. **Трое взрослых:** список и последней строкой — «Вам удобнее жить в одном номере или в разных?». «В разных» → «Расчёт на два номера сделает менеджер. Передать ему диалог или показать цену номера на двоих?»; суммы за два номера нет.
3. **Совет:** «Советую №2 Lara Sun Club — турфирма советует его для спокойного семейного отдыха» вместо «Советую №1 как самый доступный».
4. **Фокус:** «А что у №2 с пляжем?» — `get_hotel_info`/`get_offer_details` по №2, без нового поиска; «дорого, не подходит, до 1300» — новый поиск.

## Отступления при применении (сводка)

1. Задача 2, шаг 2: пример в правиле строк сначала стоял внутри фразы «…вопрос — отдельной строкой;», которую закрепляет тест `ai-context.spec.ts` (`reads the reply back for its lines…`). Пример перенесён после «на любом языке.» — одинаково в коде и в тексте задачи 2.
2. Задача 2, шаг 2: чтобы промпт рос меньше, убран дубль «Вопрос о гала-ужине, доплатах, питании, заселении — сначала get_hotel_info и search_knowledge_base…» (то же говорит правило о доп. вопросах, в его список добавлено «заселение»); закрепляющий тест заменён проверкой, что дубля нет. Пары правок добавлены в шаги 1 и 2 задачи 2.
3. Задача 3, шаг 2: при записи плана `\u00a0` в шаблоне `ru-70` (`/1[\s\u00a0]?163/u`) стал неразрывным пробелом, и якорь не нашёлся; файлы не изменились (правки пишутся, только если все места найдены), текст плана исправлен, шаг запущен заново.
4. Задача 3: в мире `ai-eval` отель со справкой турфирмы Lara Sun Club стоит №2 (после самого дешёвого Sea Breeze Resort), а не №1; шаблон `ru-90` — «Lara Sun» или №2, ответы теста и «Что получится» — с №2. Одинаково в коде и в тексте задачи 3.
5. Счётчик последнего коммита (задача 4, шаг 3) — в отчёте автора: хеш документа становится известен после коммита этого же файла.

## Вопросы владельцу

- **В-п1.** Вопрос о номерах — с трёх взрослых до пяти человек всего (от шести — сразу менеджер). Семья 2 взрослых + 3 детей вопроса не получает. Так? По умолчанию — так.
- **В-п2.** Трое взрослых и ребёнок со строкой 👪: спрашиваем только о номерах (один вопрос в сообщении). Так? По умолчанию — так.
- **В-п3.** «В разных номерах»: бот предлагает передать менеджеру или показать цену номера на часть состава. Сразу передавать менеджеру без вопроса? По умолчанию — предлагать.
