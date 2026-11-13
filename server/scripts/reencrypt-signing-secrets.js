// Re-encrypts every stored organization signing secret with the CURRENT platform key
// (SUPERSHELF_SECRET_KEY). Run it after rotating SUPERSHELF_SECRET_KEY, while
// SUPERSHELF_SECRET_KEY_PREVIOUS still holds the old key, and before removing that variable.
// Safe to run more than once. Exits non-zero if any secret cannot be read, so nothing is lost silently.
import { eq } from 'drizzle-orm';
import { initDb, closeDb, db, dbDriver } from '../db/client.js';
import { orgSigningSecrets } from '../db/schema.js';
import { decryptSecret, encryptSecret } from '../services/signingSecrets.js';

let failed = 0;
try {
  await initDb({ migrate: false });
  const rows = await db.select().from(orgSigningSecrets);
  for (const row of rows) {
    try {
      const secretEnc = encryptSecret(decryptSecret(row.secretEnc));
      await db.update(orgSigningSecrets).set({ secretEnc }).where(eq(orgSigningSecrets.id, row.id));
    } catch (err) {
      failed += 1;
      console.error(`Could not re-encrypt ${row.id} (organization ${row.orgId}): ${err.message}`);
    }
  }
  console.log(`Re-encrypted ${rows.length - failed} of ${rows.length} signing secrets (${dbDriver()}).`);
  await closeDb();
} catch (err) {
  console.error('Re-encryption failed:', err);
  process.exit(1);
}
if (failed) process.exit(1);
