# Booking — пошаговое бронирование заявки через API (билеты, страховки, доп. услуги, туры)

Страниц: 27. Исходники: `pages/booking/`.

Методов с описанием: 21 (остальные 6 страниц — сценарии, ошибки, типы полей, Postman). Ещё три страницы, на которые ссылается главная (`Booking:GetHotels`, `Booking:SetHotel`, `Booking:HotelUsecases`), в вики не существуют — сервер отдаёт заглушку «Эта страница ещё не существует». В копии их нет, они перечислены в `MANIFEST.md` как отсутствующие.

## Коротко

- Раздел в вики называется «Новые методы бронирования (2024.11)». Бронирование идёт шагами вокруг одной «черновой» заявки, которую везде называют по `claim_guid`.
- Первым всегда вызывается `Booking_Init` с `cat_claim` — это `id` предложения из поиска (`Tickets_PRICES`, `Insures_Prices`, `Services_Prices`). Он возвращает `claim_guid`, который передаётся во все остальные методы.
- Основная схема (`usecases.txt`): `Booking_Init` -> `Booking_GetFreights` -> `Booking_SetFreight` -> `Booking_UpdatePeople` -> `Booking_CalcClaim` -> `Booking_SaveClaim`. С услугами: после `Booking_SetFreight` добавляются `Booking_GetServices`/`Booking_GetFreightServices` -> `Booking_SetService`.
- `Booking_SaveClaim` требует данных туристов (ошибка `5000018`) и предварительного расчёта `Booking_CalcClaim` (ошибка `5000017`). `Booking_CheckClaim` показывает статус создания заявки (-1, -2, 0, 1) и номер заявки; в схемы вызовов он не включён.
- Черновик живёт ограниченное время: на странице `Booking_Init` сказано 5 минут, в списке ошибок — 15 минут по умолчанию (ошибка `5000008`, нужно заново вызывать `Booking_Init`). `claim_guid` привязан к токену (ошибка `5000005`).
- **Доступ платный и ограниченный** (`init.txt`): «только компаниям, имеющим расширенный тариф сопровождения, на отдельной платной основе по согласованию и только для реализации собственного B2C сайта».
- GET-методы получают параметры в URL, POST-методы — в теле JSON (исключение: `Booking_Init` — POST с параметрами в URL). Все примеры — JSON; ответ завёрнут в ключ с именем метода.
- Про бронирование гостиниц и туров (`booking_type=packet`, 2025.09/2025.11) текста нет: три страницы о гостиницах в вики не существуют.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Booking_Init` | Начинает бронирование по `id` предложения из поиска, возвращает `claim_guid` | `pages/booking/init.txt` |
| `Booking_GetClaimInfo` | Возвращает текущий состав черновой заявки: туристы, рейсы, услуги, страховки, гостиницы | `pages/booking/getclaiminfo.txt` |
| `Booking_GetFreights` | Список доступных рейсов (перевозок), сгруппированных в предложения по `offer_guid` | `pages/booking/getfreights.txt` |
| `Booking_SetFreight` | Добавляет в заявку выбранное предложение рейсов на всех туристов | `pages/booking/setfreight.txt` |
| `Booking_GetFreightServices` | Список услуг, привязанных к конкретному рейсу (питание на борту, багаж) | `pages/booking/getfreightservices.txt` |
| `Booking_GetServices` | Список доступных доп. услуг (трансферы, экскурсии, услуги на рейсах) | `pages/booking/getservices.txt` |
| `Booking_SetService` | Добавляет услугу (предложение) в заявку для указанных туристов | `pages/booking/setservice.txt` |
| `Booking_UpdateService` | Меняет список туристов у уже добавленной услуги | `pages/booking/updateservice.txt` |
| `Booking_DeleteService` | Удаляет ранее добавленную услугу (обязательную нельзя) | `pages/booking/deleteservice.txt` |
| `Booking_GetInsurances` | Список доступных страховок и доп. рисков с ценой на каждого туриста | `pages/booking/getinsurances.txt` |
| `Booking_SetInsurances` | Добавляет страховки или доп. риски в заявку | `pages/booking/setinsurances.txt` |
| `Booking_UpdateInsurances` | Меняет список туристов у выбранных страховок или доп. рисков | `pages/booking/updateinsurances.txt` |
| `Booking_DeleteInsurances` | Удаляет выбранные страховки или доп. риски из заявки | `pages/booking/deleteinsurances.txt` |
| `Booking_GetStates` | Справочник стран (`id`, `name`, `iso3`) | `pages/booking/getstates.txt` |
| `Booking_GetPeopleDocuments` | Список допустимых документов туриста/покупателя и правила их проверки | `pages/booking/getpeopledocuments.txt` |
| `Booking_GetPeopleFields` | Список полей анкеты туриста с правилами проверки | `pages/booking/getpeoplefields.txt` |
| `Booking_GetBuyerFields` | Список полей анкеты покупателя с правилами проверки | `pages/booking/getbuyerfields.txt` |
| `Booking_UpdatePeople` | Вносит или обновляет данные туристов в заявке | `pages/booking/updatepeople.txt` |
| `Booking_CalcClaim` | Считает стоимость заявки и проверяет её корректность | `pages/booking/calcclaim.txt` |
| `Booking_SaveClaim` | Финальная проверка и бронирование заявки | `pages/booking/saveclaim.txt` |
| `Booking_CheckClaim` | Статус создания заявки и её номер | `pages/booking/checkclaim.txt` |
| (`Booking:GetHotels` — по имени ссылки, получение гостиниц) | Страница в вики не существует | нет |
| (`Booking:SetHotel` — по имени ссылки, выбор гостиницы) | Страница в вики не существует | нет |

## Подробно

### `Booking_Init` — начало бронирования, выдаёт `claim_guid`

- **Файл:** `pages/booking/init.txt`
- **Запрос:** метод POST, параметры в URL.
  - `cat_claim` (обязательность не сказана; ⚠ вывод: без него метод не имеет смысла) — идентификатор предложения: `id` из результатов `Tickets_PRICES`, `Insures_Prices` или `Services_Prices`. В примере — длинная строка вида `0x5603…`.
  - `booking_type` (не сказано; есть значение по умолчанию) — тип бронирования: `tickets` — авиабилеты (по умолчанию в 2024.11); `insurance` — страховки (2025.04); `service` — услуги (2025.04); `packet` — туры наземного обслуживания (2025.09) и полный пакет (2025.11).
- **Ответ:** `claim_guid` — guid заявки.
- **Ошибки и ограничения:**
  - С версии 2024.11. Метод обязательно вызывается первым; `claim_guid` передаётся во все последующие методы.
  - При вызове создаётся внутренняя структура заявки, её показывает `Booking_GetClaimInfo`.
  - Начатый, но не завершённый процесс активен 5 минут: повторный вызов с тем же `cat_claim` и тем же токеном вернёт тот же `claim_guid`, структура заявки сохранит сделанные изменения.
  - Доступ к API-бронированию — только компаниям с расширенным тарифом сопровождения, платно, по согласованию и только для собственного B2C сайта.
  - `tickets`: при инициализации рейсы (первое доступное предложение) и обязательные доп. услуги уже добавлены и выбраны, поэтому `Booking_GetFreights` и `Booking_SetFreight` вызывать не обязательно.
  - `insurance`: сразу добавлена найденная в поиске страховка и её обязательные риски.
  - `service`: вместо текста стоит «...». `packet`: описания нет.
  - Коды ошибок — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (POST), JSON-ответ.
- **Связано:** `Booking_GetClaimInfo`, `Booking_GetFreights`, `Booking_SetFreight`, `Tickets_PRICES`, `Insures_Prices`, `Services_Prices`.

### `Booking_GetClaimInfo` — текущий состав черновой заявки

- **Файл:** `pages/booking/getclaiminfo.txt`
- **Запрос:** метод GET. `claim_guid` (не сказано) — GUID заявки из `Booking_Init`.
- **Ответ:**
  - Общие поля: `claim_guid`, `partner_id`, `partpass_id`, `tour_id`, `tour_name` (название бронируемого тура/пакета), `tour_state_from_id`, `checkin`, `tour_state_id`.
  - `peoples` — туристы: `key` (порядковый номер, нужен в других методах), `type` (ADL, CHD, INF), `born`, а после заполнения — `male`, `lastname_lname`, `firstname_lname`, `patronymic_lname`, `lastname_name`, `firstname_name`, `patronymic_name`, `nationality`, `identity_document`, `pserie`, `pnumber`, `pvalid`, `pgiven`, `mobile`, `inn`, `vexpire`, `email`.
  - `freights` — выбранные рейсы: `name`, `guid`, `datebeg`, `class_name`, `peoples[].key`.
  - `services` — выбранные услуги: `offer_guid`, `name`, `datebeg`, `peoples[].key`.
  - `insurances` (2025.04) — выбранные страховки: `offer_guid`, `name`, `datebeg`, `dateend`, `is_removable`, `peoples[].key`, `options[]` (доп. риски: `offer_guid`, `name`, `is_removable`, `peoples[].key`).
  - `hotels` (2025.09) — выбранные гостиницы: `guid`, `route_index`, `datebeg`, `dateend`, `id`, `name`, `room_id`, `room_name`, `htplace_id`, `htplace_name`, `meal_id`, `meal_name`, `has_alternative`, `peoples[].key`.
- **Ошибки и ограничения:**
  - С версии 2024.11.
  - Сразу после `Booking_Init` у туриста есть только `type`, `key` и `born`; `born` — искусственно вычисленная дата по дате начала/окончания тура и возрасту из поиска.
  - `is_removable` у доп. услуг и страховок: услуга добавлена в пакет автоматически («предлагаемая»), но от неё можно отказаться методами `Booking_Delete***`.
  - Если у доп. риска `is_removable`=0, а у его страховки `is_removable`=1 — риск отдельно убрать нельзя, но можно убрать страховку целиком со всеми рисками.
  - Коды ошибок — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (GET), большой JSON-ответ со всеми наборами данных.
- **Связано:** `Booking_Init`, `Booking_UpdatePeople`, методы `Booking_Delete***`.

### `Booking_GetFreights` — список доступных рейсов

- **Файл:** `pages/booking/getfreights.txt`
- **Запрос:** метод GET. `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
- **Ответ:** рейсы, сгруппированные по `offer_guid` (ключ группы — сам guid предложения). Поля рейса: `claim_guid`, `offer_guid`, `id` (числовой идентификатор рейса), `guid`, `name` (номер рейса), `datebeg`, `src_time` (местное время отправления), `src_town_name`, `src_port_name`, `src_port_alias`, `class_name`, `dateend`, `trg_time` (местное время прибытия), `trg_town_name`, `trg_port_name`, `trg_port_alias`, `allowed_peoples` (key туристов, которым рейс доступен, строкой «1,2»).
- **Ошибки и ограничения:**
  - С версии 2024.11.
  - Отдаёт авиарейсы, автобусные рейсы и прочие основные перевозки тура. Трансферы — в `Booking_GetServices`.
  - Рейсы туда и обратно идут с одним `offer_guid`; в заявку добавляется только предложение целиком.
  - При бронировании из модуля поиска билетов `Booking_GetFreights` и `Booking_SetFreight` не обязательны.
  - Коды ошибок — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (GET), JSON-ответ (два рейса в одном предложении; JSON в примере синтаксически неверный).
- **Связано:** `Booking_SetFreight`, `Booking_GetServices`, `Booking_Init`, `Booking_GetClaimInfo`.

### `Booking_SetFreight` — добавить выбранное предложение рейсов в заявку

- **Файл:** `pages/booking/setfreight.txt`
- **Запрос:** метод POST, тело JSON.
  - `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
  - `offer_guid` (не сказано) — GUID набора рейсов из `Booking_GetFreights`.
- **Ответ:** `success` — 1 при успехе.
- **Ошибки и ограничения:**
  - С версии 2024.11.
  - Рейсы добавляются сразу на всех туристов; выбрать конкретных туристов в версии 2024.11 нельзя.
  - Вместе с рейсами автоматически добавляются обязательные доп. услуги (видны в `Booking_GetClaimInfo`).
  - При бронировании из модуля поиска билетов метод не обязателен.
  - Коды ошибок — ссылка на `errors.txt` (по смыслу сюда относится `5000011` «No flights selected»).
- **Примеры на странице:** URL запроса (POST), JSON-тело, JSON-ответ.
- **Связано:** `Booking_GetFreights`, `Booking_GetClaimInfo`.

### `Booking_GetFreightServices` — услуги на конкретном рейсе

- **Файл:** `pages/booking/getfreightservices.txt`
- **Запрос:** метод GET.
  - `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
  - `freight_guid` (не сказано) — на странице назван «GUID набора рейсов (`freight_guid` из `Booking_GetClaimInfo`)».
- **Ответ:** список предложений: `claim_guid`, `offer_guid`, `name`, `datebeg`, `dateend`, `allowed_peoples` (key туристов, которым услуга доступна), `required` (0/1 — обязательность), `allow_select_people` (0 — без выбора туристов, 1 — с выбором), `selected` (0/1 — уже в заявке), `selected_peoples` (key туристов, для которых уже добавлена). Структура «полностью аналогична» `Booking_GetServices`.
- **Ошибки и ограничения:**
  - С версии 2024.11. Вызывать только после выбора рейса (`Booking_SetFreight`).
  - Наличие услуг зависит от настроек тура у туроператора; если услуги не привязаны к рейсу, полный список даёт `Booking_GetServices`.
  - Коды ошибок — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (GET), JSON-ответ (в примере пропущена запятая).
- **Связано:** `Booking_SetFreight`, `Booking_GetServices`, `Booking_SetService`, `Booking_GetClaimInfo`.

### `Booking_GetServices` — список доступных доп. услуг

- **Файл:** `pages/booking/getservices.txt`
- **Запрос:** метод GET. `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
- **Ответ:** список предложений: `claim_guid`, `offer_guid`, `name`, `datebeg`, `dateend`, `allowed_peoples`, `required` (0/1), `allow_select_people` (0/1), `service_packet` (0 — обычная услуга, 1 — пакет услуг), `service_packet_content` (список услуг пакета: `name`, `service_type_name`, `datebeg`, `dateend`; у обычной услуги — пустая строка), `selected` (0/1), `selected_peoples`.
- **Ошибки и ограничения:**
  - С версии 2024.11. Вызывать только после выбора рейса (`Booking_SetFreight`).
  - Предложение чаще содержит одну услугу, но может быть пакетом услуг.
  - Коды ошибок — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (GET), JSON-ответ (две обычные услуги и один пакет).
- **Связано:** `Booking_SetFreight`, `Booking_SetService`, `Booking_GetFreightServices`.

### `Booking_SetService` — добавить услугу в заявку

- **Файл:** `pages/booking/setservice.txt`
- **Запрос:** метод POST, тело JSON.
  - `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
  - `offer_guid` (не сказано) — из `Booking_GetServices` или `Booking_GetFreightServices`.
  - `peoples` (не сказано) — массив ключей туристов (`peoples[N].key` из `Booking_GetClaimInfo`), например `[1,2]`.
- **Ответ:** `success` — 1 при успехе.
- **Ошибки и ограничения:** с версии 2024.11. Добавить можно только для туристов из `allowed_peoples`. Коды ошибок — ссылка на `errors.txt` (по смыслу: `5000010`, `5000012`, `5000013`, `5000019`).
- **Примеры на странице:** URL запроса (POST), JSON-тело, JSON-ответ.
- **Связано:** `Booking_GetServices`, `Booking_GetFreightServices`, `Booking_GetClaimInfo`.

### `Booking_UpdateService` — изменить туристов у добавленной услуги

- **Файл:** `pages/booking/updateservice.txt`
- **Запрос:** метод POST, тело JSON.
  - `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
  - `offer_guid` (не сказано) — GUID услуги из `Booking_GetClaimInfo`.
  - `peoples` (не сказано) — массив ключей туристов (`peoples[N].key` из `Booking_GetClaimInfo`).
- **Ответ:** `success` — 1 при успехе (в примере ответ завёрнут в ключ `Booking_SetService`).
- **Ошибки и ограничения:** с версии 2024.11. В версии 2024.11 можно обновить только список туристов; указать можно только туристов из `allowed_peoples`. Коды ошибок — ссылка на `errors.txt` (пример одиночной ошибки `5000014` «Not selected» — именно для этого метода).
- **Примеры на странице:** URL запроса (POST), JSON-тело, JSON-ответ.
- **Связано:** `Booking_GetServices`, `Booking_GetFreightServices`, `Booking_GetClaimInfo`.

### `Booking_DeleteService` — удалить услугу из заявки

- **Файл:** `pages/booking/deleteservice.txt`
- **Запрос:** метод POST, тело JSON.
  - `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
  - `offer_guid` (не сказано) — GUID услуги из `Booking_GetClaimInfo`.
- **Ответ:** `success` — 1 при успехе (в примере ответ завёрнут в ключ `Booking_SetService`).
- **Ошибки и ограничения:** с версии 2024.11. Обязательную услугу удалить нельзя (в `errors.txt` это `5000015`). Коды ошибок — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (POST), JSON-тело, JSON-ответ.
- **Связано:** `Booking_GetClaimInfo`.

### `Booking_GetInsurances` — список доступных страховок и доп. рисков

- **Файл:** `pages/booking/getinsurances.txt`
- **Запрос:** метод GET. `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
- **Ответ:** список страховок: `claim_guid`, `offer_guid`, `name`, `datebeg`, `dateend`, `allowed_people` (key персон, которым доступна), `required` (0/1), `allow_select_people` (0/1), `selected` (0/1), `selected_people`, `people_cost[]` (цена на персону: `key`, `price`, `currency_id`, `currency_alias`), `options[]` — доп. риски с теми же полями плюс `insurance_guid` (guid страховки, к которой относится риск).
- **Ошибки и ограничения:** с версии 2025.04. Коды ошибок — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (GET), JSON-ответ (страховка с двумя доп. рисками).
- **Связано:** `Booking_SetInsurances`, `Booking_Init`, `Booking_GetClaimInfo`.

### `Booking_SetInsurances` — добавить страховки или доп. риски

- **Файл:** `pages/booking/setinsurances.txt`
- **Запрос:** метод POST, тело JSON.
  - `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
  - `offer_list` (не сказано) — список объектов: `offer_guid` (из `Booking_GetInsurances`), `people` (массив key персон из `Booking_GetClaimInfo`).
- **Ответ:** `success` — 1 при успехе. При ошибке: `error`, `action`, `message`, `offer_guid` (на каком элементе случилась ошибка).
- **Ошибки и ограничения:** с версии 2025.04. В примере ошибка `5000012` «Already selected». Коды — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (POST), JSON-тело, JSON-ответ, JSON-ошибка.
- **Связано:** `Booking_GetInsurances`, `Booking_GetClaimInfo`.

### `Booking_UpdateInsurances` — изменить туристов у выбранных страховок

- **Файл:** `pages/booking/updateinsurances.txt`
- **Запрос:** метод POST, тело JSON.
  - `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
  - `offer_list` (не сказано) — список объектов: `offer_guid` (из `Booking_GetInsurances`), `people` (массив key персон из `Booking_GetClaimInfo`).
- **Ответ:** `success` — 1 при успехе (в примере ответ завёрнут в ключ `Booking_SetInsurances`). При ошибке: `error`, `action`, `message`, `offer_guid`.
- **Ошибки и ограничения:** с версии 2025.04. Сейчас можно изменить только список туристов (`people`). При смене туристов страховки автоматически меняется список туристов у всех её выбранных доп. рисков. В примере ошибка с кодом `5000012` и текстом «Service is not available for people: 2». Коды — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (POST), JSON-тело, JSON-ответ, JSON-ошибка.
- **Связано:** `Booking_GetInsurances`, `Booking_GetClaimInfo`.

### `Booking_DeleteInsurances` — удалить страховки или доп. риски

- **Файл:** `pages/booking/deleteinsurances.txt`
- **Запрос:** метод POST, тело JSON.
  - `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
  - `offer_list` (не сказано) — список объектов с одним полем `offer_guid` (из `Booking_GetInsurances`).
- **Ответ:** `success` — 1 при успехе (в примере ответ завёрнут в ключ `Booking_SetInsurances`). При ошибке: `error`, `action`, `message`, `offer_guid`.
- **Ошибки и ограничения:** с версии 2025.04. В примере ошибка `5000010` «Invalid offer GUID». Правила о том, что можно удалять (`is_removable`), описаны на странице `Booking_GetClaimInfo`. Коды — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (POST), JSON-тело (с опечатками: двойные кавычки, лишние запятые), JSON-ответ, JSON-ошибка.
- **Связано:** `Booking_GetInsurances`, `Booking_GetClaimInfo`.

### `Booking_GetStates` — справочник стран

- **Файл:** `pages/booking/getstates.txt`
- **Запрос:** метод GET. Входные параметры отсутствуют.
- **Ответ:** список стран: `id`, `name`, `iso3`. Значение полей на странице не расписано.
- **Ошибки и ограничения:** с версии 2025.02. Про ошибки на странице не сказано (ссылки на `errors.txt` нет).
- **Примеры на странице:** URL запроса (GET), JSON-ответ (три страны).
- **Связано:** на странице не сказано. На неё ссылаются `Booking_GetPeopleDocuments` (`nationality_state_id`) и справочник типов (`state`).

### `Booking_GetPeopleDocuments` — допустимые документы и правила их проверки

- **Файл:** `pages/booking/getpeopledocuments.txt`
- **Запрос:** метод GET.
  - `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
  - `nationality_state_id` (не сказано) — ID страны гражданства (`id` из `Booking_GetStates`).
  - `people_type` (не сказано) — для кого список: `people` — турист; `buyer` — клиент физ. лицо или плательщик по заявке.
- **Ответ:** список записей: `id` (ID документа), `name`, `state` (ID страны), `alias` (например `PASSPORT_RUS_SERIES`, `PASSPORT_RUS_NUMBER`), `description` (правило заполнения), `expression` (регулярное выражение), `is_default` (документ предвыбран для данной заявки), `unlimited` (документ без срока действия, срок заполнять не требуется).
- **Ошибки и ограничения:** с версии 2025.02. На один документ обычно приходят 2 записи — отдельно для серии и для номера; в списке документов показывать уникальные сочетания `id`+`name`. Коды — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (GET, без `claim_guid`), JSON-ответ (паспорт: серия и номер).
- **Связано:** `Booking_GetStates`, `Booking_Init`, `Booking_GetClaimInfo`.

### `Booking_GetPeopleFields` — поля анкеты туриста

- **Файл:** `pages/booking/getpeoplefields.txt`
- **Запрос:** метод GET. `claim_guid` (не сказано) — из `Booking_Init`.
- **Ответ:** список полей: `label` (название для клиента), `field_name` (имя параметра для передачи в методы бронирования), `placeholder`, `group_name`, `sort`, `type` (см. справочник типов), `required` (обязательность), `mask`, `hint`, `min_length`, `max_length`, `pattern` (регулярное выражение), `error_message`.
- **Ошибки и ограничения:** с версии 2025.11. Коды — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (GET), JSON-ответ (два поля, дальше «...»), картинка примера интерфейса (в локальной копии нет).
- **Связано:** справочник типов (`fieldtypereference.txt`), ⚠ вывод: `Booking_UpdatePeople` (туда передаются `field_name`).

### `Booking_GetBuyerFields` — поля анкеты покупателя

- **Файл:** `pages/booking/getbuyerfields.txt`
- **Запрос:** метод GET. `buyer_type` (не сказано) — тип покупателя: 0 — физическое лицо, 1 — юридическое лицо, 2 — индивидуальный предприниматель.
- **Ответ:** те же поля, что у `Booking_GetPeopleFields`: `label`, `field_name`, `placeholder`, `group_name`, `sort`, `type`, `required`, `mask`, `hint`, `min_length`, `max_length`, `pattern`, `error_message`.
- **Ошибки и ограничения:** с версии 2025.11. Коды — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (GET), JSON-ответ (дословно тот же, что у `Booking_GetPeopleFields`), та же картинка.
- **Связано:** справочник типов (`fieldtypereference.txt`). Каким методом передавать данные покупателя — на странице не сказано.

### `Booking_UpdatePeople` — внести или обновить данные туристов

- **Файл:** `pages/booking/updatepeople.txt` (на странице два варианта: «С версии 2025.09» и «С версии 2024.11»)
- **Запрос (2025.09):** метод POST, тело JSON.
  - `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
  - `people` (не сказано) — массив туристов; у каждого `key` (ключ туриста из `Booking_GetClaimInfo`) и `data` (данные туриста).
- **Запрос (2024.11):** метод POST, тело JSON, один турист за вызов.
  - `claim_guid` (не сказано).
  - `people_key` (не сказано) — ключ туриста.
  - `people_data` (не сказано) — данные туриста.
- **Поля данных туриста (одинаковы в обоих вариантах; обязательность настраивает туроператор):**
  - `male` — пол (0 — женский, 1 — мужской)
  - `lastname_lname`, `firstname_lname`, `patronymic_lname` — фамилия, имя, отчество латиницей
  - `lastname_name`, `firstname_name`, `patronymic_name` — фамилия, имя, отчество кириллицей
  - `born` — дата рождения, YYYY-MM-DD
  - `nationality` — id страны гражданства (список — «через XML-шлюз и WEB-сервисы»)
  - `identity_document` — id типа документа (1 — паспорт, 2 — свидетельство о рождении, 3 — заграничный паспорт, 0 — иной документ)
  - `pserie` — серия документа; `pnumber` — номер документа
  - `pvalid` — срок действия документа, YYYY-MM-DD; `pgiven` — дата выдачи, YYYY-MM-DD
  - `mobile` — мобильный телефон; `inn` — ИНН; `email` — почта
  - `vexpire` — срок действия визы, YYYY-MM-DD
- **Ответ:** `success` — 1 при успехе (в обоих примерах ответ завёрнут в ключ `Booking_SetService`).
- **Ошибки и ограничения:**
  - 2025.09: передавать все обязательные поля, а не только изменившиеся. 2024.11: передавать все поля.
  - Проверяются сразу все поля, ответ содержит все найденные ошибки.
  - Формат ошибок 2025.09: `error` 5000032, `action`, `message` «Fields validation error», `details` — объект, ключ — key туриста, значение — список `{field, error, message}`.
  - Формат ошибок 2024.11: `errors` — список `{field, error, message}`.
  - Коды — ссылка на `errors.txt` (по смыслу: `5000006`, `5000007`, `1000204`–`1000210`, `5000020`, `5000021`, `5000032`).
- **Примеры на странице:** для каждой версии — URL запроса (POST), JSON-тело, JSON-ответ, JSON с ошибками полей.
- **Связано:** `Booking_GetClaimInfo` (ключи туристов), `Booking_Init`.

### `Booking_CalcClaim` — расчёт стоимости и проверка заявки

- **Файл:** `pages/booking/calcclaim.txt`
- **Запрос:** метод GET.
  - `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
  - `currency` (не сказано) — id валюты (`id` из `Tickets_Currencies`); считать можно в любой доступной у туроператора валюте.
- **Ответ:** `price` (стоимость заявки, строкой), `currency_id`, `currency_alias`, `commission` (комиссия агента), `claim_guid`, `external_freight_note`, `external_freight_error`, `external_freight_message` (примечание, ошибка и сообщение поставщика при бронировании GDS-рейсов, если есть).
- **Ошибки и ограничения:**
  - С версии 2024.11.
  - Данные туристов не обязательны, но без реальных возрастов стоимость может быть неточной.
  - Часть проверок корректности выполняется только в `Booking_SaveClaim`.
  - Коды — ссылка на `errors.txt`.
- **Примеры на странице:** URL запроса (GET), JSON-ответ.
- **Связано:** `Booking_SaveClaim`, `Booking_Init`, `Booking_GetClaimInfo`, `Tickets_Currencies`.

### `Booking_SaveClaim` — финальная проверка и бронирование

- **Файл:** `pages/booking/saveclaim.txt`
- **Запрос:** метод POST, тело JSON.
  - `claim_guid` (не сказано) — из `Booking_Init` или `Booking_GetClaimInfo`.
  - `currency` (не сказано) — id валюты (`id` из `Tickets_Currencies`).
  - `comment` (необязательный) — комментарий заказчика.
- **Ответ:** `price`, `currency_id`, `currency_alias`, `commission`, `claim` (id сохранённой заявки), `claim_guid`, `external_freight_note`, `external_freight_error`, `external_freight_message`.
- **Ошибки и ограничения:**
  - С версии 2024.11. Требует заполненных данных туристов.
  - Коды — ссылка на `errors.txt`. К этому методу там относятся: `5000017` «Not calculated» (сначала `Booking_CalcClaim`), `5000018` «No people data» (сначала `Booking_UpdatePeople`), `5000016` «Already booked» (нужен новый `Booking_Init`), `5000008` (истёк таймлимит), `5000029` «Request is already being processed» (прямо назван `saveclaim`).
- **Примеры на странице:** URL запроса (POST), JSON-тело, JSON-ответ.
- **Связано:** `Booking_CalcClaim`, `Booking_UpdatePeople`, `Booking_Init`, `Booking_GetClaimInfo`, `Tickets_Currencies`.

### `Booking_CheckClaim` — статус создания заявки

- **Файл:** `pages/booking/checkclaim.txt`
- **Запрос:** метод GET. `claim_guid` (не сказано) — из `Booking_Init` «или из методов SOAP бронирования».
- **Ответ:** `result` — статус; `claim` — номер заявки (только при `result` = 1).
  - -1 — заявка не создавалась
  - -2 — создавалась, но при создании возникла ошибка
  - 1 — успешно создана (выдаётся номер заявки)
  - 0 — всё ещё создаётся
- **Ошибки и ограничения:** с версии 2024.11. Коды — ссылка на `errors.txt`. Когда и как часто вызывать — на странице не сказано.
- **Примеры на странице:** URL запроса (GET), два фрагмента JSON-ответа (в процессе и успех).
- **Связано:** `Booking_Init`. ⚠ вывод: по смыслу вызывается после `Booking_SaveClaim`, но страница этого не говорит.

### Гостиницы: `Booking:GetHotels` и `Booking:SetHotel` — страниц нет

- **Файл:** нет (страницы в вики не существуют)
- **Запрос:** на странице не сказано (страница не существует).
- **Ответ:** на странице не сказано.
- **Ошибки и ограничения:** на странице не сказано. В `errors.txt` есть коды `5000030` и `5000031` для «методов списка альтернативных вариантов проживания».
- **Примеры на странице:** нет.
- **Связано:** в `Booking_GetClaimInfo` есть набор `hotels` (2025.09) с полем `has_alternative`.

## Страницы без метода

### `pages/booking/usecases.txt` — порядок вызова методов (общий)

- С версии 2024.11.
- Основная схема: `Booking_Init` -> `Booking_GetFreights` -> `Booking_SetFreight` -> `Booking_UpdatePeople` -> `Booking_CalcClaim` -> `Booking_SaveClaim`.
- С выбором услуг: `Booking_Init` -> `Booking_GetFreights` -> `Booking_SetFreight` -> `Booking_GetServices`/`Booking_GetFreightServices` -> `Booking_SetService` -> `Booking_UpdatePeople` -> `Booking_CalcClaim` -> `Booking_SaveClaim`.
- Больше на странице ничего нет: ни `Booking_GetClaimInfo`, ни `Booking_CheckClaim`, ни поиска в схемах не упомянуто.

### `pages/booking/insuranceusecases.txt` — порядок для страховок

- С версии 2025.04.
- `Insures_Prices` -> `Booking_Init` -> `Booking_GetInsurances` -> `Booking_SetInsurances` -> `Booking_UpdatePeople` -> `Booking_CalcClaim` -> `Booking_SaveClaim`.

### `pages/booking/serviceusecases.txt` — порядок для доп. услуг

- `Booking_Init` для бронирования только доп. услуг доступен с версии 2025.04.
- Основная схема: `Services_Prices` -> `Booking_Init` -> `Booking_GetServices` -> `Booking_SetService` -> `Booking_UpdatePeople` -> `Booking_CalcClaim` -> `Booking_SaveClaim`.
- С дополнительным выбором страховок: после `Booking_SetService` добавляются `Booking_GetInsurances` -> `Booking_SetInsurances`.

### `Booking:HotelUsecases` — порядок для гостиниц (страницы нет)

- Страницы в вики нет (сервер отдаёт заглушку «Эта страница ещё не существует»). Схемы бронирования гостиниц и туров в документации нет.

### `pages/booking/errors.txt` — формат и список ошибок бронирования

Два формата ответа с ошибкой:

- Одиночная: `{ "<Метод>": { "error": код, "action": "<Метод>", "message": "..." } }`.
- Список: `{ "<Метод>": { "errors": [ { "field", "error", "message" } ] } }`. `field` — имя поля, `error` — код, `message` — расшифровка.
- Третий формат (с `details` по ключам туристов) описан только в `updatepeople.txt`; у страховок в одиночной ошибке добавляется `offer_guid`.

Коды:

| Код | Сообщение | Расшифровка |
|---|---|---|
| -1 | DB Error | Общая ошибка работы с базой данных |
| 1000002 | Internal server error | Внутренняя ошибка сервиса |
| 1000202 | Incorrect login or password | Неверный логин или пароль |
| 1000204 | The field is required | Отсутствует необходимое поле |
| 1000205 | The field has an invalid date format | Дата не в формате ISO 8601 YYYY-MM-DD |
| 1000206 | The field has an invalid value | Значение не прошло проверку по правилам поля |
| 1000207 | Minimum length of field is N signs | Значение короче допустимого |
| 1000208 | Maximum length of field is N signs | Значение длиннее допустимого |
| 1000209 | Field value does not match the pattern | Не прошло проверку регулярным выражением |
| 1000210 | Unknown field | Неизвестное поле (лишнее или с опечаткой) |
| 5000001 | Not found | Что-то не найдено |
| 5000005 | Invalid booking GUID | GUID заявки не существует или бронирование начато под другим токеном |
| 5000006 | Invalid people key: 1 | Неверный ключ туриста (ключи — в `Booking_GetClaimInfo`) |
| 5000007 | Incorrect people type | Данные туриста не соответствуют его `type` (например, тип CHD, а дата рождения взрослого) |
| 5000008 | Booking timelimit. Do new Init | Истёк таймлимит бронирования (по умолчанию 15 минут), нужен новый `Booking_Init` |
| 5000010 | Invalid offer GUID | `offer_guid` отсутствует в ответе `Booking_GetServices` или `Booking_GetFreightServices` |
| 5000011 | No flights selected | При бронировании из поиска билетов не выбраны рейсы (`Booking_SetFreight`) |
| 5000012 | Already selected | Услуга с этим `offer_guid` уже добавлена |
| 5000013 | Service is not available for people | Услуга недоступна туристу |
| 5000014 | Not selected | Услуга не добавлена в заявку (`Booking_SetService`) |
| 5000015 | Required service can not be deleted | Обязательную услугу удалить нельзя |
| 5000016 | Already booked | Заявка с этим GUID уже забронирована, нужен новый `Booking_Init` |
| 5000017 | Not calculated | Заявка не пересчитана (`Booking_CalcClaim`) |
| 5000018 | No people data | Не внесены данные туристов (`Booking_UpdatePeople`) |
| 5000019 | Incorrect people list | Неверный список туристов для услуги |
| 5000020 | The field has an incorrect date value | Дата не подходит под требования |
| 5000021 | The field value does not match the possible options | Значение не из набора допустимых |
| 5000022 | The pattern has invalid format | Регулярное выражение составлено с ошибкой |
| 5000024 | Invalid params | Ошибка базы, некорректные параметры; обращаться в поддержку |
| 5000025 | Oauth client not found | Токен для `Auth_Login` и `Auth_RefreshToken` не принадлежит служебному партнёру «Физические лица» |
| 5000026 | Incorrect refresh token | Некорректный refresh token для `Auth_RefreshToken` |
| 5000027 | Method is available for B2C token only | Метод (редактирование клиента) доступен только токену партнёра B2C, обычным токенам агентов недоступен |
| 5000028 | Agency not found | Партнёр не найден (методы `partner:sendverificationcode`, `partner:checkverificationcode`) |
| 5000029 | Request is already being processed. Try again later | Запрос уже выполняется (методы `partner:sendverificationcode`, `booking:saveclaim`) |
| 5000030 | Invalid route point | Точка маршрута (город) не существует (методы списка альтернативных вариантов проживания) |
| 5000031 | Invalid route point | В этой точке маршрута нет других вариантов проживания |
| 5000032 | Fields validation error | Ошибка проверки полей в `Booking_UpdatePeople` |

### `pages/booking/fieldtypereference.txt` — справочник типов полей форм

Значения поля `type` из `Booking_GetPeopleFields` и `Booking_GetBuyerFields`:

- `human` — тип туриста: MR/MRS/CHD/INF
- `sex` — пол: 0 — женщина, 1 — мужчина
- `checkbox` — галочка: 0 — выключена, 1 — включена
- `string` — любая строка
- `select` — список значений
- `date` — дата в формате ISO8601
- `state` — код страны (`id` из `Booking_GetStates`)
- `identity_document` — тип документа (`id` из `Booking_GetPeopleDocuments`)

### `pages/booking/postman.txt` — коллекция Postman

- С версии 2024.11. Файл коллекции «SAMO API v1.0» (`samo_api_v1.0.postman_collection.zip`) — вложение вики, в `pages/booking/` его нет (там только `.txt`).
- Коллекция — для новых методов бронирования билетов. Нужно настроить авторизацию и URL своего домена (показано на картинках, которых в локальной копии нет).
- Переменные: `type` — можно менять json<->xml; `partpass` — необязательный параметр.
- В методах во вкладке Scripts есть тесты под JSON; для XML их надо переписать или отключить.

## Неясности и противоречия

1. **Время жизни черновика.** `init.txt`: незавершённый процесс активен 5 минут. `errors.txt` (код `5000008`): таймлимит по умолчанию 15 минут.
2. **Место `Booking_CheckClaim` не описано.** Его нет ни в одной схеме (`usecases.txt`, `insuranceusecases.txt`, `serviceusecases.txt`). Статус «0 — всё ещё создаётся» и ошибка `5000029` для `saveclaim` намекают на асинхронное создание, но `Booking_SaveClaim` в примере сразу возвращает `claim`. Синхронно или нет — не сказано (`checkclaim.txt`, `saveclaim.txt`, `errors.txt`).
3. **Нет трёх страниц о гостиницах.** `Booking:GetHotels`, `Booking:SetHotel`, `Booking:HotelUsecases` в вики не существуют. При этом `booking_type=packet` заявлен (`init.txt`), набор `hotels` есть в `getclaiminfo.txt`, коды `5000030`/`5000031` есть в `errors.txt`. Откуда брать `cat_claim` для `packet` — не сказано: в `init.txt` названы только `Tickets_PRICES`, `Insures_Prices`, `Services_Prices`.
4. **`init.txt` оборван.** Раздел «Услуги (service)» состоит из «...»; для `packet` раздела нет.
5. **Основная схема против оговорки.** `usecases.txt` включает `Booking_GetFreights` -> `Booking_SetFreight` как обязательные шаги, а `init.txt`, `getfreights.txt`, `setfreight.txt` говорят, что для билетов они не обязательны.
6. **«Только после `Booking_SetFreight`».** `getservices.txt` требует вызывать `Booking_GetServices` только после выбора рейса, а в `serviceusecases.txt` рейса в схеме нет вовсе.
7. **Чужой ключ в ответах.** В примерах успеха `Booking_UpdateService`, `Booking_DeleteService`, `Booking_UpdatePeople` (обе версии) ответ завёрнут в `Booking_SetService`; у `Booking_UpdateInsurances`, `Booking_DeleteInsurances` — в `Booking_SetInsurances`. Опечатка документации или реальное поведение — неизвестно.
8. **`claim_guid` меняется в примере.** В `calcclaim.txt` запрос идёт с одним `claim_guid`, а в ответе другой. Значение ли это или небрежность примера — не сказано.
9. **Разные имена одного и того же.** Услуги: `allowed_peoples`, `selected_peoples`, параметр `peoples`. Страховки: `allowed_people`, `selected_people`, параметр `people`. `Booking_UpdatePeople` (2025.09): `people`. В `Booking_GetClaimInfo` везде `peoples`.
10. **`freight_guid`.** `getfreightservices.txt` называет его «GUID набора рейсов (`freight_guid` из `Booking_GetClaimInfo`)», но в ответе `Booking_GetClaimInfo` поля `freight_guid` нет — есть `freights[].guid`; и метод по описанию про конкретный рейс, а не набор.
11. **Разные форматы дат.** `Booking_GetClaimInfo`: `2024-11-27T00:00:00` (а у гостиниц `2025-09-04`); `Booking_GetFreights`/`Booking_GetServices`: `2024-11-27`; `Booking_GetInsurances`: `20250507`.
12. **Тип туриста.** В `getclaiminfo.txt` и `errors.txt` — ADL, CHD, INF; в `fieldtypereference.txt` тип `human` — MR/MRS/CHD/INF.
13. **Коды ошибок не сходятся с примерами.** В примере `1000206` идёт с текстом «The field value does not match the possible options» (в таблице это текст `5000021`); `1000205` — с текстом «Check visa expiration date»; в `updateinsurances.txt` код `5000012` — с текстом «Service is not available for people: 2» (в таблице это `5000013`). `5000030` и `5000031` имеют одинаковое сообщение. Кодов `5000002`–`5000004`, `5000009`, `5000023` в таблице нет.
14. **Три формата ошибок.** Одиночная, список `errors`, и `details` по ключам туристов (только в `updatepeople.txt`, 2025.09). `errors.txt` про `details` и про `offer_guid` в ошибках страховок не говорит.
15. **Справочники в `updatepeople.txt` устарели на вид.** `nationality` предлагается брать «через XML-шлюз и WEB-сервисы», хотя есть `Booking_GetStates` (2025.02); `identity_document` дан жёстким списком (0–3), хотя есть `Booking_GetPeopleDocuments`. Раздел 2025.09 не упоминает `Booking_GetPeopleFields` (2025.11).
16. **Покупатель.** `Booking_GetBuyerFields` отдаёт поля покупателя, `Booking_GetPeopleDocuments` принимает `people_type=buyer`, но метода для передачи данных покупателя в разделе нет. Пример ответа `Booking_GetBuyerFields` дословно скопирован с `Booking_GetPeopleFields`. Ошибки `5000025`–`5000028` ссылаются на `Auth_Login`, `Auth_RefreshToken` и методы `partner:*` из других разделов.
17. **`Booking_GetPeopleDocuments`.** `claim_guid` назван параметром, но в примере URL его нет. Описание `unlimited` двусмысленно («его заполнение при бронировании не требуется»).
18. **Обязательность параметров почти нигде не указана.** Явно «опциональный» назван только `comment` в `Booking_SaveClaim`.
19. **Необъяснённые поля.** В `getclaiminfo.txt`: `partner_id`, `partpass_id`, `tour_state_from_id`, `checkin`, `tour_state_id`, `has_alternative`, `route_index`. `is_removable` описан для услуг и страховок, но в примере у `services` его нет. В `getstates.txt` поля не описаны совсем.
20. **Неверный JSON в примерах.** `getfreights.txt` (массив с ключами, нет запятой), `getfreightservices.txt` (нет запятой), `deleteinsurances.txt` (двойные кавычки, лишние запятые), `getstates.txt` (лишние запятые, незакрытая разметка URL), `checkclaim.txt` (фрагменты без внешних скобок).
21. **Числа строками.** `price`, `commission`, `male`, `is_removable`, `has_alternative` в примерах — строки, а `required`, `selected`, `success` — числа. Правило не описано.
22. **XML.** `postman.txt` говорит, что формат можно менять json<->xml, но XML-примеров в разделе нет ни одного.
23. **Вложения отсутствуют.** Архив коллекции Postman и картинки (`samo_api_authorization.jpg`, `samo_api_variables.jpg`, `samo_api_scripts.jpg`, `get_people_fields_1.png`) в `pages/booking/` не лежат.

## Прочитанные файлы

| Файл | Строк |
|---|---|
| `pages/booking/calcclaim.txt` | 44 |
| `pages/booking/checkclaim.txt` | 47 |
| `pages/booking/deleteinsurances.txt` | 63 |
| `pages/booking/deleteservice.txt` | 37 |
| `pages/booking/errors.txt` | 90 |
| `pages/booking/fieldtypereference.txt` | 11 |
| `pages/booking/getbuyerfields.txt` | 75 |
| `pages/booking/getclaiminfo.txt` | 185 |
| `pages/booking/getfreights.txt` | 89 |
| `pages/booking/getfreightservices.txt` | 53 |
| `pages/booking/getinsurances.txt` | 110 |
| `pages/booking/getpeopledocuments.txt` | 56 |
| `pages/booking/getpeoplefields.txt` | 75 |
| `pages/booking/getservices.txt` | 104 |
| `pages/booking/getstates.txt` | 36 |
| `pages/booking/init.txt` | 48 |
| `pages/booking/insuranceusecases.txt` | 6 |
| `pages/booking/postman.txt` | 19 |
| `pages/booking/saveclaim.txt` | 55 |
| `pages/booking/serviceusecases.txt` | 7 |
| `pages/booking/setfreight.txt` | 43 |
| `pages/booking/setinsurances.txt` | 68 |
| `pages/booking/setservice.txt` | 40 |
| `pages/booking/updateinsurances.txt` | 68 |
| `pages/booking/updatepeople.txt` | 231 |
| `pages/booking/updateservice.txt` | 39 |
| `pages/booking/usecases.txt` | 13 |

Всего: 27 файлов, 1712 строк (число строк по `wc -l`). Три заглушки несуществующих страниц (по 168 строк HTML) тоже были прочитаны и затем удалены из копии.
