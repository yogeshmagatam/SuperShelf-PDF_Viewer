// Imports a Phase 1 JSON database into Postgres: node scripts/import-json.js [path/to/db.json] [--org <orgId>]
import path from 'path';
import { initDb, closeDb } from '../db/client.js';
import { importLegacyJson } from '../services/legacyImport.js';
import { drain } from '../jobs/queue.js';
import '../jobs/handlers.js';
import { DATA_DIR } from '../services/paths.js';

const args = process.argv.slice(2);
const orgFlag = args.indexOf('--org');
const orgId = orgFlag >= 0 ? args[orgFlag + 1] : null;
const file = args.find((a, i) => !a.startsWith('--') && i !== orgFlag + 1) || path.join(DATA_DIR, 'db.json');

await initDb();
const result = await importLegacyJson(path.resolve(file), { orgId });
console.log('Imported:', result);
const processed = await drain();
console.log(`Processed ${processed} background job(s).`);
await closeDb();
