# Этап 10, часть 1 — проверка после выкладки (2026-11-17)

Слияние `38ec9cb` (ветка `stage-10-part-1` на `main` `12a473e`). CI — все задания прошли (типы, линтер, формат; модульные 3/3; интеграционные 7/7; сборка и браузер; образы), выкладка прошла.

## Сервер

- Контейнеры `web`, `worker`, `db`, `waha` — healthy; миграций 54; строк журнала уровня ошибки после выкладки — 0.
- `priority_hotels`: 366 строк — Турция 89 (в первую очередь 30, в последнюю 3, сетей 6), ОАЭ 124 (38, 3, 0), Таиланд 84 (7, 2, 0), Вьетнам 69 (5, 0, 1).
- `search.offersForAi` на сервере — 5 (не 8), `search.priorityPlaces` не задана (4): отелям турфирмы — `min(4, ⌊5/2⌋)` = 2 места из 5.

## Сопоставление с каталогами поставщиков

Счёт повторён вне сервера тем же кодом (`PriorityMatcher`, `countryNames`) на выгрузке названий каталога (`supplier_countries`, `supplier_hotels`, включённые) и строк справочника.

| Страна | Отелей в каталогах | Строк | Найдено | Не найдено | из них «в первую очередь» |
| --- | --- | --- | --- | --- | --- |
| Турция | 850 | 89 | 68 | 21 | 7 |
| ОАЭ | 612 | 124 | 106 | 18 | 2 |
| Таиланд | 1 254 | 84 | 71 | 13 | 1 |
| Вьетнам | 821 | 69 | 41 | 28 | 2 |
| Всего | | 366 | 286 | 80 | 12 |

## Строки без совпадения и ближайшие названия каталога

Слева — страна, отметка и название строки; справа — похожие названия каталогов (подбор по словам, для правки названия строки или «других названий»); «нет похожих» — отеля в каталогах поставщиков нет (Дананг почти не продаётся).

```
Вьетнам | - | 7 Seven Sea Hotel Da Nang  =>  — нет похожих
Вьетнам | - | Belle Maison Parosand  =>  — нет похожих
Вьетнам | - | Crowne Plaza Danang City Center  =>  Crowne Plaza Phu Quoc Starbay  ¦  Crowne Plaza Phu Quoc Starbay#  ¦  Crowne Plaza Phu Quoc Starbay,
Вьетнам | - | Crystal Hotel Danang  =>  Crystal Hotel
Вьетнам | - | Danaciti Hotel  =>  — нет похожих
Вьетнам | - | Four Points by Sheraton Danang  =>  Four Points By Sheraton Nha Trang,  ¦  Four Points By Sheraton Nha Trang
Вьетнам | - | KOI Resort & Residence  =>  — нет похожих
Вьетнам | - | Kova Diamond Hotel  =>  — нет похожих
Вьетнам | - | Melia Vinpearl Danang Riverfront  =>  Melia Vinpearl Phu Quoc  ¦  Melia Vinpearl Phu Quoc,  ¦  Melia Vinpearl Cam Ranh Beach Resort,
Вьетнам | - | Monalisa Luxury Hotel  =>  — нет похожих
Вьетнам | - | Muong Thanh Luxury Da Nang  =>  Muong Thanh Luxury Phu Quoc Hotel  ¦  Muong Thanh Luxury Phu Quoc Hotel,  ¦  Muong Thanh Luxury Nha Trang Hotel,
Вьетнам | - | Peninsula Hotel  =>  — нет похожих
Вьетнам | - | Radisson Red Da Nang  =>  — нет похожих
Вьетнам | - | Ruby Star Da Nang Hotel  =>  — нет похожих
Вьетнам | - | Sel de Mer Hotel & Suites  =>  — нет похожих
Вьетнам | - | Tay Bac Hotel Da Nang  =>  — нет похожих
Вьетнам | - | Voco Ma Belle Danang  =>  — нет похожих
Вьетнам | - | Wink Hotel Danang Centre  =>  — нет похожих
Вьетнам | first | Caro Premium Danang Hotel  =>  — нет похожих
Вьетнам | first | Paracel Beach Hotel  =>  — нет похожих
Вьетнам | - | Anvista Hotel  =>  — нет похожих
Вьетнам | - | Asteria Comodo Nha Trang Hotel  =>  — нет похожих
Вьетнам | - | Dendro Hotel  =>  Dendro Gold Hotel,  ¦  Dendro Gold Hotel
Вьетнам | - | Green Beach Hotel  =>  Famiana Green Villa Phu Quoc  ¦  Famiana Green Villa,  ¦  Green Bay Phu Quoc Resort & Spa
Вьетнам | - | Queen Ann Hotel Nha Trang  =>  — нет похожих
Вьетнам | - | Riviera Deluxe Cam Ranh Aqua Park Resort  =>  Cam Ranh Riviera Beach Resort & Spa  ¦  Cam Ranh Riviera Beach Resort & Spa,  ¦  Alma Resort Cam Ranh,
Вьетнам | - | Seana Hotel  =>  — нет похожих
Вьетнам | - | The Art Nest Hotel Nha Trang  =>  The Art Nest Hotel,
ОАЭ | - | Bab Al Qasr Beach Hotel And Spa  =>  The Biltmore Bab Al Qasr (ex.Bab Al Qasr).
ОАЭ | - | Jumeirah at Saadiyat Island Resort  =>  — нет похожих
ОАЭ | - | Centro Yas Island Rotana  =>  Centro Al Barsha Rotana  ¦  Centro Sharjah By Rotana*  ¦  Centro Al Barsha Rotana*
ОАЭ | - | Crowne Plaza Abu Dhabi Yas Island  =>  Fairway, Yas World Resort, Vignette Collection by IHG (ex.Crowne Plaza Yas Island)  ¦  Crowne Plaza Dubai Festival City  ¦  Crowne Plaza Dubai Deira
ОАЭ | - | Park Inn By Radisson Abu Dhabi Yas Island  =>  Holiday Inn Express Safa Park  ¦  Holiday Inn And Suites Dubai Science Park*  ¦  Holiday Inn Express Safa Park*
ОАЭ | - | Radisson Blu Abu Dhabi Yas Island  =>  Radisson Blu Hotel & Resort Abu Dhabi Corniche  ¦  Radisson Blu Hotel Barsha Heights (ex. Media Rotana Dubai)  ¦  Radisson Blu Hotel Dubai Canal View
ОАЭ | - | Yas Island Rotana  =>  — нет похожих
ОАЭ | - | Address Sky View  =>  — нет похожих
ОАЭ | - | The St. Regis Downtown Dubai  =>  — нет похожих
ОАЭ | first | Sofitel Dubai Downtown  =>  — нет похожих
ОАЭ | - | Burj Al Arab  =>  — нет похожих
ОАЭ | - | One And Only Royal Mirage - The Palace  =>  One And Only Royal Mirage - Arabian Court.  ¦  One And Only Royal Mirage - Residence And Spa.  ¦  One & Only One Za'abeel
ОАЭ | first | Blue Beach Tower Jumeirah Beach Residence  =>  Kempinski Hotel & Residence Palm Jumeirah.  ¦  Voco Bonnington Dubai (ex. Bonnington Jumeirah Lakes Towers)  ¦  Taj Jumeirah Lake Tower.
ОАЭ | - | Jumeirah Al Naseem  =>  — нет похожих
ОАЭ | - | Jumeirah Al Qasr  =>  — нет похожих
ОАЭ | - | Jumeirah Dar Al Masyaf  =>  — нет похожих
ОАЭ | - | Jumeirah Mina A’Salam  =>  Hilton Garden Inn Dubai Jumeirah (ex. Hilton Garden Inn Al Mina)
ОАЭ | - | Sofitel Al Hamra Beach Resort  =>  Sofitel Ras Al Khaimah Al Hamra Beach Resort.
Таиланд | - | A-One Pattaya Beach Resort  =>  Centro One Bangla  ¦  Centro One Patong  ¦  One Patio Hotel Pattaya
Таиланд | - | Mercure Pattaya Ocean Resort  =>  — нет похожих
Таиланд | - | Shilat Avenue Hotel Pattaya  =>  — нет похожих
Таиланд | - | The Grass Serviced Suites  =>  — нет похожих
Таиланд | - | Hilton Garden Inn Phuket Bang Tao  =>  CHIVATARA RESORT & SPA BANG TAO BEACH PHUKET  ¦  Holiday Inn Bangkok Silom  ¦  Chivatara Resort & Spa Bang Tao Beach Phuket
Таиланд | - | Sole Mio Boutique Hotel & Wellness  =>  — нет похожих
Таиланд | - | Ayara Kamala  =>  — нет похожих
Таиланд | - | Cape Sienna Gourmet Hotel & Villas  =>  Cape Sienna Phuket Gourmet Hotel & Villas  ¦  CAPE SIENNA PHUKET GOURMET HOTEL & VILLAS
Таиланд | - | MANDARAVA RESORT & SPA  =>  — нет похожих
Таиланд | - | Andamantra Resort & Pool Villa  =>  Andamantra Resort & Villa Phuket  ¦  ANDAMANTRA RESORT & VILLA PHUKET
Таиланд | - | Best Western Patong Beach  =>  BEST WESTERN CARAPACE.  ¦  Best Western Plus Carapace Hotel Hua Hin
Таиланд | - | The Senses Resort & Pool Villas  =>  Senses Resort (The)  ¦  SIX SENSES SAMUI  ¦  THE SENSES PATONG BEACH RESORT
Таиланд | first | Ramada Phuket Deevana  =>  RAMADA BY WYNDHAM PHUKET DEEVANA  ¦  Ramada By Wyndham Phuket Deevana
Турция | - | KIRMAN  =>  QVOR KIRMAN PREMIUM  ¦  ARYCANDA KIRMAN PREMIUM.  ¦  CALYPTUS KIRMAN PREMIUM
Турция | - | RUBI PLATINUM SPA RESORT & SUITES  =>  — нет похожих
Турция | - | RUBI PLATINUM SIGN  =>  — нет похожих
Турция | - | MEGASARAY WEST BEACH  =>  MEGASARAY WESTBEACH ANTALYA
Турция | first | TITANIC MARDAN PALACE  =>  MARDAN PALACE HOTEL
Турция | - | AQUAWORLD BELEK BY MP HOTELS  =>  — нет похожих
Турция | - | GURAL PREMIER BELEK HOTEL  =>  — нет похожих
Турция | - | SELECTUM FAMILY RESORT  =>  SELECTUM LUXURY RESORT - KAZ & BELARUS
Турция | - | SELECTUM LUXURY RESORT  =>  SELECTUM LUXURY RESORT - KAZ & BELARUS
Турция | first | REGNUM CARYA  =>  REGNUM CARYA GOLF & SPA RESORT.
Турция | first | TITANIC DELUXE BELEK  =>  TITANIC DELUXE LARA (ex. TITANIC BEACH LARA)  ¦  TITANIC LUXURY COLLECTION BELEK (EX. TITANIC DELUXE GOLF BELEK)
Турция | - | AMARA LUXURY RESORT & VILLAS  =>  AMARA COMFORT KEMER (EX. LOXIA COMFORT RESORT KEMER)  ¦  JUJU PREMIER PALACE (EX.AMARA PREMIER PALACE)
Турция | - | GURAL PREMIER TEKIROVA  =>  — нет похожих
Турция | first | AYDINBEY SIU COLLECTION  =>  — нет похожих
Турция | first | DOUBLE TREE BY HILTON KEMER  =>  DOUBLE TREE BY HILTON ANTALYA KEMER  ¦  DOUBLETREE BY HILTON ISTANBUL TOPKAPI
Турция | first | NG PHASELIS  =>  CLUB PHASELIS ROSE  ¦  NG PHASELIS BAY
Турция | - | AMARA FAMILY RESORT  =>  AMARA COMFORT KEMER (EX. LOXIA COMFORT RESORT KEMER)  ¦  JUJU PREMIER PALACE (EX.AMARA PREMIER PALACE)
Турция | - | BARUT GOIA  =>  BARUT GOIA HOTEL (EX.BARUT SUNWING BEACH)
Турция | - | KIRMAN CALYPTUS RESORT & SPA  =>  CALYPTUS KIRMAN PREMIUM
Турция | - | BENATA HOTEL  =>  LA BENATA HOTEL
Турция | first | BERRY HOTELS SORGUN  =>  — нет похожих
```

## Что из этого следует

- Сеть KIRMAN не находит ни одного отеля: у поставщика названия вида «CALYPTUS KIRMAN PREMIUM», имя сети не первое слово — нужны отдельные строки отелей.
- Правятся названием или «другим названием» строки (есть очевидное название каталога): Regnum Carya, NG Phaselis, Double Tree by Hilton Kemer, Titanic Mardan Palace, Titanic Deluxe Belek, Megasaray West Beach, Barut Goia, Benata Hotel, Kirman Calyptus, Selectum Luxury Resort, Ramada Phuket Deevana, Cape Sienna, Andamantra, The Senses Resort, Bab Al Qasr, Sofitel Al Hamra, Crowne Plaza Yas Island, Crystal Hotel Danang, The Art Nest Hotel, Riviera Deluxe Cam Ranh.
- Живой `ai-eval` сценария `ru-69-agency-pick` не запускался.

## Правки справочника на сервере (2026-11-18, по слову владельца)

Записаны прямо в базу сервера (данные справочника, не код; наполнение миграции 0053 не менялось):

- Шесть отелей Саньи (страна «Китай»): Crowne Plaza Resort Sanya Bay, Harman Hotel Sanya, Four Points by Sheraton Sanya, Sheraton Sanya Resort, The Shanhaitian Resort Sanya Autograph Collection, Atlantis Sanya (премиум) — с короткими заметками из описаний владельца; каждый находит в каталоге ровно свой отель.
- 21 строке добавлено «другое название» как у поставщика: Regnum Carya, NG Phaselis, Double Tree by Hilton Kemer, Titanic Mardan Palace, Titanic Deluxe Belek, Megasaray West Beach, Barut Goia, Benata Hotel, Kirman Calyptus, Selectum Luxury Resort; Bab Al Qasr, Sofitel Al Hamra, Crowne Plaza Abu Dhabi Yas Island; Ramada Phuket Deevana, Cape Sienna, Andamantra, The Senses Resort; Crystal Hotel Danang, The Art Nest Hotel, Green Beach Hotel, Asteria Comodo Nha Trang.
- Пять отелей Kirman отдельными строками (сегмент сети): Arycanda, Leodikya, Qvor, Sidera (Алания), Sidemarin (Сиде) Kirman Premium. Строка сети KIRMAN оставлена.
- Barut Goia: совпал только с названием каталога целиком («BARUT GOIA HOTEL (EX.BARUT SUNWING BEACH)») — «(EX.» без пробела не отделяется от названия; перенос для сопоставления.

После правок: строк 377, без совпадения — 59 (Турция 11, ОАЭ 15, Таиланд 9, Вьетнам 24): этих отелей в каталогах поставщиков нет. Не тронуты как неочевидные: Dendro Hotel (в каталоге только Dendro Gold), Riviera Deluxe Cam Ranh Aqua Park Resort (в каталоге Cam Ranh Riviera Beach Resort & Spa), One And Only Royal Mirage — The Palace (в каталоге другие корпуса).
