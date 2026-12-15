/**
 * The texts of the frame and of the blocks every page shares (stage 9, part 2): the menu, the
 * account menu, the states of a list, «Показать ещё», the alerts folded into one line.
 */
export const ui = {
  nav: {
    groups: {
      work: 'Работа',
      ai: 'AI-ассистент',
      system: 'Система',
    },
    today: 'Сегодня',
    conversations: 'Диалоги',
    customers: 'Клиенты',
    calendar: 'Календарь',
    deals: 'Сделки',
    leads: 'Заявки',
    search: 'Поиск туров',
    favourites: 'Избранное',
    analytics: 'Аналитика',
    aiPrompts: 'Промпты',
    aiKnowledge: 'База знаний',
    aiHotels: 'Отели турфирмы',
    aiExcursions: 'Экскурсионные туры',
    aiTestChat: 'Тестовый чат',
    aiEval: 'Проверка',
    aiSettings: 'Настройки AI',
    aiUsage: 'Расход',
    channels: 'Каналы',
    suppliers: 'Поставщики',
    managers: 'Менеджеры',
    settings: 'Настройки',
    errors: 'Ошибки',
  },
  account: {
    open: 'Учётная запись',
    sound: 'Звук уведомлений',
    soundHint: 'О новой заявке и о передаче диалога менеджеру; хранится в этом браузере',
    changePassword: 'Сменить пароль',
    logout: 'Выйти',
  },
  list: {
    retry: 'Повторить',
    loadMore: 'Показать ещё',
    shown: 'Показано {{shown}}',
    shownOf: 'Показано {{shown}} из {{total}}',
    loading: 'Загрузка…',
  },
  // A field changed in place (stage 10, part 46).
  inline: {
    edit: 'Изменить: {{label}}',
  },
  alerts: {
    count: 'Оповещений: {{count}}',
    less: 'Свернуть оповещения',
    details: 'Подробнее',
    collapse: 'Свернуть',
  },
  back: 'Назад',
  more: 'Ещё действия',
  showAll: 'Показать полностью',
  collapse: 'Свернуть',
  close: 'Закрыть',
} as const;
