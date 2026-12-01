import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';

/*
 * The rules of stage 10, part 42 (the owner of 01.12.2026): the data before the first search, the
 * photos only asked, the variants without a meal only asked, the bed of a child by `child_bed`.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const tools = new AiTools(
  { search: unused },
  { options: unused },
  { number: unused, find: unused, current: unused },
  {
    get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
  } as never,
  { create: unused },
  { active: () => Promise.resolve(new Map()) },
);
const describedBy = (name: string) =>
  JSON.stringify(tools.definitions.find((definition) => definition.name === name));

describe('the rules of the data, the photos, the meal and the beds (stage 10, part 42)', () => {
  it('asks what is missing in one message and searches no sooner; the nights asked, not taken', () => {
    expect(AI_RULES).toContain(
      'пока чего-то из этого нет, search_tours и find_hotel_tours не вызывай: недостающее спроси одним сообщением',
    );
    expect(AI_RULES).toContain('клиент назвал всё сразу — ищи сразу');
    expect(AI_RULES).toContain('Ночи не названы — спроси их вместе с остальным');
    expect(AI_RULES).not.toContain('ночи не названы — 6–8');
    expect(AI_RULES).toContain('до первого поиска спроси, жить всем в одном номере или в разных');
    expect(AI_RULES).not.toContain('поиск считает один номер на всех');
    expect(describedBy('search_tours')).toContain('status rooms_unknown');
    expect(describedBy('search_tours')).not.toContain('не назвал — 6–8, не переспрашивай');
    expect(describedBy('find_hotel_tours')).toContain('rooms_unknown');
  });

  it('sends the photos only when the customer asks for them', () => {
    expect(AI_RULES).toContain('только когда клиент сам просит фото отеля или номера');
    expect(AI_RULES).not.toContain('ты советуешь конкретный отель');
    expect(describedBy('send_hotel_photos')).toContain('только когда клиент сам просит фото');
    expect(describedBy('send_hotel_photos')).not.toContain('ты советуешь конкретный отель');
  });

  it('keeps the variants without a meal out unless asked, and answers of the bed by child_bed', () => {
    expect(AI_RULES).toContain('Варианты без питания (Room Only) в подборку не попадают');
    expect(AI_RULES).toContain('На вопрос о допкровати отвечай по child_bed сразу');
  });
});
