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
export async function initDb() {
  if (db) return db;

  if (config.databaseUrl) {
    const { default: pg } = await import('pg');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
    db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder });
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
    await migrate(db, { migrationsFolder });
    closeFn = () => client.close();
    driverName = dir === 'memory://' ? 'pglite (memory)' : 'pglite';
  }
  return db;
}

export function dbDriver() {
  return driverName;
}

export async function closeDb() {
  if (!db) return;
  await closeFn();
  db = null;
}
