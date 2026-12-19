import { pathToFileURL } from 'node:url';
import { DEFAULT_AI_MODEL, type SearchQuery, type SearchSupplierStatus } from '@amin/contracts';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { hashPassword } from './auth/password.js';
import * as schema from './db/schema.js';
import { EXCURSION_SAMPLES } from './excursions/excursion-samples.js';
import { searchColumns } from './knowledge/knowledge-store.js';
import { PGBOSS_SCHEMA } from './queue/pgboss-sql.js';
import { DEAD_LETTER_QUEUE } from './queue/queues.js';

/*
 * Invented data for looking at the admin panel locally (stage 9, part 2): customers, conversations
 * with long threads, deals, leads, searches, errors, the knowledge base, the use of the AI. Every
 * name, number and text is made up. It writes only to a local database whose name starts with
 * `amin_ui_` (seedAllowed), never to the shared `amin` or to a server:
 *
 *   DATABASE_URL=postgres://amin:amin@127.0.0.1:55432/amin_ui_<date> node dist/dev-seed.js
 *
 * Two accounts are made with the password DEV_PASSWORD: admin@example.com (administrator) and
 * manager@example.com (manager). The output is counts only.
 */

/** The password of the seeded accounts: a local database only. */
export const DEV_PASSWORD = 'amin-ui-local-1';

/**
 * Only a database on this machine whose name starts with `amin_ui_`. An address with parameters is
 * refused: `?host=`, `?hostaddr=` or `?dbname=` would send the driver elsewhere.
 */
export function seedAllowed(databaseUrl: string): boolean {
  if (!URL.canParse(databaseUrl)) return false;
  const url = new URL(databaseUrl);
  if (!/^postgres(ql)?:$/.test(url.protocol)) return false;
  if (url.search !== '') return false;
  const host = url.hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') return false;
  return /^amin_ui_[a-z0-9_]+$/.test(decodeURIComponent(url.pathname.replace(/^\//, '')));
}

type Db = ReturnType<typeof drizzle<typeof schema>>;

/** A fixed sequence: the same data on every run. */
function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T,
  };
}

const FIRST_NAMES_F = ['Айгуль', 'Жылдыз', 'Асель', 'Алия', 'Гульнара', 'Назгуль', 'Элнура'];
const FIRST_NAMES_M = ['Бакыт', 'Нурлан', 'Эркин', 'Тимур', 'Данияр', 'Азамат', 'Улан'];
const LAST_NAMES = ['Тестов', 'Примеров', 'Образцов', 'Пробный', 'Демонов', 'Макетов'];
const LAST_NAMES_F = ['Тестова', 'Примерова', 'Образцова', 'Пробная', 'Демонова', 'Макетова'];
const DESTINATIONS = ['Турция', 'Египет', 'ОАЭ', 'Таиланд', 'Вьетнам', 'Мальдивы', 'Шри-Ланка'];
const HOTELS = [
  'Sunny Test Resort & Spa',
  'Example Beach Hotel',
  'Demo Palace Deluxe',
  'Sample Garden Inn',
  'Mock Bay Club',
  'Placeholder Lagoon Resort',
  'Fixture Sands Hotel',
  'Seed Coast Family Club',
];
const RESORTS = ['Анталья', 'Кемер', 'Белек', 'Хургада', 'Шарм-эль-Шейх', 'Дубай', 'Пхукет'];
const MEALS = ['AI', 'UAI', 'BB', 'HB', 'FB'];
const CUSTOMER_LINES = [
  'Здравствуйте! Интересует тур на море в конце месяца',
  'Нас двое взрослых и ребёнок 6 лет',
  'Бюджет примерно до 2000 долларов',
  'А есть что-нибудь с аквапарком?',
  'Какие даты вылета есть из Бишкека?',
  'Покажите, пожалуйста, ещё варианты',
  'Мне понравился второй вариант',
  'Сколько ночей входит?',
  'Питание всё включено?',
  'Хорошо, давайте бронировать',
  'Спасибо, подумаю и напишу',
  'А виза нужна?',
  'Ок',
];
const AI_LINES = [
  'Здравствуйте! Подскажите, пожалуйста, из какого города вылет и на сколько ночей смотрите?',
  'Нашёл несколько вариантов на ваши даты, ниже подборка.',
  'Для граждан КР виза в эту страну не нужна, достаточно загранпаспорта.',
  'Да, в этом отеле питание «всё включено», есть детский клуб и аквапарк.',
  'Записал вашу заявку, менеджер свяжется в течение 15 минут.',
  'Уточню наличие мест и вернусь с ответом.',
];
const MANAGER_LINES = [
  'Добрый день! Я менеджер, подключилась к диалогу.',
  'Проверила наличие — места есть, цена подтверждена.',
  'Отправлю договор и реквизиты для оплаты.',
  'Оплату получили, спасибо! Документы пришлю за 3 дня до вылета.',
];
const OFFER_LIST_TEXT = [
  'Подборка на 7 ночей, вылет 20 декабря, 2 взрослых:',
  '№1 Sunny Test Resort & Spa 5*, AI — 1 480 USD',
  '№2 Example Beach Hotel 4*, UAI — 1 390 USD',
  '№3 Demo Palace Deluxe 5*, AI — 1 720 USD',
  '№4 Sample Garden Inn 4*, HB — 1 050 USD',
  'Напишите номер варианта, и я уточню детали.',
].join('\n');

/** The `i`-th item of a list, round and round. */
const cycle = <T>(list: readonly T[], i: number): T => list[i % list.length] as T;

const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const isoDate = (date: Date) => date.toISOString().slice(0, 10);

function customerName(index: number): { name: string; female: boolean } {
  const female = index % 2 === 0;
  const first = female
    ? FIRST_NAMES_F[index % FIRST_NAMES_F.length]
    : FIRST_NAMES_M[index % FIRST_NAMES_M.length];
  const last = female
    ? LAST_NAMES_F[Math.floor(index / 7) % LAST_NAMES_F.length]
    : LAST_NAMES[Math.floor(index / 7) % LAST_NAMES.length];
  return { name: `${first} ${last}`, female };
}

/** `+996 700 000 0NN`: digits as stored. */
const phoneOf = (index: number) => `996700000${String(index).padStart(3, '0')}`;

async function chunked<T>(rows: T[], size: number, write: (part: T[]) => Promise<unknown>) {
  for (let start = 0; start < rows.length; start += size) {
    await write(rows.slice(start, start + size));
  }
}

async function seedAccounts(db: Db) {
  const hash = await hashPassword(DEV_PASSWORD);
  const accounts = [
    { username: 'admin', name: 'Админ Тестовый', role: 'admin' as const, active: true },
    {
      username: 'manager',
      name: 'Менеджер Тестовая',
      role: 'manager' as const,
      active: true,
    },
    {
      username: 'manager2',
      name: 'Бакыт Менеджеров',
      role: 'manager' as const,
      active: true,
    },
    {
      username: 'old',
      name: 'Уволенный Сотрудник',
      role: 'manager' as const,
      active: false,
    },
  ];
  const rows = await db
    .insert(schema.managers)
    .values(accounts.map((a) => ({ ...a, passwordHash: hash, mustChangePassword: false })))
    .returning({ id: schema.managers.id, role: schema.managers.role });
  return {
    admin: rows[0]!.id,
    manager: rows[1]!.id,
    manager2: rows[2]!.id,
    managers: [rows[1]!.id, rows[2]!.id, rows[0]!.id],
  };
}

async function main() {
  const url = process.env.DATABASE_URL ?? '';
  if (!seedAllowed(url)) {
    process.stderr.write('dev-seed: только для локальной базы amin_ui_*\n');
    process.exit(2);
  }
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  const db = drizzle(pool, { schema });
  try {
    const [existing] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.customers);
    if ((existing?.n ?? 0) > 0) {
      process.stdout.write('dev-seed: already seeded, nothing written\n');
      return;
    }
    const counts = await seed(db);
    process.stdout.write(`dev-seed: ${JSON.stringify(counts)}\n`);
  } finally {
    await pool.end();
  }
}

async function seed(db: Db) {
  const rnd = random(20_261_113);
  const now = Date.now();
  const { admin, manager, manager2, managers } = await seedAccounts(db);
  const supplierRows = await db
    .select({ id: schema.suppliers.id, code: schema.suppliers.code, name: schema.suppliers.name })
    .from(schema.suppliers)
    .orderBy(schema.suppliers.envIndex);
  await db
    .update(schema.suppliers)
    .set({
      lastSyncAt: new Date(now - 3 * 60 * MINUTE),
      lastSyncAttemptAt: new Date(now - 3 * 60 * MINUTE),
      lastSyncOutcome: 'ok',
      commissionPercent: '8.00',
    })
    .where(eq(schema.suppliers.code, supplierRows[0]!.code));
  if (supplierRows[2] !== undefined) {
    await db
      .update(schema.suppliers)
      .set({
        enabled: false,
        lastSyncAttemptAt: new Date(now - 26 * 60 * MINUTE),
        lastSyncOutcome: 'auth',
        lastSyncError: 'the supplier refused the token',
      })
      .where(eq(schema.suppliers.id, supplierRows[2].id));
  }

  // Customers: 1–55 write through WhatsApp, 46–60 through Instagram (46–55 through both).
  const customerIds: string[] = [];
  const customerValues = Array.from({ length: 60 }, (_, i) => {
    const index = i + 1;
    const { name } = customerName(index);
    return {
      name: index % 9 === 0 ? null : name,
      manualName: index % 11 === 0 ? `${name} (VIP)` : null,
      phone: index <= 55 ? phoneOf(index) : null,
      language: index % 5 === 0 ? ('ky' as const) : ('ru' as const),
      whatsappName: index <= 55 && index % 3 === 0 ? name.split(' ')[0]! : null,
      source: (['ad', 'referral', 'instagram', 'whatsapp', 'repeat', 'other'] as const)[index % 6],
      createdAt: new Date(now - (90 - index) * DAY),
    };
  });
  const insertedCustomers = await db
    .insert(schema.customers)
    .values(customerValues)
    .returning({ id: schema.customers.id });
  for (const row of insertedCustomers) customerIds.push(row.id);

  const identities: (typeof schema.customerIdentities.$inferInsert)[] = [];
  customerIds.forEach((id, i) => {
    const index = i + 1;
    if (index <= 55) {
      identities.push({
        customerId: id,
        channel: 'whatsapp',
        kind: 'phone',
        externalId: phoneOf(index),
      });
    }
    if (index >= 46) {
      identities.push({
        customerId: id,
        channel: 'instagram',
        kind: 'instagram',
        externalId: `9000000000${index}`,
      });
      identities.push({
        customerId: id,
        channel: 'instagram',
        kind: 'instagram_username',
        externalId: `test.user_${index}`,
      });
    }
  });
  await db.insert(schema.customerIdentities).values(identities);

  // Conversations: 55 WhatsApp, 15 Instagram.
  interface Conv {
    id: string;
    customerIndex: number;
    channel: 'whatsapp' | 'instagram';
    size: number;
  }
  const convValues: (typeof schema.conversations.$inferInsert)[] = [];
  const convMeta: Omit<Conv, 'id'>[] = [];
  for (let index = 1; index <= 60; index += 1) {
    const channels: ('whatsapp' | 'instagram')[] = [];
    if (index <= 55) channels.push('whatsapp');
    if (index >= 46) channels.push('instagram');
    for (const channel of channels) {
      const n = convValues.length;
      const size = n < 3 ? 400 : rnd.int(5, 40);
      const lastAt = new Date(now - n * 37 * MINUTE - rnd.int(0, 30) * MINUTE);
      const kind = n % 7;
      const human = kind === 1 || kind === 2 || kind === 3 || n < 2;
      const closed = kind === 5;
      const attention =
        n === 0 ? ('late_message' as const) : kind === 3 ? ('ai_failed' as const) : null;
      convValues.push({
        customerId: customerIds[index - 1]!,
        channel,
        mode: human ? 'human' : 'ai',
        status: closed ? 'closed' : 'open',
        lastMessageAt: lastAt,
        lastCustomerMessageAt: lastAt,
        unreadCount: n % 6 === 0 && n < 72 ? rnd.int(1, 9) : 0,
        attention,
        attentionAt: attention === null ? null : new Date(lastAt.getTime() - 5 * MINUTE),
        modeChangedAt: human ? new Date(lastAt.getTime() - 60 * MINUTE) : null,
        createdAt: new Date(now - (60 - n / 2) * DAY),
      });
      convMeta.push({ customerIndex: index, channel, size });
    }
  }
  const insertedConvs = await db
    .insert(schema.conversations)
    .values(convValues)
    .returning({ id: schema.conversations.id });
  const convs: Conv[] = insertedConvs.map((row, i) => ({ id: row.id, ...convMeta[i]! }));

  // Messages.
  let messageCount = 0;
  const aiMessagesByConv = new Map<string, { id: string; trigger: string }[]>();
  const failedDeliveries: string[] = [];
  for (const [n, conv] of convs.entries()) {
    const lastAt = convValues[n]!.lastMessageAt!.getTime();
    const values: (typeof schema.messages.$inferInsert)[] = [];
    for (let k = 0; k < conv.size; k += 1) {
      const at = new Date(lastAt - (conv.size - 1 - k) * 4 * MINUTE);
      const last = k === conv.size - 1;
      const turn = last ? 0 : k % 5;
      const base = { conversationId: conv.id, channel: conv.channel, occurredAt: at };
      if (turn === 0 || turn === 1) {
        values.push({
          ...base,
          direction: 'in',
          author: 'customer',
          type: 'text',
          text: rnd.pick(CUSTOMER_LINES),
          status: 'received',
          externalId: `seed-${conv.id}-${k}`,
        });
      } else if (turn === 2) {
        const offers = k % 45 === 7;
        values.push({
          ...base,
          direction: 'out',
          author: 'ai',
          type: 'text',
          text: offers ? OFFER_LIST_TEXT : rnd.pick(AI_LINES),
          status: 'read',
          externalId: `seed-${conv.id}-${k}`,
        });
      } else if (turn === 3 && k % 3 === 0) {
        values.push({
          ...base,
          direction: 'out',
          author: 'manager',
          managerId: manager,
          type: 'text',
          text: rnd.pick(MANAGER_LINES),
          status: rnd.pick(['sent', 'delivered', 'read'] as const),
          externalId: `seed-${conv.id}-${k}`,
        });
      } else if (turn === 4 && k % 40 === 4) {
        values.push({
          ...base,
          direction: 'out',
          author: 'system',
          type: 'text',
          text: null,
          status: 'received',
        });
      } else {
        values.push({
          ...base,
          direction: 'in',
          author: 'customer',
          type: 'text',
          text: rnd.pick(CUSTOMER_LINES),
          status: 'received',
          externalId: `seed-${conv.id}-${k}`,
        });
      }
    }
    // Long threads: an edit, a deleted message, photos and voice messages in their states.
    if (conv.size === 400) {
      const at = (k: number) => new Date(lastAt - (conv.size - 1 - k) * 4 * MINUTE + 30_000);
      values[10] = {
        ...values[10]!,
        editHistory: [{ text: 'Здравствуйте, интересует тур', replacedAt: at(10).toISOString() }],
        editedAt: at(10),
      };
      values[15] = { ...values[15]!, deletedAt: at(15) };
    }
    const inserted: { id: string; author: string; direction: string }[] = [];
    await chunked(values, 200, async (part) => {
      const rows = await db.insert(schema.messages).values(part).returning({
        id: schema.messages.id,
        author: schema.messages.author,
        direction: schema.messages.direction,
      });
      inserted.push(...rows);
    });
    messageCount += inserted.length;

    if (conv.size === 400) {
      // Quotes: a reply to the message before it.
      for (const k of [20, 120, 380]) {
        await db
          .update(schema.messages)
          .set({ replyToId: inserted[k - 1]!.id })
          .where(eq(schema.messages.id, inserted[k]!.id));
      }
      // Files of the customer, in their states.
      const fileAt = (k: number) => new Date(lastAt - (conv.size - 1 - k) * 4 * MINUTE + 60_000);
      const files: {
        type: 'image' | 'audio';
        k: number;
        attachment: Partial<typeof schema.attachments.$inferInsert>;
      }[] = [
        { type: 'image', k: 390, attachment: { status: 'pending', mimeType: 'image/jpeg' } },
        {
          type: 'image',
          k: 391,
          attachment: { status: 'failed', mimeType: 'image/jpeg', error: 'fetch_failed' },
        },
        {
          type: 'image',
          k: 392,
          attachment: {
            status: 'expired',
            mimeType: 'image/jpeg',
            extractStatus: 'done',
            extractedText: 'Фото пляжа с шезлонгами и бассейном',
            extractedAt: fileAt(392),
          },
        },
        {
          type: 'audio',
          k: 393,
          attachment: {
            status: 'expired',
            mimeType: 'audio/ogg',
            duration: 14,
            extractStatus: 'done',
            extractedText: 'Здравствуйте, хотим в Турцию в конце декабря, двое взрослых и ребёнок',
            extractLanguage: 'ru',
            extractedAt: fileAt(393),
          },
        },
        {
          type: 'audio',
          k: 394,
          attachment: {
            status: 'pending',
            mimeType: 'audio/ogg',
            duration: 7,
            extractStatus: 'pending',
          },
        },
        {
          type: 'audio',
          k: 395,
          attachment: {
            status: 'expired',
            mimeType: 'audio/ogg',
            duration: 320,
            extractStatus: 'skipped',
            extractError: 'too_long',
            extractedAt: fileAt(395),
          },
        },
      ];
      for (const file of files) {
        const id = inserted[file.k]!.id;
        await db
          .update(schema.messages)
          .set({
            direction: 'in',
            author: 'customer',
            status: 'received',
            managerId: null,
            type: file.type,
            text: null,
          })
          .where(eq(schema.messages.id, id));
        await db
          .insert(schema.attachments)
          .values({ messageId: id, position: 0, ...file.attachment });
      }
    }

    // AI replies of the first conversation get a trace (ten of them).
    const traced: { id: string; trigger: string }[] = [];
    for (
      let k = 1;
      k < inserted.length && traced.length < (n === 0 ? 10 : n < 12 ? 1 : 0);
      k += 1
    ) {
      if (inserted[k]!.author === 'ai' && inserted[k - 1]!.author === 'customer') {
        traced.push({ id: inserted[k]!.id, trigger: inserted[k - 1]!.id });
      }
    }
    if (traced.length > 0) aiMessagesByConv.set(conv.id, traced);

    // A failed delivery in six conversations.
    if (n >= 3 && n < 9) {
      const out = inserted.findLast((row) => row.author === 'manager' || row.author === 'ai');
      if (out !== undefined) failedDeliveries.push(out.id);
    }
  }
  for (const id of failedDeliveries) {
    await db
      .update(schema.messages)
      .set({ status: 'failed', error: 'channel_refused' })
      .where(eq(schema.messages.id, id));
  }

  // Traces of the AI: a turn, a run, tool calls with long JSON; then failed runs; then usage by day.
  let traceCount = 0;
  for (const [conversationId, list] of aiMessagesByConv) {
    for (const [i, item] of list.entries()) {
      const createdAt = new Date(now - (i + 1) * 3 * 60 * MINUTE);
      const [turn] = await db
        .insert(schema.aiTurns)
        .values({
          conversationId,
          status: 'done',
          leaseUntil: createdAt,
          createdAt,
          finishedAt: new Date(createdAt.getTime() + 9000),
        })
        .returning({ id: schema.aiTurns.id });
      const [run] = await db
        .insert(schema.aiRuns)
        .values({
          turnId: turn!.id,
          conversationId,
          triggerMessageId: item.trigger,
          replyMessageId: item.id,
          model: DEFAULT_AI_MODEL,
          effort: 'low',
          promptVersions: { 'system.role': 2, 'system.sales': 2, 'system.style': 1 },
          status: 'replied',
          steps: 3,
          inputTokens: 12_400 + i * 300,
          cacheReadTokens: 9_000,
          outputTokens: 420,
          reasoningTokens: 120,
          costUsd: 0.0062 + i * 0.0004,
          durationMs: 8_400,
          createdAt,
          finishedAt: new Date(createdAt.getTime() + 8400),
        })
        .returning({ id: schema.aiRuns.id });
      await db.insert(schema.toolCalls).values([
        {
          aiRunId: run!.id,
          step: 1,
          name: 'search_tours',
          input: {
            departure: 'Бишкек',
            country: 'Турция',
            checkIn: { from: '2026-12-18', to: '2026-12-24' },
            nights: { from: 7, to: 10 },
            adults: 2,
            childrenAges: [6],
            meals: ['AI', 'UAI'],
            stars: [4, 5],
          },
          output: {
            found: 40,
            shown: Array.from({ length: 8 }, (_, j) => ({
              number: j + 1,
              hotel: HOTELS[j % HOTELS.length],
              resort: RESORTS[j % RESORTS.length],
              stars: 4 + (j % 2),
              meal: MEALS[j % MEALS.length],
              checkIn: '2026-12-20',
              nights: 7 + (j % 3),
              price: { amount: 1100 + j * 90, currency: 'USD' },
              availability: { hotel: 'yes', flightThere: 'few', flightBack: 'yes' },
            })),
            suppliers: [{ supplier: 'kompas', outcome: 'ok', offers: 28 }],
          },
          status: 'ok',
          durationMs: 3_100,
          createdAt,
        },
        {
          aiRunId: run!.id,
          step: 2,
          name: 'search_knowledge_base',
          input: { query: 'виза Турция' },
          output: {
            articles: [
              { title: 'Виза в Турцию', excerpt: 'Для граждан КР виза не нужна до 30 дней' },
            ],
          },
          status: 'ok',
          durationMs: 120,
          createdAt,
        },
        ...(i === 2
          ? [
              {
                aiRunId: run!.id,
                step: 3,
                name: 'get_offer_details',
                input: { number: 9 },
                output: null,
                status: 'error' as const,
                error: 'unknown_offer',
                durationMs: 15,
                createdAt,
              },
            ]
          : []),
      ]);
      traceCount += 1;
    }
  }
  const failedConvs = convs.slice(3, 9);
  for (const [i, conv] of failedConvs.entries()) {
    const createdAt = new Date(now - (i + 1) * 5 * 60 * MINUTE);
    await db.insert(schema.aiRuns).values({
      conversationId: conv.id,
      model: DEFAULT_AI_MODEL,
      effort: 'low',
      status: 'failed',
      steps: 1,
      inputTokens: 9_000,
      error: (['model_unavailable', 'incomplete', 'timeout'] as const)[i % 3],
      durationMs: 30_000,
      createdAt,
      finishedAt: new Date(createdAt.getTime() + 30_000),
    });
  }
  // Use by day: 14 days of passes of the conversations and of the test chat.
  const usage: (typeof schema.aiRuns.$inferInsert)[] = [];
  for (let day = 0; day < 14; day += 1) {
    const perDay = rnd.int(4, 14);
    for (let j = 0; j < perDay; j += 1) {
      const createdAt = new Date(now - day * DAY - j * 20 * MINUTE - 60 * MINUTE);
      const test = j % 5 === 4;
      usage.push({
        conversationId: test ? null : convs[(day * 3 + j) % convs.length]!.id,
        source: test ? 'test_chat' : 'chat',
        model: DEFAULT_AI_MODEL,
        effort: 'low',
        status: 'replied',
        steps: rnd.int(1, 4),
        inputTokens: rnd.int(8_000, 30_000),
        cacheReadTokens: rnd.int(2_000, 8_000),
        outputTokens: rnd.int(200, 900),
        reasoningTokens: rnd.int(0, 300),
        costUsd: rnd.int(30, 160) / 10_000,
        durationMs: rnd.int(3_000, 15_000),
        createdAt,
        finishedAt: new Date(createdAt.getTime() + 5_000),
      });
    }
  }
  await chunked(usage, 100, (part) => db.insert(schema.aiRuns).values(part));
  // Media runs: transcriptions of the voice messages of the first conversation.
  const audio = await db
    .select({ id: schema.attachments.id, conversationId: schema.messages.conversationId })
    .from(schema.attachments)
    .innerJoin(schema.messages, eq(schema.messages.id, schema.attachments.messageId))
    .where(eq(schema.messages.type, 'audio'));
  for (const [i, row] of audio.entries()) {
    const createdAt = new Date(now - i * DAY - 2 * 60 * MINUTE);
    await db.insert(schema.mediaRuns).values({
      attachmentId: row.id,
      conversationId: row.conversationId,
      kind: 'transcribe',
      model: 'gpt-transcribe',
      status: 'done',
      audioSeconds: 14 + i,
      costUsd: 0.0011,
      durationMs: 1_800,
      createdAt,
      finishedAt: new Date(createdAt.getTime() + 1_800),
    });
  }

  // Searches with 40 offers each.
  const offerIds: string[] = [];
  for (let s = 0; s < 3; s += 1) {
    const query: SearchQuery = {
      departure: 'Бишкек',
      country: DESTINATIONS[s]!,
      resorts: [],
      checkIn: {
        from: isoDate(new Date(now + (20 + s) * DAY)),
        to: isoDate(new Date(now + (26 + s) * DAY)),
      },
      nights: { from: 7, to: 10 },
      adults: 2,
      childrenAges: s === 1 ? [6] : [],
      meals: [],
      stars: [],
    };
    const supplierResults: SearchSupplierStatus[] = supplierRows.map((supplier, i) => ({
      supplier: supplier.code,
      name: supplier.name,
      outcome: i === 0 ? 'ok' : i === 1 ? 'partial' : 'failed',
      requests: 2,
      offers: i === 0 ? 30 : i === 1 ? 10 : 0,
      narrowed: i === 1,
      error: i === 2 ? 'timeout' : null,
      busy: false,
      skipReason: null,
    }));
    const [search] = await db
      .insert(schema.searches)
      .values({
        managerId: s === 0 ? manager : null,
        conversationId: s === 0 ? null : convs[s]!.id,
        query,
        queryHash: `seed${s}`.padEnd(64, '0'),
        partial: true,
        resultCount: 40,
        supplierResults,
        durationMs: 6_400,
        createdAt: new Date(now - (s + 1) * 60 * MINUTE),
      })
      .returning({ id: schema.searches.id });
    const offerValues = Array.from({ length: 40 }, (_, r) => {
      const price = 900 + r * 37 + s * 50;
      return {
        searchId: search!.id,
        rank: r + 1,
        supplierId: supplierRows[r % 4 === 3 ? 1 : 0]!.id,
        externalOfferId: `0x${(s * 100 + r).toString(16).padStart(8, '0')}`,
        request: {},
        hotelExternalId: String(1000 + r),
        hotelName: `${HOTELS[r % HOTELS.length]}${r >= HOTELS.length ? ` ${Math.floor(r / HOTELS.length) + 1}` : ''}`,
        resortExternalId: String(10 + (r % RESORTS.length)),
        resortName: RESORTS[r % RESORTS.length]!,
        stars: 3 + (r % 3),
        category: `${3 + (r % 3)}*`,
        room: r % 2 === 0 ? 'Standard Room Garden View' : 'Family Room Sea View Extra Long Name',
        meal: MEALS[r % MEALS.length]!,
        checkIn: query.checkIn.from,
        nights: 7 + (r % 4),
        adults: 2,
        childrenAges: query.childrenAges,
        price,
        currency: 'USD',
        priceKgs: price * 87.5,
        fxRate: 87.5,
        hotelAvailability: cycle(['yes', 'few', 'request', 'yes'] as const, r),
        flightThere: cycle(['yes', 'few', 'no', 'yes'] as const, r),
        flightBack: 'yes' as const,
        instantConfirmation: r % 3 === 0,
        raw: {},
        createdAt: new Date(now - (s + 1) * 60 * MINUTE),
      };
    });
    const rows = await db
      .insert(schema.offers)
      .values(offerValues)
      .returning({ id: schema.offers.id });
    offerIds.push(...rows.map((row) => row.id));
  }
  // Offers shown to the first conversations.
  for (let c = 0; c < 4; c += 1) {
    await db.insert(schema.conversationOffers).values(
      Array.from({ length: 4 }, (_, j) => ({
        conversationId: convs[c]!.id,
        number: j + 1,
        offerId: offerIds[c * 4 + j]!,
        shownAt: new Date(now - 90 * MINUTE),
      })),
    );
  }

  // Deals: 35 open (customers 1–35), 10 closed (5 returned, 5 lost) of customers 36–45.
  const openStages = [
    'new_contact',
    'discovery',
    'offers_shown',
    'tour_chosen',
    'lead',
    'booked',
    'paid',
    'in_trip',
  ] as const;
  const dealValues: (typeof schema.deals.$inferInsert)[] = [];
  const convOfCustomer = (index: number) => convs.find((conv) => conv.customerIndex === index)!;
  for (let index = 1; index <= 45; index += 1) {
    const conv = convOfCustomer(index);
    const open = index <= 35;
    const stage = open
      ? openStages[index % openStages.length]!
      : index <= 40
        ? ('returned' as const)
        : ('lost' as const);
    const changed = new Date(now - (index % 12) * DAY - index * 30 * MINUTE);
    const withAmount = stage !== 'new_contact' && stage !== 'discovery';
    dealValues.push({
      customerId: customerIds[index - 1]!,
      conversationId: conv.id,
      stage,
      stageSource: index % 4 === 0 ? 'manager' : 'auto',
      stageChangedAt: changed,
      factsSince: new Date(now - 60 * DAY),
      destination: withAmount ? DESTINATIONS[index % DESTINATIONS.length]! : null,
      tripFrom: withAmount ? isoDate(new Date(now + (index % 30) * DAY)) : null,
      tripTo: withAmount ? isoDate(new Date(now + ((index % 30) + 8) * DAY)) : null,
      amount: withAmount ? 900 + index * 41 : null,
      currency: withAmount ? 'USD' : null,
      paymentDueOn:
        stage === 'booked' ? isoDate(new Date(now + (index % 2 === 0 ? -2 : 3) * DAY)) : null,
      lostReason:
        stage === 'lost'
          ? (['expensive', 'wrong_dates', 'competitor', 'silent', 'other'] as const)[index % 5]
          : null,
      lostFromStage: stage === 'lost' ? 'offers_shown' : null,
      lostComment: stage === 'lost' && index % 2 === 0 ? 'Нашли дешевле у другого агентства' : null,
      closedAt: open ? null : changed,
      touchedAt: changed,
      syncedAt: new Date(now - MINUTE),
      createdAt: new Date(changed.getTime() - 5 * DAY),
    });
  }
  const dealRows = await db
    .insert(schema.deals)
    .values(dealValues)
    .returning({ id: schema.deals.id });
  // The holders of the customers (stage 10, part 57): every fifth one nobody's.
  for (const [i, deal] of dealValues.entries()) {
    if ((i + 1) % 5 === 0) continue;
    await db
      .update(schema.customers)
      .set({ managerId: managers[(i + 1) % 2]! })
      .where(eq(schema.customers.id, deal.customerId));
  }
  const dealEventValues: (typeof schema.dealEvents.$inferInsert)[] = [];
  dealRows.forEach((row, i) => {
    const deal = dealValues[i]!;
    dealEventValues.push({
      dealId: row.id,
      at: deal.createdAt,
      kind: 'created',
      actor: 'auto',
      toStage: 'new_contact',
      fact: 'customer_message',
    });
    if (deal.stage !== 'new_contact') {
      dealEventValues.push({
        dealId: row.id,
        at: deal.stageChangedAt,
        kind: deal.stage === 'lost' ? 'lost' : 'stage',
        actor: deal.stageSource === 'manager' ? 'manager' : 'auto',
        managerId: deal.stageSource === 'manager' ? manager : null,
        fromStage: 'new_contact',
        toStage: deal.stage,
        fact: deal.stageSource === 'manager' ? null : 'offers_shown',
      });
    }
    if (i % 3 === 0) {
      dealEventValues.push({
        dealId: row.id,
        at: new Date((deal.stageChangedAt as Date).getTime() + MINUTE),
        kind: 'comment',
        actor: 'manager',
        managerId: manager,
        comment: 'Перезвонить после 18:00, удобнее вечером',
      });
    }
  });
  await db.insert(schema.dealEvents).values(dealEventValues);
  const notes: (typeof schema.customerNotes.$inferInsert)[] = [];
  for (let i = 0; i < 20; i += 1) {
    notes.push({
      customerId: customerIds[i]!,
      dealId: dealRows[i]!.id,
      managerId: i % 2 === 0 ? manager : manager2,
      text:
        i % 4 === 0
          ? 'Предпочитает отели первой линии, летает только прямыми рейсами. Аллергия на орехи у ребёнка — уточнять питание.'
          : 'Просила не звонить, писать в WhatsApp',
      createdAt: new Date(now - i * DAY),
    });
  }
  await db.insert(schema.customerNotes).values(notes);
  const tags: (typeof schema.customerTags.$inferInsert)[] = [];
  for (let i = 0; i < 30; i += 1) {
    tags.push({
      customerId: customerIds[i]!,
      tag: cycle(['vip', 'семья', 'повторный', 'горящий'], i),
    });
    if (i % 3 === 0) tags.push({ customerId: customerIds[i]!, tag: 'с детьми' });
  }
  await db.insert(schema.customerTags).values(tags);

  // Leads: 25 in every status, of the customers with deals.
  const leadStatuses = ['new', 'in_progress', 'booked', 'paid', 'cancelled'] as const;
  const leadValues: (typeof schema.leads.$inferInsert)[] = [];
  for (let i = 0; i < 25; i += 1) {
    const index = i + 1;
    const conv = convOfCustomer(index);
    const status = leadStatuses[i % 5]!;
    const recheck = (['same', 'changed', 'unavailable', 'unconfirmed'] as const)[i % 4]!;
    leadValues.push({
      conversationId: conv.id,
      customerId: customerIds[i]!,
      offerId: offerIds[40 + i]!,
      source: i % 3 === 0 ? 'manager' : 'ai',
      status,
      priceAtSearch: 1_200 + i * 35,
      priceAtRecheck:
        recheck === 'same' ? 1_200 + i * 35 : recheck === 'changed' ? 1_260 + i * 35 : null,
      recheckStatus: recheck,
      currency: 'USD',
      customerName: customerName(index).name,
      phone: index <= 55 ? phoneOf(index) : null,
      supplierBookingRef: status === 'booked' || status === 'paid' ? `BK-${100200 + i}` : null,
      commissionAmount: status === 'paid' ? 96 + i : null,
      note: i % 6 === 0 ? 'Клиент просит номер с видом на море' : null,
      dealId: dealRows[i]!.id,
      createdAt: new Date(now - i * 7 * 60 * MINUTE),
    });
  }
  const leadRows = await db
    .insert(schema.leads)
    .values(leadValues)
    .returning({ id: schema.leads.id });
  await db.insert(schema.leadEvents).values(
    leadRows.flatMap((row, i) => {
      const lead = leadValues[i]!;
      const created = lead.createdAt as Date;
      const events: (typeof schema.leadEvents.$inferInsert)[] = [
        { leadId: row.id, toStatus: 'new', createdAt: created },
      ];
      if (lead.status !== 'new') {
        events.push({
          leadId: row.id,
          managerId: manager,
          fromStatus: 'new',
          toStatus: lead.status!,
          comment: lead.status === 'cancelled' ? 'Клиент передумал' : null,
          createdAt: new Date(created.getTime() + 30 * MINUTE),
        });
      }
      return events;
    }),
  );

  // Errors of the suppliers (30), dead jobs (5).
  const supplierErrorValues = Array.from({ length: 30 }, (_, i) => ({
    supplierId: supplierRows[i % supplierRows.length]!.id,
    action: cycle(['SearchTour_PRICES', 'SearchTour_HOTELS', 'Hotels_DETAILS'], i),
    code: cycle(
      ['timeout', 'auth', 'unavailable', 'bad_request', 'narrow_range', 'unknown'] as const,
      i,
    ),
    samoCode: i % 6 === 3 ? 1203 : null,
    httpStatus: i % 6 === 2 ? 503 : i % 6 === 1 ? 401 : null,
    detail:
      i % 6 === 0
        ? 'no answer within 30 s'
        : i % 6 === 3
          ? 'the supplier rejected the range of dates as too wide for one request'
          : null,
    durationMs: 1_000 + i * 900,
    occurredAt: new Date(now - i * 47 * MINUTE),
  }));
  await db.insert(schema.supplierErrors).values(supplierErrorValues);
  for (let i = 0; i < 5; i += 1) {
    const source = (
      ['ai.reply', 'message.send', 'media.fetch', 'catalog.sync', 'deal.sweep'] as const
    )[i];
    await db.execute(sql`
      INSERT INTO ${sql.raw(`${PGBOSS_SCHEMA}.job`)}
        (name, data, state, source_name, source_created_on, source_retry_count, source_output, created_on)
      VALUES (
        ${DEAD_LETTER_QUEUE},
        ${JSON.stringify({ conversationId: convs[i]!.id, attempt: i + 1, note: 'seed' })}::jsonb,
        'created',
        ${source},
        ${new Date(now - (i + 2) * 60 * MINUTE).toISOString()}::timestamptz,
        3,
        ${JSON.stringify({ name: 'Error', message: `seeded failure ${i + 1}: the job failed after its retries` })}::jsonb,
        ${new Date(now - (i + 1) * 60 * MINUTE).toISOString()}::timestamptz
      )
    `);
  }

  // The knowledge base: 14 articles, ru and ky, one off, two with three versions.
  const articles = Array.from({ length: 14 }, (_, i) => ({
    language: i % 4 === 3 ? ('ky' as const) : ('ru' as const),
    title: [
      'Виза в Турцию',
      'Виза в Египет',
      'Документы для вылета с ребёнком',
      'Визасыз өлкөлөр',
      'Как оплатить тур',
      'Рассрочка и предоплата',
      'Страховка в путешествии',
      'Төлөм жолдору',
      'Трансфер из аэропорта',
      'Что делать, если рейс задержали',
      'Багаж и ручная кладь',
      'Сапарга даярдык',
      'Отмена тура и возврат денег',
      'Детские места в самолёте',
    ][i]!,
    tags: [
      ['виза', 'турция'],
      ['виза'],
      ['документы', 'дети'],
      ['виза'],
      ['оплата'],
      ['оплата', 'рассрочка'],
      ['страховка'],
      ['оплата'],
      ['трансфер'],
      ['рейс'],
      ['багаж'],
      ['документы'],
      ['возврат'],
      ['дети'],
    ][i]!,
    content: `${'Ответ агентства на частый вопрос клиентов. '.repeat(3 + (i % 5))}\n\nПодробности уточняйте у менеджера.`,
    active: i !== 6,
  }));
  for (const [i, article] of articles.entries()) {
    const versions = i === 0 || i === 4 ? 3 : 1;
    const [row] = await db
      .insert(schema.knowledgeArticles)
      .values({ ...article, version: versions, ...searchColumns(article) })
      .returning({ id: schema.knowledgeArticles.id });
    for (let v = 1; v <= versions; v += 1) {
      await db.insert(schema.knowledgeArticleVersions).values({
        articleId: row!.id,
        version: v,
        language: article.language,
        tags: article.tags,
        title: article.title,
        content:
          v === versions ? article.content : `Черновик ${v}: ${article.content.slice(0, 80)}`,
        createdBy: admin,
        createdAt: new Date(now - (versions - v) * DAY),
      });
    }
  }

  // The agency's excursion tours (stage 10, part 97): the partner's three tours and their dates;
  // the second one switched off.
  for (const [at, sample] of EXCURSION_SAMPLES.entries()) {
    const [tour] = await db
      .insert(schema.excursionTours)
      .values({
        name: sample.name,
        country: sample.country,
        route: sample.route,
        departureCity: sample.departureCity,
        nights: sample.nights,
        includes: sample.includes,
        arrivalFee: sample.arrivalFee,
        singleFee: sample.singleFee,
        program: sample.program,
        partner: sample.partner,
        note: sample.note,
        active: at !== 1,
      })
      .onConflictDoNothing()
      .returning({ id: schema.excursionTours.id });
    // Migration 0128 wrote the partner's tour of this name already (stage 10, part 98).
    if (tour === undefined) continue;
    await db.insert(schema.excursionTourDates).values(
      sample.dates.map(([departsOn, price]) => ({
        tourId: tour.id,
        departsOn,
        price,
        currency: 'USD',
      })),
    );
  }

  // Prompts: a second version of those that have one only.
  const promptRows = await db
    .select({
      key: schema.prompts.key,
      version: schema.prompts.version,
      content: schema.prompts.content,
      active: schema.prompts.active,
    })
    .from(schema.prompts);
  for (const key of [
    'system.style',
    'system.agency',
    'service.handoff',
    'system.channel.instagram',
  ] as const) {
    const current = promptRows.filter((row) => row.key === key);
    if (current.length !== 1) continue;
    await db.update(schema.prompts).set({ active: false }).where(eq(schema.prompts.key, key));
    await db.insert(schema.prompts).values({
      key,
      version: current[0]!.version + 1,
      content: `${current[0]!.content}\n\nДополнение для проверки панели: отвечай коротко.`,
      active: true,
      createdBy: admin,
    });
  }

  // Settings: a few changed values and the history of changes (20 rows).
  const changed: [string, unknown, unknown][] = [
    ['ai.enabled', null, true],
    ['search.cacheMinutes', null, 10],
    ['crm.stuckDaysEarly', null, 4],
    ['ai.dailyBudgetUsd', null, 8],
    ['whatsapp.sendsPerMinute', null, 5],
    ['pace.silenceSeconds', null, 10],
  ];
  for (const [key, , value] of changed) {
    await db.insert(schema.settings).values({ key, value, updatedBy: admin });
  }
  // The first 20 numbers may get replies from the panel; the others show the form switched off.
  await db.insert(schema.settings).values({
    key: 'whatsapp.allowedNumbers',
    value: Array.from({ length: 20 }, (_, i) => phoneOf(i + 1)),
    updatedBy: admin,
  });
  const history: (typeof schema.settingsHistory.$inferInsert)[] = [];
  for (let i = 0; i < 20; i += 1) {
    const [key, oldValue, newValue] = changed[i % changed.length]!;
    history.push({
      key,
      oldValue: i < changed.length ? oldValue : newValue,
      newValue,
      managerId: admin,
      createdAt: new Date(now - (20 - i) * 9 * 60 * MINUTE),
    });
  }
  for (const row of history) await db.insert(schema.settingsHistory).values(row);

  // Two open alerts of the platform.
  await db.insert(schema.systemAlerts).values([
    {
      kind: 'catalog_stale',
      code: 'voyager',
      value: 26,
      openedAt: new Date(now - 3 * 60 * MINUTE),
    },
    { kind: 'delivery_failed', value: 6, openedAt: new Date(now - 40 * MINUTE) },
  ]);

  return {
    managers: 4,
    customers: customerIds.length,
    conversations: convs.length,
    messages: messageCount,
    traces: traceCount,
    searches: 3,
    offers: offerIds.length,
    deals: dealRows.length,
    leads: leadRows.length,
    supplierErrors: supplierErrorValues.length,
    deadJobs: 5,
    deliveryFailures: failedDeliveries.length,
    aiFailures: failedConvs.length,
    articles: articles.length,
    usageRuns: usage.length,
    settingsHistory: history.length,
  };
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
