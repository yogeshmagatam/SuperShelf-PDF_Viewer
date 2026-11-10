import crypto from 'crypto';
import { config } from '../config.js';
import { db } from './db.js';
import { PasswordHasher } from './passwordHasher.js';

// Credentials that were published in the repository and must never work again.
const COMPROMISED_API_KEY_IDS = new Set(['key_live_default_demo_supershelf']);
const COMPROMISED_PASSWORDS = ['supershelf2026'];

/**
 * Startup tasks: retire credentials that were committed to git, normalise roles,
 * and create (or update) the bootstrap administrator from ADMIN_EMAIL / ADMIN_PASSWORD.
 */
export async function bootstrap({ log = console } = {}) {
  const data = db.read();
  let changed = false;

  // 1. Revoke API keys that shipped in the repository.
  const before = (data.apiKeys || []).length;
  data.apiKeys = (data.apiKeys || []).filter(k => !COMPROMISED_API_KEY_IDS.has(k.id));
  if (data.apiKeys.length !== before) {
    log.warn('[security] Revoked the default demo API key that was published in the repository. Create a new key in the dashboard.');
    changed = true;
  }

  // 2. The HMAC secret now comes only from SUPERSHELF_SECRET_KEY.
  if (data.settings?.secretKey) {
    delete data.settings.secretKey;
    changed = true;
  }

  data.users = data.users || [];
  data.sessions = data.sessions || [];

  // 3. Roles are stored, not derived from email. Anything unknown becomes a plain user.
  for (const user of data.users) {
    if (user.role !== 'admin' && user.role !== 'user') {
      user.role = 'user';
      changed = true;
    }
  }

  // 4. Disable passwords that are plaintext or publicly known.
  for (const user of data.users) {
    if (!user.passwordHash) continue;
    let compromised = !user.passwordHash.includes(':');
    for (const pw of COMPROMISED_PASSWORDS) {
      if (!compromised && await PasswordHasher.verify(pw, user.passwordHash)) compromised = true;
    }
    if (compromised) {
      delete user.passwordHash;
      log.warn(`[security] Disabled a known or plaintext password for ${user.email}. Set ADMIN_PASSWORD or sign in with Google.`);
      changed = true;
    }
  }

  // 5. Bootstrap administrator.
  if (config.adminEmail && config.adminPassword) {
    let admin = data.users.find(u => u.email.toLowerCase() === config.adminEmail);
    const alreadyValid = admin?.passwordHash && await PasswordHasher.verify(config.adminPassword, admin.passwordHash);
    if (!admin) {
      admin = {
        id: 'usr_' + crypto.randomBytes(8).toString('hex'),
        name: 'Administrator',
        email: config.adminEmail,
        role: 'admin',
        provider: 'password',
        createdAt: new Date().toISOString()
      };
      data.users.push(admin);
      log.info(`[bootstrap] Created administrator ${config.adminEmail}.`);
    }
    if (admin.role !== 'admin') {
      admin.role = 'admin';
      changed = true;
    }
    if (!alreadyValid) {
      admin.passwordHash = await PasswordHasher.hash(config.adminPassword);
      // A changed password ends every existing session of that account.
      data.sessions = data.sessions.filter(s => s.userId !== admin.id);
      changed = true;
    }
  }

  if (!data.users.some(u => u.role === 'admin')) {
    log.warn('[bootstrap] No administrator exists. Set ADMIN_EMAIL and ADMIN_PASSWORD in server/.env.');
  }

  if (changed) db.write(data);
}
