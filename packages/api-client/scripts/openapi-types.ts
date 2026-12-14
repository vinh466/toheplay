// The TypeScript types of the API, generated from its checked-in OpenAPI document (ADR-0006; packet K5b, B3). Our own
// generator, for the subset the document uses: objects, strings, integers, booleans, arrays, string enums, `$ref`,
// nullable types (`type: [T, "null"]`) and the empty schema (any JSON value, `unknown`). Keywords that only constrain a
// value (`pattern`, `maximum`, ...) or describe it are ignored. Anything else is refused with the path to it, so a
// document that grows past the subset fails the generation instead of producing a wrong type.
//
// No dependency: `openapi-typescript` needs TypeScript 5's API, and the repository runs TypeScript 7.0 (ADR-0006). The
// text is formatted by the repository's Biome, so the checked-in file passes `biome check` as generated.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DOCUMENT_URL = new URL('../../../apps/api/openapi.json', import.meta.url);
export const GENERATED_URL = new URL('../src/generated.ts', import.meta.url);
const BIOME = new URL('../../../node_modules/.bin/biome', import.meta.url);

export class UnsupportedSchemaError extends Error {
  override name = 'UnsupportedSchemaError';
}

/** Keywords that do not change a value's type. */
const IGNORED = new Set([
  'description',
  'example',
  'format',
  'pattern',
  'minimum',
  'maximum',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'title',
]);
const METHODS = ['get', 'put', 'post', 'delete', 'patch'] as const;
const SCHEMA_REF = /^#\/components\/schemas\/([A-Za-z][A-Za-z0-9_]*)$/;
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

function isObject(value: Json | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function refuse(path: string, what: string): never {
  throw new UnsupportedSchemaError(`${path}: ${what} is outside the subset the generator supports`);
}

function quote(text: string): string {
  return `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
}

function key(name: string): string {
  return IDENTIFIER.test(name) ? name : quote(name);
}

function pad(depth: number): string {
  return '  '.repeat(depth);
}

/** The type of one schema, at `depth` levels of indentation (for the lines of an object type). */
function schemaType(schema: Json | undefined, path: string, depth: number): string {
  if (!isObject(schema)) return refuse(path, 'a schema that is not an object');
  for (const name of Object.keys(schema)) {
    if (!IGNORED.has(name) && !['type', 'properties', 'required', 'items', 'enum', '$ref'].includes(name)) {
      refuse(path, `the keyword "${name}"`);
    }
  }
  if (schema.$ref !== undefined) {
    const match = typeof schema.$ref === 'string' ? SCHEMA_REF.exec(schema.$ref) : null;
    if (!match) return refuse(path, `the reference ${JSON.stringify(schema.$ref)}`);
    if (Object.keys(schema).some((name) => name !== '$ref' && !IGNORED.has(name))) {
      refuse(path, 'a $ref with sibling keywords');
    }
    return `Schemas[${quote(match[1] as string)}]`;
  }
  const declared = schema.type;
  if (declared === undefined) {
    if (Object.keys(schema).some((name) => !IGNORED.has(name))) refuse(path, 'a schema without a type');
    // The empty schema: any JSON value.
    return 'unknown';
  }
  const types = Array.isArray(declared) ? declared : [declared];
  const nullable = types.includes('null');
  const rest = types.filter((type) => type !== 'null');
  if (rest.length !== 1 || typeof rest[0] !== 'string') return refuse(path, `the type ${JSON.stringify(declared)}`);
  const base = baseType(schema, rest[0], path, depth);
  return nullable ? `${base} | null` : base;
}

function baseType(schema: JsonObject, type: string, path: string, depth: number): string {
  if (schema.enum !== undefined && type !== 'string') refuse(path, `an enum of type ${type}`);
  if (schema.items !== undefined && type !== 'array') refuse(path, `"items" on type ${type}`);
  if ((schema.properties !== undefined || schema.required !== undefined) && type !== 'object') {
    refuse(path, `"properties" on type ${type}`);
  }
  switch (type) {
    case 'string': {
      if (schema.enum === undefined) return 'string';
      const values = schema.enum;
      if (!Array.isArray(values) || values.length === 0 || values.some((value) => typeof value !== 'string')) {
        return refuse(path, 'an enum that is not a list of strings');
      }
      return values.map((value) => quote(value as string)).join(' | ');
    }
    case 'integer':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return `readonly ${wrap(schemaType(schema.items, `${path}.items`, depth))}[]`;
    case 'object':
      return objectType(schema, path, depth);
    default:
      return refuse(path, `the type "${type}"`);
  }
}

/** A union or nullable type inside an array needs parentheses. */
function wrap(type: string): string {
  return type.includes(' | ') ? `(${type})` : type;
}

function objectType(schema: JsonObject, path: string, depth: number): string {
  const properties = schema.properties ?? {};
  if (!isObject(properties)) return refuse(path, '"properties" that is not an object');
  const required = schema.required ?? [];
  if (!Array.isArray(required) || required.some((name) => typeof name !== 'string' || !(name in properties))) {
    return refuse(path, '"required" naming a property that is not there');
  }
  const names = Object.keys(properties);
  if (names.length === 0) return 'Record<string, never>';
  const lines = names.map((name) => {
    const optional = required.includes(name) ? '' : '?';
    const type = schemaType(properties[name], `${path}.properties.${name}`, depth + 1);
    return `${pad(depth + 1)}readonly ${key(name)}${optional}: ${type};`;
  });
  return `{\n${lines.join('\n')}\n${pad(depth)}}`;
}

function jsonContent(content: Json | undefined, path: string): Json | undefined {
  if (content === undefined) return undefined;
  if (!isObject(content)) return refuse(path, 'content that is not an object');
  const types = Object.keys(content);
  if (types.length !== 1 || types[0] !== 'application/json') return refuse(path, `the media types ${types.join(', ')}`);
  const media = content['application/json'];
  if (!isObject(media) || Object.keys(media).some((name) => name !== 'schema')) {
    return refuse(`${path}.application/json`, 'a media type other than one schema');
  }
  return media.schema;
}

function operationType(operation: JsonObject, path: string): string {
  const lines: string[] = [];
  const parameters = operation.parameters ?? [];
  if (!Array.isArray(parameters)) return refuse(`${path}.parameters`, 'parameters that are not a list');
  const params = parameters.map((parameter, index) => {
    const at = `${path}.parameters[${index}]`;
    if (!isObject(parameter) || parameter.in !== 'path' || parameter.required !== true) {
      return refuse(at, 'a parameter that is not a required path parameter');
    }
    if (typeof parameter.name !== 'string') return refuse(at, 'a parameter without a name');
    return `${pad(3)}readonly ${key(parameter.name)}: ${schemaType(parameter.schema, `${at}.schema`, 3)};`;
  });
  if (params.length > 0) lines.push(`${pad(2)}readonly params: {\n${params.join('\n')}\n${pad(2)}};`);
  if (operation.requestBody !== undefined) {
    const body = operation.requestBody;
    if (!isObject(body) || body.required !== true) return refuse(`${path}.requestBody`, 'an optional request body');
    const schema = jsonContent(body.content, `${path}.requestBody.content`);
    lines.push(`${pad(2)}readonly body: ${schemaType(schema, `${path}.requestBody`, 2)};`);
  }
  const responses = operation.responses;
  if (!isObject(responses)) return refuse(`${path}.responses`, 'responses that are not an object');
  const answers = Object.keys(responses).map((status) => {
    const at = `${path}.responses.${status}`;
    if (!/^[1-5][0-9][0-9]$/.test(status)) return refuse(at, 'a status that is not a number');
    const response = responses[status];
    if (!isObject(response)) return refuse(at, 'a response that is not an object');
    const schema = jsonContent(response.content, `${at}.content`);
    const type = schema === undefined ? 'undefined' : schemaType(schema, at, 3);
    return `${pad(3)}readonly ${status}: ${type};`;
  });
  lines.push(`${pad(2)}readonly responses: {\n${answers.join('\n')}\n${pad(2)}};`);
  return `{\n${lines.join('\n')}\n${pad(1)}}`;
}

/** The generated module, as text. Throws `UnsupportedSchemaError` for anything outside the subset. */
export function generateTypes(document: unknown): string {
  const doc = document as Json;
  if (!isObject(doc) || typeof doc.openapi !== 'string' || !doc.openapi.startsWith('3.1.')) {
    return refuse('openapi', 'a document that is not OpenAPI 3.1');
  }
  const components = doc.components ?? {};
  const schemas = isObject(components) ? (components.schemas ?? {}) : undefined;
  if (!isObject(schemas)) return refuse('components.schemas', 'schemas that are not an object');
  const paths = doc.paths;
  if (!isObject(paths)) return refuse('paths', 'paths that are not an object');

  const schemaLines = Object.keys(schemas)
    .sort()
    .map((name) => {
      if (!IDENTIFIER.test(name)) refuse(`components.schemas.${name}`, 'a schema name that is not an identifier');
      return `  readonly ${name}: ${schemaType(schemas[name], `components.schemas.${name}`, 1)};`;
    });
  const operationLines: string[] = [];
  for (const route of Object.keys(paths).sort()) {
    const item = paths[route];
    if (!isObject(item)) return refuse(`paths.${route}`, 'a path item that is not an object');
    for (const name of Object.keys(item)) {
      if (!(METHODS as readonly string[]).includes(name)) refuse(`paths.${route}.${name}`, 'a path-level keyword');
    }
    for (const method of METHODS) {
      const operation = item[method];
      if (operation === undefined) continue;
      if (!isObject(operation)) return refuse(`paths.${route}.${method}`, 'an operation that is not an object');
      const name = `${method.toUpperCase()} ${route}`;
      operationLines.push(`  readonly ${quote(name)}: ${operationType(operation, `paths.${route}.${method}`)};`);
    }
  }
  return [
    '// Generated from apps/api/openapi.json by scripts/generate.ts. Do not edit; regenerate with',
    '// `pnpm --filter @toheplay/api-client generate`. test/generated-file.test.ts fails while this file is stale.',
    '',
    '/** The schemas of `components.schemas`, by name. */',
    'export interface Schemas {',
    ...schemaLines,
    '}',
    '',
    '/** Every operation, as `<METHOD> <path>`: its path parameters, its JSON body and its answers by status. */',
    'export interface Operations {',
    ...operationLines,
    '}',
    '',
  ].join('\n');
}

/** The checked-in document's module, formatted as `biome check` expects it. */
export function generatedModule(): string {
  const text = generateTypes(JSON.parse(readFileSync(DOCUMENT_URL, 'utf8')));
  return execFileSync(fileURLToPath(BIOME), ['format', `--stdin-file-path=${fileURLToPath(GENERATED_URL)}`], {
    input: text,
    encoding: 'utf8',
  });
}
