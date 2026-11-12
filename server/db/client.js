import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { config } from '../config.js';
import { DATA_DIR } from '../services/paths.js';
import * as schema from './schema.js';

const migrationsFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

/** The Drizzle database. Assigned by initDb(); import it as a live binding. */
export let db = null;
let closeFn = async () => {};
let driverName = null;

/**
 * Connects and applies pending migrations.
 * - DATABASE_URL set  -> Postgres via node-postgres (production)
 * - otherwise         -> embedded PGlite in PGLITE_DIR (default DATA_DIR/pglite),
 *                        or in memory when PGLITE_DIR=memory://
 */
export async function initDb({ migrate: runMigrations = config.migrateOnStart } = {}) {
  if (db) return db;
  const maybeMigrate = async migrate => {
    if (runMigrations) await migrate(db, { migrationsFolder });
  };

  if (config.databaseUrl) {
    const { default: pg } = await import('pg');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
    db = drizzle(pool, { schema });
    await maybeMigrate(migrate);
    if (!runMigrations) await assertNoPendingMigrations(pool);
    closeFn = () => pool.end();
    driverName = 'postgres';
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const { migrate } = await import('drizzle-orm/pglite/migrator');
    const dir = config.pgliteDir || path.join(DATA_DIR, 'pglite');
    if (dir !== 'memory://') fs.mkdirSync(dir, { recursive: true });
    const client = new PGlite(dir);
    db = drizzle(client, { schema });
    // PGlite is a single local process with nothing to race, so it always migrates.
    await migrate(db, { migrationsFolder });
    closeFn = () => client.close();
    driverName = dir === 'memory://' ? 'pglite (memory)' : 'pglite';
  }
  return db;
}

/**
 * When this process does not migrate, refuse to start against a database that is behind
 * the code: the release step (npm run db:migrate) was skipped or failed.
 */
async function assertNoPendingMigrations(pool) {
  const journal = JSON.parse(fs.readFileSync(path.join(migrationsFolder, 'meta', '_journal.json'), 'utf-8'));
  let applied = 0;
  try {
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations');
    applied = rows[0].n;
  } catch {
    applied = 0; // migrations table missing: nothing applied yet
  }
  const pending = journal.entries.length - applied;
  if (pending > 0) {
    await pool.end();
    db = null;
    throw new Error(
      `Database has ${pending} pending migration(s). Run "npm run db:migrate" (the release step) before starting, or set MIGRATE_ON_START=true.`
    );
  }
}

export function dbDriver() {
  return driverName;
}

export async function closeDb() {
  if (!db) return;
  await closeFn();
  db = null;
}
