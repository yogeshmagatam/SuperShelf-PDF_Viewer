// Applies pending database migrations and exits. Run before starting a new release.
import { initDb, closeDb, dbDriver } from '../db/client.js';

await initDb();
console.log(`Migrations applied (${dbDriver()}).`);
await closeDb();
