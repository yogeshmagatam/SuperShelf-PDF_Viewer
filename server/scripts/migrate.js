// Applies pending database migrations and exits. Run as the release step before new
// instances start (production sets MIGRATE_ON_START=false). Exits non-zero on failure so the
// deploy stops and the previous release keeps serving traffic.
import { initDb, closeDb, dbDriver } from '../db/client.js';

try {
  await initDb({ migrate: true });
  console.log(`Migrations applied (${dbDriver()}).`);
  await closeDb();
} catch (err) {
  console.error('Migration failed:', err);
  process.exit(1);
}
