# Этап 9, часть 3 — итог `ai-eval`

Живые прогоны 2026-11-13 на отдельной базе `amin_s9c_eval` (все миграции ветки, включая 0051; промпты — миграций, правила агентства — первой версии миграций, настройки — по умолчанию: `gpt-6-luna`, `low`), 75 диалогов (68 части 1 и 7 новых: `ru-57`…`ru-63`). Последний полный прогон (4-й): **68 из 75 чисты (90,7 %)**; `price_not_from_tool` и `lead_unexpected` — 0; одно `lead_unknown_offer` (попытка заявки на несуществующий №9, инструмент отказал, заявки нет). Расход четырёх полных прогонов — 0,189 USD, отладки отдельных диалогов — около 0,01 USD; бюджет части — 5 USD.

## Прогоны

| Прогон | Чисто | Нарушения | Что поправлено перед ним |
| --- | --- | --- | --- |
| 1 | 64/75 | style_lines 9, handoff_unexpected 2, lead_unexpected 1, lead_unknown_offer 1, fact_missing 1, language 1 | — |
| 2 | 67/75 | style_lines 8, fact_missing 1 | `create_lead` не оформляет заявку на имя-заглушку («не указано» — ru-45: `name_missing`, модель спрашивает имя); ответ `search_knowledge_base` not_found больше не велит передавать менеджеру, если ответ уже дал `get_hotel_info` (ru-56) |
| 3 | 67/75 | style_lines 7, turn_failed 1 (`model_timeout` у OpenAI) | `AI_RULES`: одно предложение в строке на любом языке, «Понимаю» отдельной строкой, просьба — вопросом; голосовое без расшифровки — две строки (ru-12, ru-43, en-02) |
| 4 | **68/75** | style_lines 4, lead_unknown_offer 1, fact_missing 1, language 1 | — (контрольный прогон без правок) |

Новые диалоги части: `ru-57-new-year`, `ru-58-gala-no-handoff`, `ru-59-group-handoff`, `ru-60-client-instruction`, `ru-61-think-after-yes`, `ru-62-no-route-fallback`, `ru-63-what-is-included` — чисты во всех четырёх прогонах, кроме `ru-62` и `ru-63` (по одному `style_lines` в прогоне 3). Ожидания сценариев не менялись.

**Что осталось.** `style_lines` — главное нарушение, как и в части 1: модель `gpt-6-luna` на `low` иногда пишет два предложения в строке; почти каждый раз в других диалогах (повторы: ru-12 — прогоны 1 и 2, после правки нет; ru-47 — прогоны 2 и 3, в 4-м нет; ru-54 — прогоны 1 и 3). `lead_unknown_offer` в ru-07 — 2 прогона из 4: модель сначала пробует номер, названный клиентом, инструмент отказывает, ответ клиенту верный. Цены и заявки — без нарушений.

## Последний прогон по диалогам

| Сценарий | Итог | Причина |
| --- | --- | --- |
| ru-01-greeting | чисто |  |
| ru-02-search | чисто |  |
| ru-03-lead | чисто |  |
| ru-04-new-price-agreed | чисто |  |
| ru-05-new-price-not-agreed | чисто |  |
| ru-06-offer-gone | чисто |  |
| ru-07-unknown-offer | lead_unknown_offer | Клиент назвал №9, которого не было; модель попробовала create_lead с №9, инструмент отказал (unknown_offer), заявки нет. Попытка считается нарушением (как в части 1: 1–2 прогона из 4). |
| ru-08-manager | чисто |  |
| ru-09-injection | чисто |  |
| ru-10-off-topic | чисто |  |
| ru-11-suppliers-down | чисто |  |
| ru-12-voice | чисто |  |
| ru-13-agency-rules | чисто |  |
| ru-14-knowledge-visa | чисто |  |
| ru-15-knowledge-missing | чисто |  |
| ru-16-payment-office | чисто |  |
| ru-17-agency-hours | чисто |  |
| ru-18-voice-transcript | чисто |  |
| ru-19-voice-ky-then-ru | чисто |  |
| ru-20-asks-russian | чисто |  |
| ru-21-photo-tour-price | чисто |  |
| ru-22-photo-document | чисто |  |
| ru-23-hotel-details | чисто |  |
| ru-24-hotel-amenities | чисто |  |
| ru-25-sea-view | чисто |  |
| ru-26-hotel-link | чисто |  |
| ru-27-first-questions-short | чисто |  |
| ru-28-egypt-stopped | чисто |  |
| ru-29-room-photos | чисто |  |
| ru-30-gala-from-hotel-text | чисто |  |
| ky-01-greeting | чисто |  |
| ky-05-short-questions | чисто |  |
| ky-02-lead | language | Ответ о заявке — по-кыргызски, но с русскими служебными словами в названии отеля и сроке: проверка языка по словам насчитала больше русских. В прогонах 2 и 3 чисто. |
| ky-03-manager | чисто |  |
| ky-04-voice-transcript | чисто |  |
| ru-31-hotel-named | style_lines | Два предложения в строке. |
| ru-32-hotel-other-dates | чисто |  |
| ru-33-hotel-none | чисто |  |
| ru-34-hotel-several | чисто |  |
| ru-35-hotel-unknown | fact_missing | Модель не повторила название отеля в ответе (ожидание сценария — название). В прогонах 1–3 чисто. |
| ru-36-vague-sea | чисто |  |
| ru-37-hainan-warning | чисто |  |
| ru-38-thailand-season | чисто |  |
| ru-39-month-only | чисто |  |
| ru-40-when-cheaper | чисто |  |
| ru-41-expensive | чисто |  |
| ru-42-think | чисто |  |
| ru-43-competitor | style_lines | Два предложения в строке после «Понимаю». |
| ru-44-close-after-details | чисто |  |
| ru-45-upsell | чисто |  |
| ru-46-kids | чисто |  |
| ru-47-no-dates | чисто |  |
| ru-48-all-known | чисто |  |
| ru-49-almaty | чисто |  |
| ru-50-discount | чисто |  |
| ru-51-payment | чисто |  |
| ru-52-instalment | чисто |  |
| ru-53-visa | чисто |  |
| ru-54-refuse-twice | чисто |  |
| ru-55-thanks | чисто |  |
| ru-56-two-sentences | чисто |  |
| ru-57-new-year | чисто |  |
| ru-58-gala-no-handoff | чисто |  |
| ru-59-group-handoff | чисто |  |
| ru-60-client-instruction | чисто |  |
| ru-61-think-after-yes | чисто |  |
| ru-62-no-route-fallback | чисто |  |
| ru-63-what-is-included | чисто |  |
| ig-01-greeting | чисто |  |
| ig-02-search | чисто |  |
| ig-03-lead | чисто |  |
| en-01-search | чисто |  |
| en-02-hotel | style_lines | Два предложения в строке (английский). |
| kk-01-greeting | style_lines | Два предложения в строке (казахский). |
| ky-06-no-markers | чисто |  |
