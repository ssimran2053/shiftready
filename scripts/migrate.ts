// pnpm db:migrate — ticket L1.1 (N036)
// Applies db/migrations/*.sql in name order, one transaction per file, and records each file
// in schema_migrations so re-runs are a no-op. Plain SQL via `postgres`; no ORM.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';

export const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '..', 'db', 'migrations');

type Sql = ReturnType<typeof postgres>;

/** Loads .env.local into process.env without overriding variables already set. */
export function loadLocalEnv(root = path.resolve(import.meta.dirname, '..')): void {
  const file = path.join(root, '.env.local');
  if (existsSync(file)) process.loadEnvFile(file);
}

export function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Add it to .env.local (see .env.example).');
  return url;
}

export function listMigrations(dir = MIGRATIONS_DIR): string[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

/** Applies pending migrations. Returns the file names applied in this run. */
export async function migrate(sql: Sql, dir = MIGRATIONS_DIR): Promise<string[]> {
  await sql`
    create table if not exists schema_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )`;
  const done = new Set((await sql<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name));
  const applied: string[] = [];
  for (const name of listMigrations(dir)) {
    if (done.has(name)) continue;
    const text = readFileSync(path.join(dir, name), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(text);
      await tx.unsafe('insert into schema_migrations (name) values ($1)', [name]);
    });
    applied.push(name);
  }
  return applied;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  loadLocalEnv();
  const sql = postgres(requireDatabaseUrl(), { onnotice: () => {}, max: 1 });
  try {
    const applied = await migrate(sql);
    console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'No pending migrations.');
  } catch (err) {
    console.error('Migration failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
