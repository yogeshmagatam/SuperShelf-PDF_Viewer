import crypto from 'crypto';
import { config } from '../config.js';
import { TokenService } from './tokenService.js';
import { getDocumentById } from '../repos/documents.js';
import * as repo from '../repos/signingSecrets.js';
import { logger } from '../http/logger.js';

/**
 * Per-organization signing secrets for viewing tokens.
 *
 * - An organization with no secret of its own signs and verifies with the platform key
 *   (SUPERSHELF_SECRET_KEY), as before.
 * - Once it generates one, new tokens are signed with it. Tokens signed with the platform key
 *   before that stay valid until they expire (at most MAX_TTL_SECONDS), then only the
 *   organization's own secrets are accepted for its documents.
 * - A secret from one organization never verifies a token for another organization's document,
 *   because verification looks up the document's organization first.
 * - A stored secret that cannot be decrypted (SUPERSHELF_SECRET_KEY was replaced without keeping the
 *   old key in SUPERSHELF_SECRET_KEY_PREVIOUS) is ignored, not fatal: if no usable secret is left the
 *   organization falls back to the platform key, so integrations keep working, and the dashboard
 *   flags the unreadable secret so an administrator can replace it.
 */

const SECRET_PREFIX = 'ss_sec_';
const PREVIEW_LENGTH = SECRET_PREFIX.length + 4;

/** The platform keys, current first. */
function platformSecrets() {
  return [TokenService.getMasterSecret(), ...config.previousViewerTokenSecrets];
}

/** Encryption key for stored secrets, derived from a platform key so nothing else must be configured. */
function storageKey(platformSecret) {
  return Buffer.from(crypto.hkdfSync('sha256', platformSecret, 'supershelf', 'org-signing-secrets', 32));
}

export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', storageKey(TokenService.getMasterSecret()), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), ct].map(p => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

/** Decrypts with the current platform key, then earlier ones (during a platform key rotation). */
export function decryptSecret(stored) {
  const [version, iv, tag, ct] = String(stored).split('.');
  if (version !== 'v1' || !iv || !tag || !ct) throw new Error('Unreadable signing secret');
  for (const platformSecret of platformSecrets()) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', storageKey(platformSecret), Buffer.from(iv, 'base64url'));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]).toString('utf8');
    } catch {
      // wrong key: try the next one
    }
  }
  throw new Error('Signing secret cannot be decrypted with the configured platform keys');
}

/** Generates a new active secret. The plaintext is returned once and is not recoverable afterwards. */
export async function generateSecret(orgId) {
  const secret = SECRET_PREFIX + crypto.randomBytes(32).toString('hex');
  const row = await repo.rotate(orgId, {
    keyPrefix: secret.slice(0, PREVIEW_LENGTH),
    secretEnc: encryptSecret(secret)
  });
  return { ...repo.publicShape(row), secret };
}

export async function revokeSecret(orgId, id) {
  return repo.revoke(orgId, id);
}

export async function describe(orgId) {
  const rows = await repo.listRows(orgId);
  const secrets = rows.map(r => ({ row: r, readable: tryDecrypt(r, { quiet: true }) !== null }));
  const readable = secrets.filter(x => x.readable);
  const own = readable.length > 0;
  return {
    mode: own ? 'organization' : 'platform',
    secrets: secrets.map(x => ({ ...repo.publicShape(x.row), readable: x.readable })).reverse(),
    // How many stored secrets cannot be read with the current platform keys. They are ignored.
    unreadable: secrets.length - readable.length,
    // While this is in the future, tokens signed with the platform key before the switch still verify.
    platformKeyAcceptedUntil: own
      ? new Date(readable[0].row.createdAt.getTime() + TokenService.MAX_TTL_SECONDS * 1000).toISOString()
      : null
  };
}

/** Secrets already reported as unreadable, so the log says it once instead of on every request. */
const reportedUnreadable = new Set();

/** Decrypts one stored secret, or returns null (and says so once in the log) if it cannot be read. */
function tryDecrypt(row, { quiet = false } = {}) {
  try {
    return decryptSecret(row.secretEnc);
  } catch (err) {
    if (!quiet && !reportedUnreadable.has(row.id)) {
      reportedUnreadable.add(row.id);
      logger.warn(
        { secretId: row.id, orgId: row.orgId },
        'signing secret cannot be decrypted with the platform keys (was SUPERSHELF_SECRET_KEY replaced?); ignoring it'
      );
    }
    return null;
  }
}

/** What to sign with, and what may verify, for an organization. */
export async function keysForOrg(orgId) {
  const rows = orgId ? await repo.listRows(orgId) : [];
  const own = rows.map(r => ({ row: r, status: r.status, secret: tryDecrypt(r) })).filter(x => x.secret !== null); // unreadable secrets are ignored
  if (own.length === 0) {
    const platform = platformSecrets();
    return { signWith: platform[0], verifyWith: platform };
  }
  const active = own.find(x => x.status === 'active');
  const legacyOpen = Date.now() < own[0].row.createdAt.getTime() + TokenService.MAX_TTL_SECONDS * 1000;
  return {
    signWith: active ? active.secret : platformSecrets()[0],
    verifyWith: [...own.map(x => x.secret), ...(legacyOpen ? platformSecrets() : [])]
  };
}

/** Signs a viewing token for a document of this organization. */
export async function mintToken(orgId, options) {
  const { signWith } = await keysForOrg(orgId);
  return TokenService.generateToken(options, signWith);
}

/** Reads the document id from a token without trusting it, only to choose which keys to verify with. */
function peekDocumentId(token) {
  try {
    const payload = JSON.parse(Buffer.from(String(token).split('.')[0], 'base64url').toString('utf8'));
    return typeof payload.docId === 'string' ? payload.docId : null;
  } catch {
    return null;
  }
}

/** Verifies a viewing token against the keys of the organization that owns the document. */
export async function verifyForDocument(token, doc, expectedDocumentId = doc?.id) {
  const { verifyWith } = await keysForOrg(doc?.orgId);
  return TokenService.verifyToken(token, expectedDocumentId, verifyWith);
}

/** Like verifyForDocument, for callers that only have the token (and maybe a document id). */
export async function verifyViewerToken(token, expectedDocumentId = null) {
  const docId = expectedDocumentId || peekDocumentId(token);
  const doc = docId ? await getDocumentById(docId) : null;
  return verifyForDocument(token, doc, expectedDocumentId);
}
