import { describe, expect, it } from 'vitest';
import { generateTypes, UnsupportedSchemaError } from '../scripts/openapi-types.ts';

const doc = (schemas: Record<string, unknown>, paths: Record<string, unknown> = {}) => ({
  openapi: '3.1.0',
  info: { title: 't', version: '0' },
  components: { schemas },
  paths,
});

const ok = (schema: unknown) => ({ description: 'ok', content: { 'application/json': { schema } } });

describe('generateTypes', () => {
  it('covers the subset: objects, strings, integers, booleans, arrays, string enums, $ref, nullable, any', () => {
    const text = generateTypes(
      doc({
        Item: {
          type: 'object',
          properties: {
            name: { type: 'string', maxLength: 64, description: 'ignored' },
            count: { type: 'integer', minimum: 1 },
            flag: { type: 'boolean' },
            tags: { type: 'array', items: { type: 'string', enum: ['a', 'b'] } },
            parent: { $ref: '#/components/schemas/Item' },
            revision: { type: ['integer', 'null'] },
            data: { description: 'any JSON value' },
          },
          required: ['name', 'count', 'revision'],
        },
      }),
    );
    expect(text).toContain('readonly name: string;');
    expect(text).toContain('readonly count: number;');
    expect(text).toContain('readonly flag?: boolean;');
    expect(text).toContain("readonly tags?: readonly ('a' | 'b')[];");
    expect(text).toContain("readonly parent?: Schemas['Item'];");
    expect(text).toContain('readonly revision: number | null;');
    expect(text).toContain('readonly data?: unknown;');
  });

  it('types an operation: path parameters, a JSON body, and each answer by status', () => {
    const text = generateTypes(
      doc(
        { In: { type: 'object', properties: {} } },
        {
          '/api/things/{id}': {
            post: {
              parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
              requestBody: {
                required: true,
                content: { 'application/json': { schema: { $ref: '#/components/schemas/In' } } },
              },
              responses: { 200: ok({ type: 'boolean' }), 204: { description: 'nothing' } },
            },
          },
        },
      ),
    );
    expect(text).toContain("readonly 'POST /api/things/{id}': {");
    expect(text).toContain('readonly id: string;');
    expect(text).toContain("readonly body: Schemas['In'];");
    expect(text).toContain('readonly 200: boolean;');
    expect(text).toContain('readonly 204: undefined;');
    expect(text).toContain('readonly In: Record<string, never>;');
  });

  const refused: [string, unknown][] = [
    ['oneOf', doc({ A: { oneOf: [{ type: 'string' }, { type: 'integer' }] } })],
    ['a number type', doc({ A: { type: 'number' } })],
    ['additionalProperties', doc({ A: { type: 'object', additionalProperties: { type: 'string' } } })],
    ['an integer enum', doc({ A: { type: 'integer', enum: [1, 2] } })],
    ['two non-null types', doc({ A: { type: ['string', 'integer'] } })],
    ['a reference outside the schemas', doc({ A: { $ref: '#/components/parameters/B' } })],
    ['a $ref with a sibling', doc({ A: { $ref: '#/components/schemas/B', type: 'string' } })],
    ['required naming a missing property', doc({ A: { type: 'object', properties: {}, required: ['x'] } })],
    [
      'a query parameter',
      doc(
        {},
        { '/x': { get: { parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }], responses: {} } } },
      ),
    ],
    ['an optional body', doc({}, { '/x': { post: { requestBody: { content: {} }, responses: {} } } })],
    ['another media type', doc({}, { '/x': { get: { responses: { 200: { content: { 'text/plain': {} } } } } } })],
    ['a path-level keyword', doc({}, { '/x': { parameters: [] } })],
    ['OpenAPI 3.0', { openapi: '3.0.3', paths: {} }],
  ];
  for (const [name, document] of refused) {
    it(`refuses ${name}`, () => {
      expect(() => generateTypes(document)).toThrow(UnsupportedSchemaError);
    });
  }
});
