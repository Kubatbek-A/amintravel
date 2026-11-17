# Все методы SAMO Online API по алфавиту

Собрано из таблиц «Методы» в `summary/*.md`. Колонка «Сводка» — где читать коротко, «Страница» — полный текст.

Методов: 224.

| Метод (`action`) | Что делает | Сводка | Страница |
|---|---|---|---|
| `Agencies_METROSTATIONS` | Станции метро города, у которых есть партнёры | `summary/agencies.md` | `pages/agencies/metrostations.txt` |
| `Agencies_SEARCH` | Информация о партнёрах, найденных по параметрам | `summary/agencies.md` | `pages/agencies/search.txt` |
| `Agencies_TOWNS` | Все возможные города партнёров | `summary/agencies.md` | `pages/agencies/towns.txt` |
| `Alfabank_NewPayment` | Создаёт ссылку на оплату заявки | `summary/alfabank.md` | `pages/alfabank/newpayment.txt` |
| `Alfabank_PayData` | Данные по заявке для оплаты: сумма, валюта, границы, комиссия | `summary/alfabank.md` | `pages/alfabank/paydata.txt` |
| `Alfabank_SbpQr` | Выдаёт QR-код СБП | `summary/alfabank.md` | `pages/alfabank/sbpqr.txt` |
| `Alfabank_SbpQrB2B` | Регистрирует одноразовую платёжную ссылку и QR СБП B2B | `summary/alfabank.md` | `pages/alfabank/sbpqrb2b.txt` |
| `Alfabank_SbpQrB2BStatus` | Входящие платежи по ссылке B2B | `summary/alfabank.md` | `pages/alfabank/sbpqrb2bstatus.txt` |
| `Alfabank_SbpQrStatus` | Статус оплаты по QR СБП | `summary/alfabank.md` | `pages/alfabank/sbpqrstatus.txt` |
| `Ameria_NewPayment` | Создаёт ссылку для оплаты заявки | `summary/ameria.md` | `pages/ameria/newpayment.txt` |
| `Ameria_PayData` | Данные по заявке для оплаты | `summary/ameria.md` | `pages/ameria/paydata.txt` |
| `Auth_Login` | Вход физического лица по логину и паролю, выдаёт токен авторизации и рефреш-токен | `summary/auth.md` | `pages/auth/login.txt` |
| `Auth_RefreshToken` | По рефреш-токену выдаёт новый токен авторизации и новый рефреш-токен | `summary/auth.md` | `pages/auth/refreshtoken.txt` |
| `BankAccounts_CreateAccount` | Создаёт банковский счёт | `summary/bankaccounts.md` | `pages/bankaccounts/createaccount.txt` |
| `BankAccounts_DeleteAccount` | Удаляет банковский счёт | `summary/bankaccounts.md` | `pages/bankaccounts/deleteaccount.txt` |
| `BankAccounts_GetAccountCurrencies` | Справочник валют для счетов | `summary/bankaccounts.md` | `pages/bankaccounts/getaccountcurrencies.txt` |
| `BankAccounts_GetAccounts` | Список счетов или один счёт по идентификатору | `summary/bankaccounts.md` | `pages/bankaccounts/getaccounts.txt` |
| `BankAccounts_GetAccountTypes` | Справочник типов счетов | `summary/bankaccounts.md` | `pages/bankaccounts/getaccounttypes.txt` |
| `BankAccounts_GetBankByBik` | Данные банка по БИК | `summary/bankaccounts.md` | `pages/bankaccounts/getbankbybik.txt` |
| `BankAccounts_GetBanks` | Список банков | `summary/bankaccounts.md` | `pages/bankaccounts/getbanks.txt` |
| `BankAccounts_UpdateAccount` | Изменяет банковский счёт | `summary/bankaccounts.md` | `pages/bankaccounts/updateaccount.txt` |
| `BonusManager_GetBonusByClaim` | Сколько бонусов доступно для оплаты заявки | `summary/bonusmanager.md` | `pages/bonusmanager/paydata.txt` |
| `BonusManager_GetFutureBonus` | Возможный бонус при своевременной оплате заявки | `summary/bonusmanager.md` | `pages/bonusmanager/futurebonus.txt` |
| `BonusManager_GetInfo` | Вся информация по бонусам агентства, по каждому пользователю | `summary/bonusmanager.md` | `pages/bonusmanager/info.txt` |
| `BonusManager_PayClaim` | Оплачивает заявку бонусами | `summary/bonusmanager.md` | `pages/bonusmanager/pay.txt` |
| `Booking_CalcClaim` | Считает стоимость заявки и проверяет её корректность | `summary/booking.md` | `pages/booking/calcclaim.txt` |
| `Booking_CheckClaim` | Статус создания заявки и её номер | `summary/booking.md` | `pages/booking/checkclaim.txt` |
| `Booking_DeleteInsurances` | Удаляет выбранные страховки или доп. риски из заявки | `summary/booking.md` | `pages/booking/deleteinsurances.txt` |
| `Booking_DeleteService` | Удаляет ранее добавленную услугу (обязательную нельзя) | `summary/booking.md` | `pages/booking/deleteservice.txt` |
| `Booking_GetBuyerFields` | Список полей анкеты покупателя с правилами проверки | `summary/booking.md` | `pages/booking/getbuyerfields.txt` |
| `Booking_GetClaimInfo` | Возвращает текущий состав черновой заявки: туристы, рейсы, услуги, страховки, гостиницы | `summary/booking.md` | `pages/booking/getclaiminfo.txt` |
| `Booking_GetFreights` | Список доступных рейсов (перевозок), сгруппированных в предложения по `offer_guid` | `summary/booking.md` | `pages/booking/getfreights.txt` |
| `Booking_GetFreightServices` | Список услуг, привязанных к конкретному рейсу (питание на борту, багаж) | `summary/booking.md` | `pages/booking/getfreightservices.txt` |
| `Booking_GetInsurances` | Список доступных страховок и доп. рисков с ценой на каждого туриста | `summary/booking.md` | `pages/booking/getinsurances.txt` |
| `Booking_GetPeopleDocuments` | Список допустимых документов туриста/покупателя и правила их проверки | `summary/booking.md` | `pages/booking/getpeopledocuments.txt` |
| `Booking_GetPeopleFields` | Список полей анкеты туриста с правилами проверки | `summary/booking.md` | `pages/booking/getpeoplefields.txt` |
| `Booking_GetServices` | Список доступных доп. услуг (трансферы, экскурсии, услуги на рейсах) | `summary/booking.md` | `pages/booking/getservices.txt` |
| `Booking_GetStates` | Справочник стран (`id`, `name`, `iso3`) | `summary/booking.md` | `pages/booking/getstates.txt` |
| `Booking_Init` | Начинает бронирование по `id` предложения из поиска, возвращает `claim_guid` | `summary/booking.md` | `pages/booking/init.txt` |
| `Booking_SaveClaim` | Финальная проверка и бронирование заявки | `summary/booking.md` | `pages/booking/saveclaim.txt` |
| `Booking_SetFreight` | Добавляет в заявку выбранное предложение рейсов на всех туристов | `summary/booking.md` | `pages/booking/setfreight.txt` |
| `Booking_SetInsurances` | Добавляет страховки или доп. риски в заявку | `summary/booking.md` | `pages/booking/setinsurances.txt` |
| `Booking_SetService` | Добавляет услугу (предложение) в заявку для указанных туристов | `summary/booking.md` | `pages/booking/setservice.txt` |
| `Booking_UpdateInsurances` | Меняет список туристов у выбранных страховок или доп. рисков | `summary/booking.md` | `pages/booking/updateinsurances.txt` |
| `Booking_UpdatePeople` | Вносит или обновляет данные туристов в заявке | `summary/booking.md` | `pages/booking/updatepeople.txt` |
| `Booking_UpdateService` | Меняет список туристов у уже добавленной услуги | `summary/booking.md` | `pages/booking/updateservice.txt` |
| `CheckPassport_ALL` | Все четыре справочника одним ответом: города вылета, страны назначения, гражданства, страны рождения | `summary/check_passport.md` | `pages/check_passport/all.txt` |
| `CheckPassport_BORNPLACES` | Список стран рождения | `summary/check_passport.md` | `pages/check_passport/bornplaces.txt` |
| `CheckPassport_CITIZENSHIPS` | Список гражданств | `summary/check_passport.md` | `pages/check_passport/citizenships.txt` |
| `CheckPassport_RESULT` | Сама проверка: возможен ли въезд, до какой даты должен действовать паспорт, нужна ли виза | `summary/check_passport.md` | `pages/check_passport/result.txt` |
| `CheckPassport_STATES` | Список стран (назначения) | `summary/check_passport.md` | `pages/check_passport/states.txt` |
| `CheckPassport_TOWNFROMS` | Список доступных городов вылета | `summary/check_passport.md` | `pages/check_passport/townfroms.txt` |
| `Claim_DocumentDownload` | Отдаёт один документ как бинарный файл (attachment) | `summary/claim.md` | `pages/claim/documentdownload.txt` |
| `Claim_DocumentGet` | Запускает генерацию документов и возвращает статус и ссылки на скачивание | `summary/claim.md` | `pages/claim/documentget.txt` |
| `Claim_DocumentList` | Список документов для печати по заявке, с их временными `id` | `summary/claim.md` | `pages/claim/documentlist.txt` |
| `Claim_UpdateOrder` | Обновляет заказанную услугу в заявке (в 2025.11 — только список туристов услуги) | `summary/claim.md` | `pages/claim/updateorder.txt` |
| `Currency_CURRENCIES` | Возвращает все валюты | `summary/currency.md` | `pages/currency/currencies.txt` |
| `Currency_RATES` | Курс валюты на дату или за период | `summary/currency.md` | `pages/currency/rates.txt` |
| `Currency_TodayRates` | Курс валют на сегодня и завтра | `summary/currency.md` | `pages/currency/todayrates.txt` |
| `Deposit_List` | Список депозитов, доступных для платежа по заявке | `summary/deposit.md` | `pages/deposit/list.txt` |
| `Deposit_Use` | Переносит средства с депозита на заявку | `summary/deposit.md` | `pages/deposit/use.txt` |
| `Favorites_ADD` | Добавляет результат поиска в избранное | `summary/favorites.md` | `pages/favorites/add.txt` |
| `Favorites_REMOVE` | Удаляет результат поиска из избранного | `summary/favorites.md` | `pages/favorites/remove.txt` |
| `Favorites_RESULT` | Возвращает список избранных предложений | `summary/favorites.md` | `pages/favorites/result.txt` |
| `Favorites_TOGGLE_NOTIFY` | Переключает флаг «Оповещение об изменении цены» | `summary/favorites.md` | `pages/favorites/toggle_notify.txt` |
| `Fortebank_NewPayment` | Создаёт ссылку для оплаты заявки | `summary/fortebank.md` | `pages/fortebank/newpayment.txt` |
| `Fortebank_PayData` | Данные по заявке для оплаты | `summary/fortebank.md` | `pages/fortebank/paydata.txt` |
| `FreightChanges_ALL` | Города вылета, страны и туры одним ответом | `summary/freightchanges.md` | `pages/freightchanges/all.txt` |
| `FreightChanges_RESULT` | Сами изменения рейсов: «до» и «после» | `summary/freightchanges.md` | `pages/freightchanges/result.txt` |
| `FreightChanges_STATES` | Список стран для города вылета | `summary/freightchanges.md` | `pages/freightchanges/states.txt` |
| `FreightChanges_TOURS` | Список туров для города вылета и страны | `summary/freightchanges.md` | `pages/freightchanges/tours.txt` |
| `FreightChanges_TOWNFROMS` | Список доступных городов вылета | `summary/freightchanges.md` | `pages/freightchanges/townfroms.txt` |
| `FreightMonitor_AIRLINES` | Доступные авиакомпании | `summary/freightmonitor.md` | `pages/freightmonitor/airlines.txt` |
| `FreightMonitor_ALL` | Города вылета, назначения и авиакомпании одним ответом | `summary/freightmonitor.md` | `pages/freightmonitor/all.txt` |
| `FreightMonitor_FREIGHTS` | Наличие мест на рейсах туда и обратно | `summary/freightmonitor.md` | `pages/freightmonitor/freights.txt` |
| `FreightMonitor_FREIGHTSBYPACKET` | Доступный транспорт для найденного пакетного тура | `summary/freightmonitor.md` | `pages/freightmonitor/freightsbypacket.txt` |
| `FreightMonitor_SOURCES` | Все доступные города вылета | `summary/freightmonitor.md` | `pages/freightmonitor/sources.txt` |
| `FreightMonitor_TARGETS` | Доступные города назначения | `summary/freightmonitor.md` | `pages/freightmonitor/targets.txt` |
| `Hdfcbank_NewPayment` (заголовок: `HDFCBank_NewPayment`) | Создаёт ссылку для оплаты заявки | `summary/hdfcbank.md` | `pages/hdfcbank/newpayment.txt` |
| `Hdfcbank_NewPaymentForBron` (заголовок: `HDFCBank_NewPaymentForBron`) | Ссылка для оплаты во время бронирования | `summary/hdfcbank.md` | `pages/hdfcbank/newpaymentforbron.txt` |
| `Hdfcbank_PayData` (заголовок: `HDFCBank_PayData`) | Данные по заявке для оплаты | `summary/hdfcbank.md` | `pages/hdfcbank/paydata.txt` |
| `Hdfcbank_PayDataForBron` (заголовок: `HDFCBank_PayDataForBron`) | Данные для оплаты во время бронирования | `summary/hdfcbank.md` | `pages/hdfcbank/paydataforbron.txt` |
| `Hdfcbank_PaymentStatus` (заголовок: `HDFCBank_PaymentStatus`) | Актуальный статус | `summary/hdfcbank.md` | `pages/hdfcbank/paymentstatus.txt` |
| `Hotels_ALL` | Все фильтры страны одним ответом: города, группы категорий, флаги | `summary/hotels.md` | `pages/hotels/all.txt` |
| `Hotels_ATTRIBUTES` | Флаги (атрибуты), по наличию которых можно фильтровать | `summary/hotels.md` | `pages/hotels/attributes.txt` |
| `Hotels_DETAILS` | Полное описание одной гостиницы: атрибуты, номера, фото | `summary/hotels.md` | `pages/hotels/details.txt` |
| `Hotels_PHOTOS` | Ссылки на фотографии нескольких гостиниц | `summary/hotels.md` | `pages/hotels/photos.txt` |
| `Hotels_RESULT` | Список гостиниц по стране и фильтрам | `summary/hotels.md` | `pages/hotels/result.txt` |
| `Hotels_STARS` | Группы категорий гостиниц страны | `summary/hotels.md` | `pages/hotels/stars.txt` |
| `Hotels_STATES` | Страны, для которых есть описания гостиниц | `summary/hotels.md` | `pages/hotels/states.txt` |
| `Hotels_TOWNS` | Города страны, для которых есть описания гостиниц | `summary/hotels.md` | `pages/hotels/towns.txt` |
| `HotelStopsale_HOTELS` | Отели, по которым есть остановки продаж | `summary/hotelstopsale.md` | `pages/hotelstopsale/hotels.txt` |
| `HotelStopsale_STATES` | Страны для города вылета, в которых есть остановки продаж | `summary/hotelstopsale.md` | `pages/hotelstopsale/states.txt` |
| `HotelStopsale_STOP_SALES` | Все остановки продаж для гостиницы, города или страны | `summary/hotelstopsale.md` | `pages/hotelstopsale/stop_sales.txt` |
| `HotelStopsale_TOWNFROMS` | Города вылета, из которых есть туры в страну с остановкой продаж | `summary/hotelstopsale.md` | `pages/hotelstopsale/townfroms.txt` |
| `HotelStopsale_TOWNS` | Города, в отелях которых есть остановка продаж | `summary/hotelstopsale.md` | `pages/hotelstopsale/towns.txt` |
| `Insures_All` | Все фильтры поиска одним ответом: страны, страны отправления, типы страховок, валюты | `summary/insures.md` | `pages/insures/all.txt` |
| `Insures_Bron` | Бронирование заявки на страховку | `summary/insures.md` | `pages/insures/bron.txt` |
| `Insures_Calc` | Предварительный расчёт перед бронированием | `summary/insures.md` | `pages/insures/calc.txt` |
| `Insures_Currencies` | Валюты цен страховок | `summary/insures.md` | `pages/insures/currencies.txt` |
| `Insures_InsureTypes` | Типы страховок | `summary/insures.md` | `pages/insures/insuretypes.txt` |
| `Insures_PriceDetail` | Детали одного предложения, включая дополнительные риски и их цены | `summary/insures.md` | `pages/insures/pricedetail.txt` |
| `Insures_Prices` | Поиск цен на страховки по стране, типу, датам и возрастам | `summary/insures.md` | `pages/insures/prices.txt` |
| `Insures_StateFrom` | Страны отправления, возможные при бронировании страховок | `summary/insures.md` | `pages/insures/statefrom.txt` |
| `Insures_States` | Страны страхования | `summary/insures.md` | `pages/insures/states.txt` |
| `Messages_CreateMessage` | Создаёт сообщение (с версии 2026.06 — с файлами) | `summary/messages.md` | `pages/messages/createmessage.txt` |
| `Messages_DownloadAttachment` | Бинарное содержимое вложенного файла | `summary/messages.md` | `pages/messages/downloadattachment.txt` |
| `Messages_GetAttachment` | Ссылка на загрузку вложенного файла | `summary/messages.md` | `pages/messages/getattachment.txt` |
| `Messages_GetMessageTopics` | Список тем сообщений с фильтрами и страницами | `summary/messages.md` | `pages/messages/getmessagetopics.txt` |
| `Messages_GetMessageTypes` | Список возможных типов сообщений (с отделами) | `summary/messages.md` | `pages/messages/getmessagetypes.txt` |
| `Messages_GetTopicMessages` | Список сообщений по теме, с вложениями | `summary/messages.md` | `pages/messages/gettopicmessages.txt` |
| `Messages_SetMessageRating` | Ставит рейтинг сообщению | `summary/messages.md` | `pages/messages/setmessagerating.txt` |
| `Messages_SetMessageRead` | Помечает входящие сообщения прочитанными | `summary/messages.md` | `pages/messages/setmessageread.txt` |
| `Partner_CheckVerificationCode` | Проверяет код и выдаёт токены | `summary/partner.md` | `pages/partner/checkverificationcode.txt` |
| `Partner_GetActivities` | Справочник направлений деятельности | `summary/partner.md` | `pages/partner/getactivities.txt` |
| `Partner_GetCategories` | Справочник категорий партнёров | `summary/partner.md` | `pages/partner/getcategories.txt` |
| `Partner_GetCurators` | Список кураторов агентства | `summary/partner.md` | `pages/partner/getcurators.txt` |
| `Partner_GetDirectorPositions` | Справочник должностей руководящего состава | `summary/partner.md` | `pages/partner/getdirectorpositions.txt` |
| `Partner_GetDiscounts` | Список комиссий агентства | `summary/partner.md` | `pages/partner/getdiscounts.txt` |
| `Partner_GetOwnerShips` | Справочник форм собственности | `summary/partner.md` | `pages/partner/getownerships.txt` |
| `Partner_GetRatings` | Список рейтингов, в которые попало агентство | `summary/partner.md` | `pages/partner/getratings.txt` |
| `Partner_GetTaxations` | Справочник схем налогообложения | `summary/partner.md` | `pages/partner/gettaxations.txt` |
| `Partner_GetTowns` | Города, доступные для регистрации/изменения данных партнёров | `summary/partner.md` | `pages/partner/gettowns.txt` |
| `Partner_SendVerificationCode` | Отправляет агенту на e-mail одноразовый код для Телеграм-бота | `summary/partner.md` | `pages/partner/sendverificationcode.txt` |
| `PayCertificate_Use` | Оплачивает заявку подарочным сертификатом | `summary/paycertificate.md` | `pages/paycertificate/use.txt` |
| `PayVariant_List` | Список доступных вариантов оплаты по заявке | `summary/payvariant.md` | `pages/payvariant/list.txt` |
| `PayVariant_ListForBron` | Список доступных вариантов оплаты во время бронирования | `summary/payvariant.md` | `pages/payvariant/listforbron.txt` |
| `Permissions_GetPermissions` | Возвращает список прав доступа со значениями | `summary/permissions.md` | `pages/permissions/getpermissions.txt` |
| `Person_Create` | Создаёт физическое лицо, возвращает `person_id` | `summary/person.md` | `pages/person/create.txt` |
| `Person_Update` | Изменяет данные физического лица по `person_id` | `summary/person.md` | `pages/person/update.txt` |
| `Raifpay_NewQr` | Создаёт QR СБП / ссылку для оплаты (тип `sbpQr`) | `summary/raifpay.md` | `pages/raifpay/newqr.txt` |
| `Raifpay_PayData` | Данные по заявке для оплаты, включая тип модуля | `summary/raifpay.md` | `pages/raifpay/paydata.txt` |
| `Raifpay_PaymentPage` | Данные заказа со ссылкой на платёжную форму (тип `paymentPage`, с 2026.02) | `summary/raifpay.md` | `pages/raifpay/paymentpage.txt` |
| `Raifpay_PaymentPageParams` | Данные для отправки формы на `formAction` (тип `paymentPage`, удалён в 2026.02) | `summary/raifpay.md` | `pages/raifpay/paymentpageparams.txt` |
| `Raifpay_WidgetParams` | Параметры для js-виджета RaifPay (тип `widget`) | `summary/raifpay.md` | `pages/raifpay/widgetparams.txt` |
| `Sale_METROSTATIONS` | Станции метро города, у которых есть агентства | `summary/sale.md` | `pages/sale/metrostations.txt` |
| `Sale_RESULT` | Список агентств с адресами и контактами | `summary/sale.md` | `pages/sale/result.txt` |
| `Sale_TOWNS` | Города, в которых есть агентства | `summary/sale.md` | `pages/sale/towns.txt` |
| `Sberbusiness_Authorization` | Даёт ссылку для первичной авторизации партнёра | `summary/sberbusiness.md` | `pages/sberbusiness/authorization.txt` |
| `Sberbusiness_CheckAccess` | Проверяет, существует ли токен | `summary/sberbusiness.md` | `pages/sberbusiness/checkaccess.txt` |
| `Sberbusiness_CreateToken` | Создаёт токен по `state` и `code` после авторизации | `summary/sberbusiness.md` | `pages/sberbusiness/createtoken.txt` |
| `Sberbusiness_GetPaymentStatus` | Статус платёжного поручения | `summary/sberbusiness.md` | `pages/sberbusiness/getpaymentstatus.txt` |
| `Sberbusiness_NewPayment` | Создаёт ссылку для оплаты заявки | `summary/sberbusiness.md` | `pages/sberbusiness/newpayment.txt` |
| `Sberbusiness_PayData` | Данные по заявке для оплаты | `summary/sberbusiness.md` | `pages/sberbusiness/paydata.txt` |
| `SearchHotel_SEARCH_PRICE_CHECK` | Проверка готовности внешних туров (описан только внутри страниц цен) | `summary/searchtour.md` | `pages/searchtour/prices.txt`, `pages/searchtour/prices_compact.txt` |
| `SearchHotel_STATEFROM` | Возвращает доступные страны отправления | `summary/searchhotel.md` | `pages/searchhotel/statefrom.txt` |
| `SearchTour_ADULT` | Число взрослых по умолчанию | `summary/searchtour.md` | `pages/searchtour/adult.txt` |
| `SearchTour_ALL` | Все данные формы поиска одним ответом | `summary/searchtour.md` | `pages/searchtour/all.txt` |
| `SearchTour_CHECKIN` | Доступные даты начала тура со статусом мест на каждую дату | `summary/searchtour.md` | `pages/searchtour/checkin.txt` |
| `SearchTour_CHILD` | Число детей по умолчанию | `summary/searchtour.md` | `pages/searchtour/child.txt` |
| `SearchTour_CURRENCIES` | Валюты и курсы | `summary/searchtour.md` | `pages/searchtour/currencies.txt` |
| `SearchTour_FREIGHTTYPE` | Типы транспорта (любой / чартер / регулярный) | `summary/searchtour.md` | `pages/searchtour/freighttype.txt` |
| `SearchTour_HOTEL_TYPES` | Типы (атрибуты) отелей (описание на странице пустое) | `summary/searchtour.md` | `pages/searchtour/hotel_types.txt` |
| `SearchTour_HOTELS` | Гостиницы, доступные для тура, с основной информацией | `summary/searchtour.md` | `pages/searchtour/hotels.txt` |
| `SearchTour_MEALS` | Группы питаний | `summary/searchtour.md` | `pages/searchtour/meals.txt` |
| `SearchTour_NIGHTS` | Возможное число ночей | `summary/searchtour.md` | `pages/searchtour/nights.txt` |
| `SearchTour_PRICES_COMPACT` | Тот же поиск, компактный ответ со словарями `extendedInfo` (с 2026.02) | `summary/searchtour.md` | `pages/searchtour/prices_compact.txt` |
| `SearchTour_PRICES` | Поиск цен (туров) | `summary/searchtour.md` | `pages/searchtour/prices.txt` |
| `SearchTour_PRODUCT_TYPES` | Типы продукта (все / статика / динамика) | `summary/searchtour.md` | `pages/searchtour/product_types.txt` |
| `SearchTour_PROGRAM_GROUPS` | Группы типов программ (описание на странице пустое) | `summary/searchtour.md` | `pages/searchtour/program_groups.txt` |
| `SearchTour_PROGRAMS` | Типы программ | `summary/searchtour.md` | `pages/searchtour/programs.txt` |
| `SearchTour_ROOMS` | Группы номеров | `summary/searchtour.md` | `pages/searchtour/rooms.txt` |
| `SearchTour_STARS` | Группы категорий гостиниц | `summary/searchtour.md` | `pages/searchtour/stars.txt` |
| `SearchTour_STATES` | Страны пребывания для туров из выбранного города | `summary/searchtour.md` | `pages/searchtour/states.txt` |
| `SearchTour_TOUR_GROUPS` | Группы туров со списком туров каждой группы | `summary/searchtour.md` | `pages/searchtour/tour_groups.txt` |
| `SearchTour_TOUR_TYPES` | Типы тура со списком туров каждого типа | `summary/searchtour.md` | `pages/searchtour/tour_types.txt` |
| `SearchTour_TOURS` | Доступные туры | `summary/searchtour.md` | `pages/searchtour/tours.txt` |
| `SearchTour_TOWNFROMS` | Города вылета, на которые рассчитаны цены | `summary/searchtour.md` | `pages/searchtour/townfroms.txt` |
| `SearchTour_TOWNFROMSBYHOTEL` | Города отправления, из которых есть готовые туры с указанной гостиницей | `summary/searchtour.md` | `pages/searchtour/townfromsbyhotel.txt` |
| `SearchTour_TOWNS` | Города (курорты) с регионом и районами | `summary/searchtour.md` | `pages/searchtour/towns.txt` |
| `Services_All` | Все фильтры поиска услуг одним ответом | `summary/services.md` | `pages/services/all.txt` |
| `Services_Attributes` | Дополнительные фильтры поиска услуг | `summary/services.md` | `pages/services/attributes.txt` |
| `Services_Bron` | Бронирование заявки на услугу | `summary/services.md` | `pages/services/bron.txt` |
| `Services_Calc` | Предварительный расчёт перед бронированием | `summary/services.md` | `pages/services/calc.txt` |
| `Services_Currencies` | Валюты для поиска цен на услуги | `summary/services.md` | `pages/services/currencies.txt` |
| `Services_Datebeg` | По дням: есть цены на услуги или нет | `summary/services.md` | `pages/services/datebeg.txt` |
| `Services_Prices` | Поиск ценовых предложений на услуги | `summary/services.md` | `pages/services/prices.txt` |
| `Services_Statefrom` | Страны отправления | `summary/services.md` | `pages/services/statefrom.txt` |
| `Services_States` | Страны оказания услуг | `summary/services.md` | `pages/services/states.txt` |
| `Services_Towns` | Города оказания услуг в указанной стране | `summary/services.md` | `pages/services/towns.txt` |
| `Services_Transfersources` | Города отправления трансферов в указанной стране | `summary/services.md` | `pages/services/transfersources.txt` |
| `Services_Transfertargets` | Города прибытия трансферов | `summary/services.md` | `pages/services/transfertargets.txt` |
| `Services_Types` | Список типов услуг | `summary/services.md` | `pages/services/types.txt` |
| `Tbank_InitiatePayment` | Инициирует платёж (шаг перед QR) | `summary/tbank.md` | `pages/tbank/initpayment.txt` |
| `Tbank_NewPayment` | Создаёт ссылку для оплаты заявки | `summary/tbank.md` | `pages/tbank/newpayment.txt` |
| `Tbank_NewPaymentForBron` | Ссылка для оплаты во время бронирования | `summary/tbank.md` | `pages/tbank/newpaymentforbron.txt` |
| `Tbank_PayData` | Данные по заявке для оплаты | `summary/tbank.md` | `pages/tbank/paydata.txt` |
| `Tbank_PayDataForBron` | Данные для оплаты во время бронирования | `summary/tbank.md` | `pages/tbank/paydataforbron.txt` |
| `Tbank_PaymentStatus` | Актуальный статус платежа | `summary/tbank.md` | `pages/tbank/paymentstatus.txt` |
| `Tbank_SbpQr` | Регистрирует QR СБП и возвращает данные о нём | `summary/tbank.md` | `pages/tbank/sbpqr.txt` |
| `Tbank_SbpQrStatus` | Актуальный статус платежа по QR | `summary/tbank.md` | `pages/tbank/sbpqrstatus.txt` |
| `Tbankcredit_NewPayment` | Создаёт ссылку для оплаты заявки | `summary/tbankcredit.md` | `pages/tbankcredit/newpayment.txt` |
| `Tbankcredit_PayData` | Данные по заявке для оплаты | `summary/tbankcredit.md` | `pages/tbankcredit/paydata.txt` |
| `Tbankcredit_PaymentStatus` | Актуальный статус | `summary/tbankcredit.md` | `pages/tbankcredit/paymentstatus.txt` |
| `TheBest_ALL` | Все доступные справочники одним ответом | `summary/thebest.md` | `pages/thebest/all.txt` |
| `TheBest_CURRENCIES` | Доступные валюты и их курсы | `summary/thebest.md` | `pages/thebest/currencies.txt` |
| `TheBest_PACKETS` | Типы пакетов | `summary/thebest.md` | `pages/thebest/packet.txt` |
| `TheBest_PRICES` | Сами предложения с ценами (описание на странице пустое) | `summary/thebest.md` | `pages/thebest/prices.txt` |
| `TheBest_STARS` | Группы категорий гостиниц | `summary/thebest.md` | `pages/thebest/stars.txt` |
| `TheBest_STATES` | Страны, вылет в которые возможен из города | `summary/thebest.md` | `pages/thebest/states.txt` |
| `TheBest_TOWNFROMS` | Города вылета для типа пакета, на которые рассчитаны цены | `summary/thebest.md` | `pages/thebest/townfroms.txt` |
| `TheBest_TOWNS` | Доступные города | `summary/thebest.md` | `pages/thebest/towns.txt` |
| `Tickets_AIRLINES` | Авиакомпании на маршруте | `summary/tickets.md` | `pages/tickets/airlines.txt` |
| `Tickets_ALL` | Данные для всех фильтров по направлению одним запросом | `summary/tickets.md` | `pages/tickets/all.txt` |
| `Tickets_BRON` | Бронирует заявку | `summary/tickets.md` | `pages/tickets/bron.txt` |
| `Tickets_CALC` | Итоговая стоимость заявки без бронирования | `summary/tickets.md` | `pages/tickets/calc.txt` |
| `Tickets_CHECKINS` | Календарь доступности билетов «туда» | `summary/tickets.md` | `pages/tickets/checkins.txt` |
| `Tickets_CHECKOUTS` | Календарь доступности «обратных» билетов | `summary/tickets.md` | `pages/tickets/checkouts.txt` |
| `Tickets_CLASSES` | Классы мест | `summary/tickets.md` | `pages/tickets/classes.txt` |
| `Tickets_CURRENCIES` | Валюты цен | `summary/tickets.md` | `pages/tickets/currencyes.txt` |
| `Tickets_PRICEDETAIL` | Варианты цены (тарифы) выбранного предложения | `summary/tickets.md` | `pages/tickets/pricedetail.txt` |
| `Tickets_PRICEINFO` | Описание выбранного предложения (рейсы, места, багаж) | `summary/tickets.md` | `pages/tickets/priceinfo.txt` |
| `Tickets_PRICES` | Поиск цен на билеты | `summary/tickets.md` | `pages/tickets/prices.txt` |
| `Tickets_PricesWithSearchKey` | То же, плюс ключ поиска `searchKey` | `summary/tickets.md` | `pages/tickets/priceswithsearchkey.txt` |
| `Tickets_PRICEUPDATE` | Сохраняет выбранный тариф для последующего бронирования | `summary/tickets.md` | `pages/tickets/priceupdate.txt` |
| `Tickets_SOURCES` | Аэропорты отправления | `summary/tickets.md` | `pages/tickets/sources.txt` |
| `Tickets_TARGETS` | Аэропорты прибытия для выбранного отправления | `summary/tickets.md` | `pages/tickets/targets.txt` |
| `Tickets_TRANSPORTTYPES` | Типы транспорта (самолёт, поезд) | `summary/tickets.md` | `pages/tickets/transporttypes.txt` |
| `VisaSchedule_RESULT` | Крайняя дата подачи документов на визу | `summary/visaschedule.md` | `pages/visaschedule/result.txt` |
| `VisaSchedule_STATES` | Страны, вылет в которые возможен из города | `summary/visaschedule.md` | `pages/visaschedule/states.txt` |
| `VisaSchedule_TOWNFROMS` | Все возможные города отправления | `summary/visaschedule.md` | `pages/visaschedule/townfroms.txt` |
| `Yookassa_NewPayment` | Создаёт ссылку для оплаты заявки | `summary/yookassa.md` | `pages/yookassa/newpayment.txt` |
| `Yookassa_PayData` | Данные по заявке для оплаты | `summary/yookassa.md` | `pages/yookassa/paydata.txt` |
| `Yookassa_StatusPayment` | Статус оплаты | `summary/yookassa.md` | `pages/yookassa/statuspayment.txt` |
