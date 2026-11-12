import fs from 'fs';
import path from 'path';
import { eq } from 'drizzle-orm';
import { config } from '../config.js';
import { db } from '../db/client.js';
import { memberships, organizations } from '../db/schema.js';
import { DATA_DIR } from './paths.js';
import { PasswordHasher } from './passwordHasher.js';
import { importLegacyJson } from './legacyImport.js';
import * as orgsRepo from '../repos/orgs.js';
import * as usersRepo from '../repos/users.js';
import { deleteSessionsForUser } from '../repos/sessions.js';

/**
 * Startup tasks:
 *  1. On an empty database, import a Phase 1 db.json if one exists (then rename it).
 *  2. Create or update the bootstrap administrator from ADMIN_EMAIL / ADMIN_PASSWORD.
 */
export async function bootstrap({ log = console } = {}) {
  const [anyOrg] = await db.select({ id: organizations.id }).from(organizations).limit(1);
  const legacyPath = path.join(DATA_DIR, 'db.json');

  if (!anyOrg && fs.existsSync(legacyPath)) {
    log.info(`[bootstrap] Importing existing data from ${legacyPath} ...`);
    const result = await importLegacyJson(legacyPath, { orgName: config.defaultOrgName, log });
    const archived = `${legacyPath}.imported-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    fs.renameSync(legacyPath, archived);
    log.info(`[bootstrap] Imported ${JSON.stringify(result)}. The JSON file was kept as ${path.basename(archived)}.`);
  }

  if (config.adminEmail && config.adminPassword) {
    let org = await orgsRepo.getDefaultOrg();
    if (!org) org = await orgsRepo.createOrg(config.defaultOrgName, undefined, { plan: 'internal' });

    let admin = await usersRepo.getUserByEmail(config.adminEmail);
    if (!admin) {
      admin = await usersRepo.createUser({
        email: config.adminEmail,
        name: 'Administrator',
        passwordHash: await PasswordHasher.hash(config.adminPassword),
        provider: 'password'
      });
      log.info(`[bootstrap] Created administrator ${config.adminEmail}.`);
    } else if (!admin.passwordHash || !(await PasswordHasher.verify(config.adminPassword, admin.passwordHash))) {
      await usersRepo.updateUser(admin.id, {
        passwordHash: await PasswordHasher.hash(config.adminPassword),
        disabled: false
      });
      // A changed password ends every existing session of that account.
      await deleteSessionsForUser(admin.id);
      log.info(`[bootstrap] Updated the password of ${config.adminEmail} from ADMIN_PASSWORD.`);
    }
    await orgsRepo.setMembership(org.id, admin.id, 'admin');
  }

  const [anyAdmin] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(eq(memberships.role, 'admin'))
    .limit(1);
  if (!anyAdmin) {
    log.warn('[bootstrap] No administrator exists. Set ADMIN_EMAIL and ADMIN_PASSWORD in server/.env.');
  }
}
