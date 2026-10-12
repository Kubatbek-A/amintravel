import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import { functionTool, strictJsonSchema, ToolSchemaError } from './tool-schema.js';

describe('strictJsonSchema', () => {
  it('requires every field, allows no other, and gives a field that may be left out as null', () => {
    const schema = z.object({
      country: z.string().max(100).describe('Страна'),
      resort: z.string().nullable(),
      ages: z.array(z.int().min(0).max(17)).max(3),
      budget: z.object({ max: z.number().positive() }).nullable(),
      meal: z.enum(['AI', 'UAI']).nullable(),
    });

    expect(strictJsonSchema(schema)).toEqual({
      type: 'object',
      properties: {
        country: { type: 'string', description: 'Страна' },
        resort: { type: ['string', 'null'] },
        ages: {
          type: 'array',
          maxItems: 3,
          items: { type: 'integer', minimum: 0, maximum: 17 },
        },
        budget: {
          anyOf: [
            {
              type: 'object',
              properties: { max: { type: 'number', exclusiveMinimum: 0 } },
              required: ['max'],
              additionalProperties: false,
            },
            { type: 'null' },
          ],
        },
        meal: { anyOf: [{ type: 'string', enum: ['AI', 'UAI'] }, { type: 'null' }] },
      },
      required: ['country', 'resort', 'ages', 'budget', 'meal'],
      additionalProperties: false,
    });
  });

  it('refuses a field that may be left out, a default, and a root that is not an object', () => {
    expect(() => strictJsonSchema(z.object({ a: z.string().optional() }))).toThrow(
      new ToolSchemaError('$: every field is required in strict mode, a is not (use .nullable())'),
    );
    expect(() => strictJsonSchema(z.object({ a: z.object({ b: z.int().default(1) }) }))).toThrow(
      /\$\.a\.b: strict mode does not take "default"/,
    );
    expect(() => strictJsonSchema(z.string())).toThrow(/the root of a tool schema is an object/);
  });

  it('refuses a keyword strict mode does not take', () => {
    expect(() => strictJsonSchema(z.object({ a: z.object({}).catchall(z.string()) }))).toThrow(
      ToolSchemaError,
    );
  });

  it('gives the same text for the same schema every time', () => {
    const schema = z.object({ b: z.string(), a: z.int() });

    expect(JSON.stringify(strictJsonSchema(schema))).toBe(JSON.stringify(strictJsonSchema(schema)));
    expect(Object.keys(strictJsonSchema(schema).properties as object)).toEqual(['b', 'a']);
  });
});

describe('functionTool', () => {
  it('is a strict function of the Responses API', () => {
    expect(functionTool('ping', 'Проверка', z.object({ text: z.string() }))).toEqual({
      type: 'function',
      name: 'ping',
      description: 'Проверка',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
        additionalProperties: false,
      },
      strict: true,
    });
  });
});
