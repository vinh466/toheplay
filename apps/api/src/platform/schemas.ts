// Schema names (ADR-0011). Every schema the rebuild creates is `tohe_<name>`, so it never meets one of v1's in the
// database both share, `public` included. The one way to name a schema: the migration runner, the outbox and each
// module's `db.ts` call it, so a new module cannot forget the prefix.
export const SCHEMA_PREFIX = 'tohe_';

// A module or platform part's name: lower-case letters, digits and `_`, starting with a letter.
const NAME = /^[a-z][a-z0-9_]*$/;
// PostgreSQL keeps 63 bytes of an identifier (NAMEDATALEN - 1) and silently cuts a longer one.
const MAX_SCHEMA_LENGTH = 63;

// The schema of `name`: `schemaName('identity')` is `tohe_identity`. Throws on a name that is not one.
export function schemaName(name: string): string {
  if (!NAME.test(name)) throw new Error(`schema: "${name}" is not a module name (${NAME.source})`);
  const schema = `${SCHEMA_PREFIX}${name}`;
  if (schema.length > MAX_SCHEMA_LENGTH) throw new Error(`schema: "${schema}" is over ${MAX_SCHEMA_LENGTH} characters`);
  return schema;
}
