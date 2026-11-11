/**
 * Creates server/.env with freshly generated secrets for local development.
 * Refuses to overwrite an existing file.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'server', '.env');
const example = path.join(root, 'server', '.env.example');

if (fs.existsSync(target)) {
  console.log('server/.env already exists; leaving it unchanged.');
  process.exit(0);
}

const secret = crypto.randomBytes(48).toString('base64url');
const adminPassword = crypto.randomBytes(12).toString('base64url');

const content = fs
  .readFileSync(example, 'utf-8')
  .replace(/^SUPERSHELF_SECRET_KEY=.*$/m, `SUPERSHELF_SECRET_KEY=${secret}`)
  .replace(/^ADMIN_PASSWORD=.*$/m, `ADMIN_PASSWORD=${adminPassword}`);

fs.writeFileSync(target, content, { encoding: 'utf-8', mode: 0o600 });
console.log('Created server/.env with a new SUPERSHELF_SECRET_KEY and a random ADMIN_PASSWORD.');
console.log('Set ADMIN_EMAIL in server/.env, then start the server. The admin password is in that file.');
