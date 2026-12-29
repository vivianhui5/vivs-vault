// Postgres in production (DATABASE_URL), an embedded Postgres file in ./data/ for local
// development. Same SQL either way. All queries are parameterized.
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { env } from './env';

type Row = Record<string, unknown>;
export interface Q {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Q {
  tx<T>(fn: (q: Q) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

// numeric comes back as a string by default; amounts are small enough for a JS number.
pg.types.setTypeParser(1700, (v) => Number(v));
pg.types.setTypeParser(1082, (v) => v); // date -> 'YYYY-MM-DD'

async function postgres(url: string): Promise<Db> {
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  const run = async <T>(c: pg.Pool | pg.PoolClient, sql: string, params?: unknown[]) => (await c.query(sql, params as unknown[])).rows as T[];
  return {
    query: (sql, params) => run(pool, sql, params),
    exec: async (sql) => { await pool.query(sql); },
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const out = await fn({ query: (sql, params) => run(c, sql, params) });
        await c.query('commit');
        return out;
      } catch (e) {
        await c.query('rollback');
        throw e;
      } finally {
        c.release();
      }
    },
    close: () => pool.end(),
  };
}

async function embedded(): Promise<Db> {
  const { PGlite, types } = await import('@electric-sql/pglite');
  mkdirSync('data', { recursive: true });
  const parsers = { [types.NUMERIC]: (v: string) => Number(v), [types.DATE]: (v: string) => v };
  const lite = await PGlite.create('./data/pglite', { parsers });
  return {
    query: async (sql, params) => (await lite.query(sql, params)).rows as never,
    exec: async (sql) => { await lite.exec(sql); },
    tx: (fn) => lite.transaction((t) => fn({ query: async (sql, params) => (await t.query(sql, params)).rows as never })),
    close: () => lite.close(),
  };
}

export async function openDb(): Promise<Db> {
  const db = env.databaseUrl ? await postgres(env.databaseUrl) : await embedded();
  await migrate(db);
  return db;
}

async function migrate(db: Db) {
  await db.exec('create table if not exists schema_migrations (name text primary key, at timestamptz not null default now())');
  const done = new Set((await db.query<{ name: string }>('select name from schema_migrations')).map((r) => r.name));
  const dir = join(fileURLToPath(new URL('.', import.meta.url)), 'migrations');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    const sql = readFileSync(join(dir, f), 'utf8');
    await db.tx(async (q) => {
      for (const stmt of sql.split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)) await q.query(stmt);
      await q.query('insert into schema_migrations (name) values ($1)', [f]);
    });
    console.log(`migrated ${f}`);
  }
}
