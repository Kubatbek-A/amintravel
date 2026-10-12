import type { FunctionTool } from 'openai/resources/responses/responses';
import * as z from 'zod';

/** A JSON Schema, as a tool's parameters are sent. */
export type JsonSchema = Record<string, unknown>;

/**
 * The keywords a strict function's schema may have (OpenAI's guide to function calling, strict
 * mode: a subset of JSON Schema). A schema with any other is refused when the code loads.
 */
const STRICT_KEYWORDS = new Set([
  'type',
  'description',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'enum',
  'const',
  'anyOf',
  'pattern',
  'format',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minItems',
  'maxItems',
]);
/**
 * Keywords zod writes that strict mode does not take: left out of what is sent. The arguments are
 * checked against the zod schema itself anyway, these limits included.
 */
const DROPPED_KEYWORDS = new Set(['$schema', 'minLength', 'maxLength']);

/** A tool's schema that strict mode would refuse: a mistake in the code, found when it loads. */
export class ToolSchemaError extends Error {
  override readonly name = 'ToolSchemaError';
}

/**
 * The JSON Schema of `schema` by the rules of OpenAI's strict mode: the root is an object; every
 * object lists all of its properties as required and allows no others (an optional field is a
 * required one that may be `null`: `.nullable()`, never `.optional()` or `.default()`); only the
 * keywords strict mode takes. Keys come in the order zod gives them, the order of the schema's
 * fields, so the same schema always gives the same text (the cache of the prompt).
 */
export function strictJsonSchema(schema: z.ZodType): JsonSchema {
  const json = z.toJSONSchema(schema, { unrepresentable: 'throw' }) as JsonSchema;
  if (json.type !== 'object') throw new ToolSchemaError('the root of a tool schema is an object');
  return strictNode(json, '$');
}

function strictNode(node: JsonSchema, path: string): JsonSchema {
  const out: JsonSchema = {};
  for (const [keyword, value] of Object.entries(node)) {
    if (DROPPED_KEYWORDS.has(keyword)) continue;
    if (!STRICT_KEYWORDS.has(keyword)) {
      throw new ToolSchemaError(`${path}: strict mode does not take "${keyword}"`);
    }
    out[keyword] = value;
  }
  const properties = out.properties as Record<string, JsonSchema> | undefined;
  const isObject = out.type === 'object' || properties !== undefined;
  if (isObject) {
    const keys = Object.keys(properties ?? {});
    const required = (out.required as string[] | undefined) ?? [];
    const missing = keys.filter((key) => !required.includes(key));
    if (missing.length > 0) {
      throw new ToolSchemaError(
        `${path}: every field is required in strict mode, ${missing.join(', ')} is not (use .nullable())`,
      );
    }
    if (out.additionalProperties !== false) {
      throw new ToolSchemaError(`${path}: an object allows no other fields in strict mode`);
    }
    out.properties = Object.fromEntries(
      keys.map((key) => [key, strictNode(properties![key]!, `${path}.${key}`)]),
    );
  }
  if (out.items !== undefined) out.items = strictNode(out.items as JsonSchema, `${path}[]`);
  if (out.anyOf !== undefined) {
    out.anyOf = (out.anyOf as JsonSchema[]).map((one, index) =>
      strictNode(one, `${path}|${index}`),
    );
  }
  return out;
}

/** A function the model may call, in strict mode, as the Responses API takes it. */
export function functionTool(name: string, description: string, schema: z.ZodType): FunctionTool {
  return {
    type: 'function',
    name,
    description,
    parameters: strictJsonSchema(schema),
    strict: true,
  };
}
