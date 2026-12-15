import {
  ApiErrorSchema,
  CUSTOMER_CHANGE_FIELDS,
  CUSTOMER_ERASE_WORD,
  CUSTOMER_MERGE_WORD,
  type CustomerCard,
  CustomerCardSchema,
  CustomerCreateResponseSchema,
  CustomerErrorCode,
  CustomersResponseSchema,
  DealCardSchema,
  DealErrorCode,
  DealNoteViewSchema,
} from '@amin/contracts';
import { and, asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import {
  CUSTOMER_CHANGE_FIELDS as API_CUSTOMER_CHANGE_FIELDS,
  customerChanges,
  customerIdentities,
  customers,
  deals,
  followUps,
} from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { DealWorld } from './support/deal-world.js';

const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/**
 * The card of a customer changed in place (stage 10, part 46; task 3, items 4, 8 and 10): every
 * field, the numbers as identities, the archive, the notes, and the history of each change.
 */
describe('the profile of a customer', () => {
  let world: DealWorld;
  let colleague: SignedInManager;

  const add = async (body: object) => {
    const response = await world.call('POST', '/customers', { body });
    expect(response.statusCode).toBe(201);
    return CustomerCreateResponseSchema.parse(response.json()).customer.customer.id;
  };
  const patch = (id: string, body: object, as?: SignedInManager) =>
    world.call('PATCH', `/customers/${id}`, { body, as });
  const changed = async (id: string, body: object, as?: SignedInManager) => {
    const response = await patch(id, body, as);
    expect(response.statusCode).toBe(200);
    return CustomerCardSchema.parse(response.json());
  };
  const read = async (id: string) => {
    const response = await world.call('GET', `/customers/${id}`);
    expect(response.statusCode).toBe(200);
    return CustomerCardSchema.parse(response.json());
  };
  const history = (card: CustomerCard) =>
    card.changes.map(({ field, before, after, manager }) => ({
      field,
      before,
      after,
      manager: manager?.id ?? null,
    }));
  const identitiesOf = (id: string) =>
    world.db
      .select({
        kind: customerIdentities.kind,
        externalId: customerIdentities.externalId,
        manual: customerIdentities.manual,
      })
      .from(customerIdentities)
      .where(eq(customerIdentities.customerId, id))
      .orderBy(asc(customerIdentities.kind), asc(customerIdentities.externalId));
  const storeFor = (phone: string) =>
    new ConversationsStore(
      world.pool,
      new ContactPolicy(
        new SettingsService(
          { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [phone] }]) },
          { warn: () => undefined },
        ),
      ),
    );
  const messageFrom = async (phone: string) => {
    const outcome = await storeFor(phone).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `profile-${crypto.randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date(),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    return outcome.customerId;
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
    colleague = await signIn(world.app, { role: 'manager' });
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  it('the history keeps the fields of the contracts', () => {
    expect([...API_CUSTOMER_CHANGE_FIELDS]).toEqual([...CUSTOMER_CHANGE_FIELDS]);
  });

  it('a new customer has its creation in the history, by the manager who added them', async () => {
    const id = await add({ name: 'Новая' });
    expect(history(await read(id))).toEqual([
      { field: 'created', before: null, after: null, manager: world.manager.manager.id },
    ]);
  });

  it('changes each field in place and writes each change into the history', async () => {
    const phone = numberOf();
    const id = await add({ name: 'Айгуль', phone, source: 'call' });
    const second = numberOf();
    const steps: [object, { field: string; before: string | null; after: string | null }][] = [
      [{ name: 'Айгуль Касымова' }, { field: 'name', before: 'Айгуль', after: 'Айгуль Касымова' }],
      [
        { phones: [phone, `+${second}`] },
        { field: 'phones', before: phone, after: `${phone}, ${second}` },
      ],
      [{ instagram: '@Aigul' }, { field: 'instagram', before: null, after: 'aigul' }],
      [{ email: 'Aigul@Mail.KG' }, { field: 'email', before: null, after: 'aigul@mail.kg' }],
      [{ birthday: '1990-05-01' }, { field: 'birthday', before: null, after: '1990-05-01' }],
      [{ city: 'Бишкек' }, { field: 'city', before: null, after: 'Бишкек' }],
      [{ source: 'office' }, { field: 'source', before: 'call', after: 'office' }],
      [
        { sourceNote: 'Пришла с мамой' },
        { field: 'sourceNote', before: null, after: 'Пришла с мамой' },
      ],
      [{ tags: ['vip', 'горы'] }, { field: 'tags', before: null, after: 'vip, горы' }],
      [{ aiOff: true }, { field: 'aiOff', before: 'false', after: 'true' }],
      [{ archived: true }, { field: 'archived', before: 'false', after: 'true' }],
      [{ archived: false }, { field: 'archived', before: 'true', after: 'false' }],
      [{ city: null }, { field: 'city', before: 'Бишкек', after: null }],
    ];
    for (const [body, entry] of steps) {
      const card = await changed(id, body, colleague);
      expect(history(card)[0]).toEqual({ ...entry, manager: colleague.manager.id });
    }
    const card = await read(id);
    expect(card).toMatchObject({
      customer: { manualName: 'Айгуль Касымова', phone },
      phones: [phone, second],
      instagram: 'aigul',
      email: 'aigul@mail.kg',
      birthday: '1990-05-01',
      city: null,
      source: 'office',
      sourceNote: 'Пришла с мамой',
      tags: ['vip', 'горы'],
      aiOff: true,
      archivedAt: null,
    });
    expect(card.changes).toHaveLength(steps.length + 1);
  });

  it('the same value again writes nothing', async () => {
    const id = await add({ name: 'Повтор', source: 'call' });
    const card = await changed(id, { name: 'Повтор', source: 'call', tags: [] });
    expect(history(card).map((entry) => entry.field)).toEqual(['created']);
  });

  it('a number added is an identity of the manager; one taken away goes with it', async () => {
    const first = numberOf();
    const second = numberOf();
    const id = await add({ name: 'Два номера', phone: first });
    await changed(id, { phones: [second, first] });
    expect((await read(id)).customer.phone).toBe(second);
    expect(await identitiesOf(id)).toEqual(
      [
        { kind: 'phone', externalId: first, manual: true },
        { kind: 'phone', externalId: second, manual: true },
      ].sort((a, b) => a.externalId.localeCompare(b.externalId)),
    );
    // A message from the second number finds this customer.
    expect(await messageFrom(second)).toBe(id);

    await changed(id, { phones: [second] });
    expect(await identitiesOf(id)).toEqual([{ kind: 'phone', externalId: second, manual: true }]);
    // The number taken away no longer finds them: its message makes another customer.
    expect(await messageFrom(first)).not.toBe(id);
  });

  it('keeps the identity the channel gave when the number is taken off the card', async () => {
    const phone = numberOf();
    const fromChannel = await messageFrom(phone);
    await changed(fromChannel, { phones: [] });
    expect((await read(fromChannel)).phones).toEqual([]);
    expect(await identitiesOf(fromChannel)).toEqual([
      { kind: 'phone', externalId: phone, manual: false },
    ]);
    expect(await messageFrom(phone)).toBe(fromChannel);
  });

  it('refuses a number or a username another customer has, and changes nothing', async () => {
    const taken = numberOf();
    await add({ name: 'Хозяин номера', phone: taken, instagram: 'taken.name' });
    const id = await add({ name: 'Другой' });

    const phone = await patch(id, { phones: [taken], city: 'Ош' });
    expect(phone.statusCode).toBe(409);
    expect(world.codeOf(phone)).toBe(CustomerErrorCode.contactTaken);
    const username = await patch(id, { instagram: 'Taken.Name' });
    expect(username.statusCode).toBe(409);
    expect(world.codeOf(username)).toBe(CustomerErrorCode.contactTaken);

    // A free number with a taken username: nothing of the change is kept, not even the number.
    const free = numberOf();
    const both = await patch(id, { phones: [free], instagram: 'taken.name' });
    expect(both.statusCode).toBe(409);

    const card = await read(id);
    expect(card).toMatchObject({ phones: [], instagram: null, city: null });
    expect(history(card).map((entry) => entry.field)).toEqual(['created']);
    expect(await identitiesOf(id)).toEqual([]);
  });

  it.each([
    [{ phones: ['0555 123 456'] }, 'phones'],
    [{ email: 'не почта' }, 'email'],
    [{ birthday: '1850-01-01' }, 'birthday'],
    [{ birthday: '2999-01-01' }, 'birthday'],
    [{ instagram: 'ай гуль' }, 'instagram'],
    [{ phones: Array.from({ length: 6 }, () => numberOf()) }, 'phones'],
    [{ passport: 'AN123' }, ''],
  ])('refuses %j at its field', async (body, field) => {
    const id = await add({ name: 'Поля' });
    const response = await patch(id, body);
    expect(response.statusCode).toBe(400);
    if (field !== '') {
      const issues = ApiErrorSchema.parse(response.json()).issues ?? [];
      expect(issues.map((issue) => issue.path[0])).toContain(field);
    }
  });

  it('the archive hides the customer from the list and the button brings them back', async () => {
    const id = await add({ name: 'Архивная' });
    const ids = async (query = '') =>
      CustomersResponseSchema.parse(
        (await world.call('GET', `/customers${query}`)).json(),
      ).customers.map((item) => item.customer.id);
    await changed(id, { archived: true });
    expect(await ids()).not.toContain(id);
    expect(await ids('?archived=yes')).toContain(id);
    expect((await read(id)).archivedAt).not.toBeNull();
    await changed(id, { archived: false });
    expect(await ids()).toContain(id);
    expect(await ids('?archived=yes')).not.toContain(id);
  });

  it('a note added, changed and deleted is in the history with its text', async () => {
    const id = await add({ name: 'Заметки' });
    const added = await world.call('POST', `/customers/${id}/notes`, {
      body: { text: 'Перезвонить' },
    });
    expect(added.statusCode).toBe(201);
    const note = DealNoteViewSchema.parse(added.json());

    const forbidden = await world.call('PATCH', `/notes/${note.id}`, {
      body: { text: 'Чужая' },
      as: colleague,
    });
    expect(forbidden.statusCode).toBe(403);
    expect(world.codeOf(forbidden)).toBe(DealErrorCode.noteForbidden);

    const edited = await world.call('PATCH', `/notes/${note.id}`, {
      body: { text: 'Перезвонить в пятницу' },
    });
    expect(edited.statusCode).toBe(200);
    expect(DealNoteViewSchema.parse(edited.json())).toMatchObject({
      id: note.id,
      text: 'Перезвонить в пятницу',
      manager: { id: world.manager.manager.id },
    });
    const byAdmin = await world.call('PATCH', `/notes/${note.id}`, {
      body: { text: 'Перезвонить в субботу' },
      as: world.admin,
    });
    expect(byAdmin.statusCode).toBe(200);
    expect((await world.call('DELETE', `/notes/${note.id}`)).statusCode).toBe(204);

    const card = await read(id);
    expect(card.notes).toEqual([]);
    expect(history(card).slice(0, 4)).toEqual([
      {
        field: 'note',
        before: 'Перезвонить в субботу',
        after: null,
        manager: world.manager.manager.id,
      },
      {
        field: 'note',
        before: 'Перезвонить в пятницу',
        after: 'Перезвонить в субботу',
        manager: world.admin.manager.id,
      },
      {
        field: 'note',
        before: 'Перезвонить',
        after: 'Перезвонить в пятницу',
        manager: world.manager.manager.id,
      },
      { field: 'note', before: null, after: 'Перезвонить', manager: world.manager.manager.id },
    ]);
  });

  it('the name given in a conversation goes into the history too', async () => {
    const id = await add({ name: 'Старое' });
    const response = await world.call('PUT', `/customers/${id}/name`, { body: { name: 'Новое' } });
    expect(response.statusCode).toBe(200);
    expect(history(await read(id))[0]).toEqual({
      field: 'name',
      before: 'Старое',
      after: 'Новое',
      manager: world.manager.manager.id,
    });
  });

  describe('only an administrator merges and erases', () => {
    it('a manager may neither merge two customers nor erase one', async () => {
      const a = await add({ name: 'Первая' });
      const b = await add({ name: 'Вторая' });
      const merge = await world.call('POST', `/customers/${a}/merge`, {
        body: { otherId: b, confirm: CUSTOMER_MERGE_WORD },
      });
      expect(merge.statusCode).toBe(403);
      const erase = await world.call('POST', `/customers/${a}/erase`, {
        body: { confirm: CUSTOMER_ERASE_WORD },
      });
      expect(erase.statusCode).toBe(403);
      expect((await read(a)).customer.erasedAt).toBeNull();
      expect((await read(b)).customer.id).toBe(b);
    });

    it('a merge keeps the history and the profile of both', async () => {
      const a = await add({ name: 'Остаётся', instagram: 'stays.here' });
      const phone = numberOf();
      const b = await add({ name: 'Уходит', phone });
      await changed(b, { city: 'Ош', email: 'b@mail.kg' });
      const merge = await world.call('POST', `/customers/${a}/merge`, {
        body: { otherId: b, confirm: CUSTOMER_MERGE_WORD },
        as: world.admin,
      });
      expect(merge.statusCode).toBe(200);
      const card = await read(a);
      expect(card).toMatchObject({
        phones: [phone],
        instagram: 'stays.here',
        city: 'Ош',
        email: 'b@mail.kg',
      });
      expect(history(card).filter((entry) => entry.field === 'city')).toHaveLength(1);
      expect(history(card).filter((entry) => entry.field === 'created')).toHaveLength(2);
    });

    it('an erasure takes the profile and the history away', async () => {
      const phone = numberOf();
      const id = await add({ name: 'Стереть', phone, instagram: 'erase.me' });
      await changed(id, {
        phones: [phone, numberOf()],
        email: 'erase@mail.kg',
        birthday: '1990-01-01',
        city: 'Ош',
      });
      const opened = await world.call('POST', '/deals', { body: { customerId: id } });
      expect(opened.statusCode).toBe(201);
      const dealId = DealCardSchema.parse(opened.json()).id;
      // Stage 10, part 107: the words of a follow-up are a manager's free words too.
      const reminded = await world.call('POST', '/follow-ups', {
        body: {
          customerId: id,
          dueOn: '2027-01-01',
          reason: 'manager',
          note: 'перезвонить Айгуль',
        },
      });
      expect(reminded.statusCode).toBe(201);
      const erase = await world.call('POST', `/customers/${id}/erase`, {
        body: { confirm: CUSTOMER_ERASE_WORD },
        as: world.admin,
      });
      expect(erase.statusCode).toBe(200);
      const [deal] = await world.db.select().from(deals).where(eq(deals.id, dealId));
      expect(deal).toMatchObject({ reminderText: null, reminderOn: null });
      const [followUp] = await world.db
        .select()
        .from(followUps)
        .where(eq(followUps.customerId, id));
      expect(followUp).toMatchObject({ note: null, dueOn: '2027-01-01' });
      const [row] = await world.db.select().from(customers).where(eq(customers.id, id));
      expect(row).toMatchObject({
        manualName: null,
        phone: null,
        extraPhones: [],
        instagram: null,
        email: null,
        birthday: null,
        city: null,
      });
      expect(
        await world.db
          .select()
          .from(customerChanges)
          .where(and(eq(customerChanges.customerId, id))),
      ).toEqual([]);
      expect(await identitiesOf(id)).toEqual([]);
      expect((await read(id)).changes).toEqual([]);
    });
  });
});
