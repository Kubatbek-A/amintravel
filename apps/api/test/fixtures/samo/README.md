# Ответы SAMO для тестов

Тестовый сервер SAMO (`../../support/fake-samo-server.ts`) отдаёт файл `<Action>.json` этой папки на запрос `action=<Action>`, если тест не задал ответ сам.

Все файлы здесь **производные**: собраны из примеров официальной документации SAMO (`docs/discovery/samples/samo-docs/`), а не получены от живых API поставщиков. В части 7 этапа 2 они заменяются обезличенными ответами живых API Kompas и Crystal Bay.

## Как XML-пример становится JSON

JSON-пример в документации есть только у `SearchTour_TOWNFROMS`. Для остальных справочников JSON собран из XML-примера страницы метода по правилу, которое документация показывает для JSON (страницы `onlinest:api` и `onlinest:api:processing`; справочник, раздел 1):

- список `<items><item>…</item></items>` — массив объектов прямо под именем метода, без обёртки `items`; вложенный список (`<districts><items>…`) — массив под именем элемента, пустой элемент списка (`<districts></districts>`) — пустой массив;
- каждое значение — строка, как в JSON-примере `SearchTour_TOWNFROMS` (`"id": "2"`); пустой элемент (`<restrict></restrict>`, `<latitude/>`) — пустая строка `""`;
- порядок элементов и полей — как в XML; комментарии XML (`<!-- Доступно с версии … -->`) не переносятся.

| Файл                        | Источник                                                                                                                       | Что изменено                                                                                                                                                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SearchTour_TOWNFROMS.json` | `docs/discovery/samples/samo-docs/SearchTour_TOWNFROMS.api-page.json` — пример «Формат ответа» JSON со страницы `onlinest:api` | только отступы (Prettier); данные те же. Поля `stateFromKey` и `stateFromName` из XML-примера страницы метода (`SearchTour_TOWNFROMS.doc.xml`) не добавлены: какой набор полей отдают поставщики, покажет часть 7                                              |
| `SearchTour_STATES.json`    | `SearchTour_STATES.doc.xml` (страница `onlinest:api:searchtour:states`)                                                        | XML → JSON по правилу выше. `nameAlt` в примере нет: `name` здесь по-русски                                                                                                                                                                                    |
| `SearchTour_TOWNS.json`     | `SearchTour_TOWNS.doc.xml` (`onlinest:api:searchtour:towns`)                                                                   | XML → JSON по правилу выше                                                                                                                                                                                                                                     |
| `SearchTour_MEALS.json`     | `SearchTour_MEALS.doc.xml` (`onlinest:api:searchtour:meals`)                                                                   | XML → JSON по правилу выше                                                                                                                                                                                                                                     |
| `SearchTour_HOTELS.json`    | `SearchTour_HOTELS.doc.xml` (`onlinest:api:searchtour:hotels`)                                                                 | XML → JSON по правилу выше. В XML-примере ошибка — `<registry_date>20260403</registry_url>`: перенесено как поле `registry_date` со значением `"20260403"`. Поля `registry_*` есть не у всех отелей — у остальных ключа нет, как в XML (справочник, вопрос 21) |

Большие справочники (тысячи отелей на направление) в файлы не кладутся: тесты синхронизации и объёма строят их сами.
