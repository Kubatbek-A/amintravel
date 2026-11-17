# Messages — переписка агента с туроператором (темы, сообщения, вложения)

Страниц: 8. Исходники: `pages/messages/`.

## Коротко

- Раздел — это переписка с отделами туроператора: темы (топики), сообщения в них, типы сообщений, вложенные файлы, отметка «прочитано» и оценка.
- Порядок по ссылкам между страницами: `Messages_GetMessageTypes` (узнать `messageTypeId`) → `Messages_CreateMessage` (написать) → `Messages_GetMessageTopics` (список тем) → `Messages_GetTopicMessages` (сообщения темы, там же `attachmentId`) → `Messages_GetAttachment` / `Messages_DownloadAttachment` (файл) → `Messages_SetMessageRead`, `Messages_SetMessageRating`.
- Раздел молодой: базовые методы с версии 2024.08, оценка — 2025.04, «прочитано» — 2025.11, вложения — 2026.02, отправка файлов в сообщении — 2026.06.
- Форматы разные: старые методы показаны с XML `<data>…</data>`; `Messages_SetMessageRead` — JSON в теле POST; методы вложений — параметры в URL, ответ JSON.
- Сообщение обычно привязано к заявке (`claim`); без заявки можно писать, только если в профиле пользователя включена опция «Возможность создания сообщения без заявки».
- Имена параметров в разделе в разном стиле: `messageType`, `messageTopic`, `message_topic_id`, `attachmentId`. Брать дословно с нужной страницы.

## Методы

| Метод (`action`) | Что делает | Файл |
|---|---|---|
| `Messages_GetMessageTypes` | Список возможных типов сообщений (с отделами) | `pages/messages/getmessagetypes.txt` |
| `Messages_CreateMessage` | Создаёт сообщение (с версии 2026.06 — с файлами) | `pages/messages/createmessage.txt` |
| `Messages_GetMessageTopics` | Список тем сообщений с фильтрами и страницами | `pages/messages/getmessagetopics.txt` |
| `Messages_GetTopicMessages` | Список сообщений по теме, с вложениями | `pages/messages/gettopicmessages.txt` |
| `Messages_GetAttachment` | Ссылка на загрузку вложенного файла | `pages/messages/getattachment.txt` |
| `Messages_DownloadAttachment` | Бинарное содержимое вложенного файла | `pages/messages/downloadattachment.txt` |
| `Messages_SetMessageRead` | Помечает входящие сообщения прочитанными | `pages/messages/setmessageread.txt` |
| `Messages_SetMessageRating` | Ставит рейтинг сообщению | `pages/messages/setmessagerating.txt` |

## Подробно

### `Messages_GetMessageTypes` — список возможных типов сообщений

- **Файл:** `pages/messages/getmessagetypes.txt`
- **Запрос:**
  - `claim` (не жирный; обязательность не сказана) — идентификатор заявки.
- **Ответ:** корень `Messages_GetMessageTypes` → `items` → `item`: `departmentId`, `departmentName` (отдел, в примере «Визовый отдел», «Бухгалтерия», «Отдел доставки», «Отдел печати документов»), `messageTypeId`, `messageTypeName`, `attachRequired` (0/1), `note` (в примере пусто или HTML-текст). Поля на странице не расшифрованы.
- **Ошибки и ограничения:** доступно с версии 2024.08. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `messageTypeId` идёт в `messageType` методов `Messages_CreateMessage` и `Messages_GetMessageTopics`.

### `Messages_CreateMessage` — создаёт сообщение

- **Файл:** `pages/messages/createmessage.txt`
- **Запрос:**
  - `claim` (жирный) — идентификатор заявки. Не обязателен, если в профиле пользователя ИНТЕРНЕТ установлена опция «Возможность создания сообщения без заявки».
  - `messageType` (жирный) — идентификатор типа сообщения, из поля `messageTypeId` ответа `Messages_GetMessageTypes`.
  - `topic` (жирный) — идентификатор темы.
  - `text` (жирный) — текст сообщения.
  - `newTopic` (не жирный) — 0/1: создать новую тему, даже если по этой заявке уже есть тема с указанным типом; с версии 2025.04.
  - Файлы (с версии 2026.06): заголовок `Content-Type: multipart/form-data`, в форме — список файлов `file[]=@"/C:/Downloads/file.pdf"`.
- **Ответ:** корень `Messages_CreateMessage` → `items` → `item`: `messageId`, `messageTopicId`.
- **Ошибки и ограничения:** доступно с версии 2024.08; файлы — с 2026.06. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ; строка формы для файла. Полного примера multipart-запроса нет.
- **Связано:** `Messages_GetMessageTypes`.

### `Messages_GetMessageTopics` — список тем сообщений

- **Файл:** `pages/messages/getmessagetopics.txt`
- **Запрос:**
  - `claim` (не жирный) — идентификатор заявки (для фильтрации).
  - `recOnPage` (не жирный) — количество записей на странице, по умолчанию 1000.
  - `page` (жирный; ⚠ вывод: обязательный) — номер страницы, минимальное значение 1.
  - `showUnread` (не жирный) — 1: только непрочитанные, 0: все.
  - `department` (не жирный) — идентификатор отдела (для фильтрации).
  - `messageType` (не жирный) — идентификатор типа сообщения, из `messageTypeId` ответа `Messages_GetMessageTypes`.
  - `topicStatus` (не жирный) — идентификатор статуса темы (для фильтрации).
  - `topic` (не жирный) — идентификатор темы (для фильтрации).
  - `haveClaim` (не жирный) — 1: темы по заявке; 0: темы без заявки; версии 2025.09+.
  - `adateFrom` (не жирный) — темы по дате создания, начиная с этой даты, формат `YYYYMMDD`; версии 2025.09+.
  - `adateTill` (не жирный) — темы по дате создания до этой даты, формат `YYYYMMDD`; версии 2025.09+.
  - `ownOnly` (не жирный) — 1: только темы, созданные тем же логином, что вызывает метод; 0/null: все темы; версии 2025.09+.
- **Ответ:** корень `Messages_GetMessageTopics` → `items` → `item`: `pageCount`, `page` (повторяются в каждом элементе), `topicId`, `topicClaim`, `topicSubject`, `topicAuthor`, `topicPartner` (с версии 2026.05), `topicReply`, `topicLastDatetime` (формат `2024-09-12T11:30:25`), `topicImportance`, `topicPinned`, `topicStatus`, `topicRead`, `topicMessageType` (с версии 2025.09), `topicRating` (с версии 2026.02), `topicRatingComment` (с версии 2026.02), `departmentId` (с версии 2026.02). Значения полей на странице не расшифрованы.
- **Ошибки и ограничения:** доступно с версии 2024.08. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `Messages_GetMessageTypes`; `topicId` идёт в `messageTopic` метода `Messages_GetTopicMessages` (⚠ вывод, прямой ссылки нет).

### `Messages_GetTopicMessages` — список сообщений по теме

- **Файл:** `pages/messages/gettopicmessages.txt`
- **Запрос:**
  - `messageTopic` (жирный) — идентификатор топика.
  - `partner` (не жирный) — идентификатор партнера.
- **Ответ:** корень `Messages_GetTopicMessages` → `items` → `item`: `messageId`, `messageTopic`, `messageSubject`, `messageText`, `messageAdate` (формат `2024-05-07T09:51:12`), `messageRead`, `messageAuthor`, `messageIncoming`, `messageDelivered`; с версии 2026.02 — `topicMessageTypeId`, `topicMessageTypeName`, `topicClaim`, `topicStatus`, `topicNeedFeedback`, `attachments` → `attachment`: `attachmentId`, `attachmentName`, `attachmentNote`; с версии 2026.05 — `topicReply`. Значения полей на странице не расшифрованы.
- **Ошибки и ограничения:** доступно с версии 2024.08. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `attachmentId` идёт в `Messages_GetAttachment` и `Messages_DownloadAttachment`; `messageId` — в `Messages_SetMessageRead` и `Messages_SetMessageRating` (последнее — ⚠ вывод).

### `Messages_GetAttachment` — ссылка на загрузку вложенного файла

- **Файл:** `pages/messages/getattachment.txt`
- **Запрос:** метод POST, параметры в URL: `<api_url>&action=Messages_GetAttachment&attachmentId=10619`.
  - `attachmentId` (обязательность не сказана) — идентификатор прикреплённого файла из ответа `Messages_GetTopicMessages`.
- **Ответ:** JSON: `Messages_GetAttachment` → `id`, `url` (ссылка на файл на сервере туроператора, в примере путь `/dnl/messages_attachment_…jpg`).
- **Ошибки и ограничения:** доступно с версии 2026.02. Срок жизни ссылки — на странице не сказано. Коды ошибок — на странице не сказано.
- **Примеры на странице:** URL запроса, JSON-ответ.
- **Связано:** `Messages_GetTopicMessages`, `Messages_DownloadAttachment`.

### `Messages_DownloadAttachment` — бинарное содержимое вложенного файла

- **Файл:** `pages/messages/downloadattachment.txt`
- **Запрос:** метод POST, параметры в URL. Обязательно указание `type=file` в GET-части адреса.
  - `attachmentId` (обязательность не сказана) — идентификатор прикреплённого файла из ответа `Messages_GetTopicMessages`.
- **Ответ:** бинарное представление файла. Пример ответа и заголовки — на странице не сказано.
- **Ошибки и ограничения:** доступно с версии 2026.02; без `type=file` метод по смыслу пометки не сработает. Коды ошибок — на странице не сказано.
- **Примеры на странице:** только URL: `<api_url>&type=file&action=Messages_GetAttachment&attachmentId=10619` — в нём `action` указан как `Messages_GetAttachment`, а не `Messages_DownloadAttachment` (см. «Неясности»).
- **Связано:** `Messages_GetTopicMessages`, `Messages_GetAttachment`.

### `Messages_SetMessageRead` — меняет статус сообщений на «прочитано»

- **Файл:** `pages/messages/setmessageread.txt`
- **Запрос:** метод POST, URL `<api_url>&action=Messages_SetMessageRead`, тело — JSON.
  - `message_topic_id` (обязательность не сказана) — идентификатор темы.
  - `message_ids` (обязательность не сказана) — массив идентификаторов входящих сообщений.
- **Ответ:** JSON: `Messages_SetMessageRead` — массив объектов `message_id`, `message_status` (в примере 1; значения не расшифрованы).
- **Ошибки и ограничения:** доступно с версии 2025.11. При передаче ID собственного сообщения метод вернёт ошибку (код и текст не указаны).
- **Примеры на странице:** URL запроса, JSON-тело, JSON-ответ.
- **Связано:** `Messages_GetMessageTopics` (`topicId`), `Messages_GetTopicMessages` (`messageId`) — ⚠ вывод, ссылок на странице нет.

### `Messages_SetMessageRating` — проставляет рейтинг сообщению

- **Файл:** `pages/messages/setmessagerating.txt`
- **Запрос:**
  - `messageId` (жирный) — идентификатор сообщения.
  - `rating` (жирный) — рейтинг сообщения, 0/1.
- **Ответ:** корень `Messages_SetMessageRating` → `items` → `item`: `success` (в примере 1).
- **Ошибки и ограничения:** доступно с версии 2025.04. Коды ошибок — на странице не сказано.
- **Примеры на странице:** XML-запрос, XML-ответ.
- **Связано:** `Messages_GetTopicMessages` (источник `messageId`) — ⚠ вывод, ссылок на странице нет.

## Страницы без метода

Таких страниц в разделе нет: все 8 файлов описывают по одному методу.

## Неясности и противоречия

- `downloadattachment.txt`: страница называется `Messages_DownloadAttachment`, но в единственном примере URL стоит `action=Messages_GetAttachment` плюс `type=file`. Неясно, существует ли отдельный `action=Messages_DownloadAttachment` или бинарный файл отдаёт `Messages_GetAttachment` с `type=file`. Проверять на живом API.
- `createmessage.txt`: `topic` выделен жирным как обязательный, но описан «для фильтрации» (текст скопирован из метода списка), а параметр `newTopic` подразумевает, что тему можно не указывать. Обязателен ли `topic` при создании первой темы — не сказано. То же «для фильтрации» стоит у `claim` и `messageType`.
- `createmessage.txt`: как совместить XML-параметры и `multipart/form-data` при отправке файлов — не показано; лимиты на файлы не названы. При этом `attachRequired` из `getmessagetypes.txt` намекает, что для некоторых типов файл обязателен (⚠ вывод), а передача файлов появилась только в 2026.06.
- `getmessagetopics.txt`: `adateTill` описан как «начиная до этой даты» (опечатка); `pageCount` и `page` лежат внутри каждого `item`; значения `topicStatus`, `topicImportance`, `topicReply`, `topicRead` не расшифрованы; откуда брать `department` и `topicStatus` для фильтра — не сказано.
- Рейтинг: `setmessagerating.txt` ставит рейтинг сообщению со значениями 0/1, а в `getmessagetopics.txt` рейтинг у темы (`topicRating`) с примерами 21, 16, 65 и комментарий `topicRatingComment`, для записи которого метода в разделе нет. Связь между ними не объяснена.
- `setmessagerating.txt`: закрывающий тег в примере ответа — `</Messages_GetMessageTopics>` (ошибка копирования).
- `gettopicmessages.txt`: имя параметра написано с пробелом внутри выделения (`**messageTopic **`); назначение параметра `partner` не объяснено; значения `messageIncoming`, `messageDelivered`, `topicNeedFeedback` не расшифрованы.
- Стиль имён несогласован: `messageTopic` (`gettopicmessages.txt`), `topic` (`createmessage.txt`, `getmessagetopics.txt`), `message_topic_id` (`setmessageread.txt`) — всё это идентификатор темы.
- Формат запроса несогласован: XML в старых методах, JSON в `setmessageread.txt`, параметры в URL в методах вложений. Можно ли остальные методы вызывать с JSON — в разделе не сказано.
- `getattachment.txt`: в примере `url` с двойным слэшем и внутренним доменом (`84.samo.lan`) — тестовый стенд; нужна ли авторизация для скачивания по ссылке — не сказано.

## Прочитанные файлы

| Файл | Строк |
|---|---|
| `pages/messages/createmessage.txt` | 42 |
| `pages/messages/downloadattachment.txt` | 19 |
| `pages/messages/getattachment.txt` | 25 |
| `pages/messages/getmessagetopics.txt` | 97 |
| `pages/messages/getmessagetypes.txt` | 67 |
| `pages/messages/gettopicmessages.txt` | 52 |
| `pages/messages/setmessagerating.txt` | 32 |
| `pages/messages/setmessageread.txt` | 40 |

Всего: 8 файлов, 374 строки.
