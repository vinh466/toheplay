// The databases of the worktrees' forms (packet dev-form, V2), side by side on the shared PostgreSQL. Each bears its
// worktree's folder as its comment, so that one whose folder is gone can go too, and two folders of one name part.
import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import pg from 'pg';
import { databaseOf } from './place.ts';

/** One there is, and whose; `null` for one without a comment, which nobody drops. */
export interface Kept {
  readonly name: string;
  readonly folder: string | null;
}

export function isGone(folder: string): boolean {
  try {
    statSync(folder);
    return false;
  } catch (error) {
    // What may not be looked at is there.
    return (error as NodeJS.ErrnoException).code === 'ENOENT';
  }
}

/** Which of these go, and the name for the form in `folder`: `name`, unless another folder has it. */
export function planOf(all: readonly Kept[], name: string, folder: string, gone = isGone) {
  const drop = all.filter(
    (one) => one.name.startsWith(databaseOf('')) && one.folder?.startsWith('/') && gone(one.folder),
  );
  const holder = all.find((one) => one.name === databaseOf(name) && !drop.includes(one))?.folder ?? folder;
  const suffix = holder === folder ? '' : `-${createHash('sha256').update(folder).digest('hex').slice(0, 6)}`;
  return { drop: drop.map((one) => one.name), name: `${name}${suffix}` };
}

/** Sees to it that the form in `folder` has its database, an empty one if `isNew`. Says the form's name. */
export async function takeDatabase(url: string, wanted: string, folder: string, isNew: boolean): Promise<string> {
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  try {
    const { rows } = await admin.query<Kept>(
      `select datname as name, shobj_description(oid, 'pg_database') as folder from pg_database`,
    );
    const { drop, name } = planOf(rows, wanted, folder);
    const own = databaseOf(name);
    // The names are this tool's own (place.ts): letters, digits and `_`.
    for (const one of isNew ? [...drop, own] : drop) await admin.query(`drop database if exists ${one} with (force)`);
    if (isNew || !rows.some((one) => one.name === own)) await admin.query(`create database ${own}`);
    await admin.query(`comment on database ${own} is ${pg.escapeLiteral(folder)}`);
    return name;
  } finally {
    await admin.end();
  }
}
