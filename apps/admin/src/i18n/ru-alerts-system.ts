/**
 * The texts of the alerts of the platform (stage 6, part 2): an i18n namespace of its own,
 * `alertsSystem`, added by the list of the alerts when it first shows (alerts/system-alert-list.tsx),
 * so these texts come with its file, not with the main one. By the kind of the alert
 * (SYSTEM_ALERT_KINDS, @amin/contracts): what happened, and what to do.
 */
export const alertsSystem = {
  since: 'Открыта {{date}}',
  sinceWithCode: 'Открыта {{date}} · код {{code}}',
  /** An alert of the second number of WhatsApp (its code `n2:…`, stage 10, part 54). */
  secondNumber: 'Второй номер: {{title}}',
  titles: {
    whatsapp_down: 'WhatsApp не работает',
    whatsapp_unpaired: 'Номер WhatsApp отвязан',
    whatsapp_restricted: 'WhatsApp ограничил номер',
    openai_quota: 'OpenAI: закончились деньги или предел проекта',
    openai_key: 'OpenAI не принимает ключ',
    ai_budget: 'AI: дневной предел расхода исчерпан',
    ai_failing: 'Ходы AI не удаются',
    model_rate_limited: 'OpenAI ограничивает частоту запросов',
    supplier_auth: 'Поставщик отказал в доступе',
    catalog_stale: 'Каталог поставщика устарел',
    kgs_rate: 'Курс сома не обновляется',
    queue_stuck: 'Очередь задач стоит',
    dead_letter: 'Задачи не выполнились',
    delivery_failed: 'Сообщения клиентам не уходят',
    lost_messages: 'Есть потерянные сообщения',
    disk_low: 'Диск почти заполнен',
    backup_stale: 'Нет свежей резервной копии',
    backup_check_stale: 'Восстановление из копии не проверено',
    public_down: 'Админка не открывается из интернета',
    probe: 'Проверка тревог',
    booking_reading_off: 'Чтение фото с Booking выключилось само',
    booking_browser_down: 'Браузер для фото с Booking не отвечает',
    hotel_photos_folder: 'Папка фото отелей заполняется',
  },
  actions: {
    whatsapp_down:
      'Шлюз или сессия WhatsApp не работают дольше 5 минут. Сторож перезапускает сессию сам; если не помогло — раздел «Каналы». Менеджеры отвечают с телефона.',
    whatsapp_unpaired:
      'Нужен новый QR-код: «Каналы» → «Подключить», отсканировать телефоном номера.',
    whatsapp_restricted:
      'Ответы новым контактам ждут снятия ограничения. Если повторяется — вдвое уменьшите число отправок в минуту в «Настройки» → «WhatsApp».',
    openai_quota:
      'AI не отвечает, диалоги ждут менеджеров. Пополните счёт или поднимите предел проекта в OpenAI.',
    openai_key:
      'AI не отвечает, диалоги ждут менеджеров. Проверьте ключ OPENAI_API_KEY на сервере: не отозван ли он в OpenAI.',
    ai_budget:
      'AI молчит до полуночи по Бишкеку, диалоги ждут менеджеров. Предел — «AI-ассистент» → «Настройки AI».',
    ai_failing: 'Ходы AI подряд заканчиваются сбоем: раздел «Ошибки», вкладка «AI».',
    model_rate_limited:
      'OpenAI отказывает по лимиту частоты: ответы AI задерживаются. Проверьте лимиты и баланс проекта в OpenAI; тревога закроется после первого удачного хода.',
    supplier_auth:
      'Поставщик не принимает токен или адрес сервера: раздел «Ошибки», затем напишите поставщику.',
    catalog_stale:
      'Ночная синхронизация каталога не проходит двое суток: раздел «Поставщики» и «Ошибки».',
    kgs_rate:
      'Курс доллара или евро от Компаса не получен двое суток (код stale) или новое значение отличается от прежнего больше чем на 10 % (код refused) — действует прежний курс. «Настройки» → «Бизнес» → «Курс сома»: оба значения, «Обновить сейчас» или ручной ввод.',
    queue_stuck: 'Задачи ждут дольше 5 минут: worker остановлен или перегружен. Проверьте сервер.',
    dead_letter: 'Задачи исчерпали повторы: раздел «Ошибки».',
    delivery_failed: 'Исходящие не доставлены: раздел «Ошибки» и «Каналы».',
    lost_messages:
      'Сообщения клиентов не попали в диалоги: «Каналы» — сколько потеряно; «Обновить» в диалоге.',
    disk_low: 'Свободно {{value}} %. Освободите место на сервере или увеличьте диск.',
    backup_stale: 'Ночная копия не сделана или не удалась. Журнал — backups/backup.log на сервере.',
    backup_check_stale:
      'Еженедельная проверка восстановления не прошла. Журнал — backups/check.log на сервере.',
    public_down: 'Сайт админки не отвечает из интернета. Проверьте сервер и Caddy.',
    probe: 'Проверка пути тревог до владельца (alert-probe): закроется сама.',
    booking_reading_off:
      'Три ночи подряд Booking показывал проверку «не робот» или больше половины страниц не открылись. Новые фото не собираются, сохранённые остаются. Включите снова: «Настройки» → «Отели» → фото с Booking — если повторится, выключится опять.',
    booking_browser_down:
      'Две ночи подряд не удалось подключиться к браузеру на сервере — фото с Booking не читаются. Проверьте службу browser: docker compose logs browser; запустите её снова: docker compose up -d browser.',
    hotel_photos_folder:
      'Папка фото отелей занята на {{value}} %. На 100 % новые фото не сохраняются. Увеличьте предел в «Настройки» → «Отели» или уберите страны из списка.',
  },
};
