import crypto from 'crypto';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { apiKeys } from '../db/schema.js';
import { newId, sha256 } from '../db/ids.js';

const PREFIX_LENGTH = 16;

/** What an API key may do. Keys created before scopes existed get all of them. */
export const API_KEY_SCOPES = Object.freeze(['documents:read', 'tokens:create']);

/** What each scope allows, for the dashboard. */
export const API_KEY_SCOPE_INFO = Object.freeze([
  {
    id: 'documents:read',
    label: 'Read documents',
    description: "List the organization's documents and read their details (GET /documents)."
  },
  {
    id: 'tokens:create',
    label: 'Create viewing tokens',
    description: 'Sign short-lived tokens that let a reader open a document (POST /tokens/generate).'
  }
]);

function publicShape(row) {
  return {
    id: row.id,
    name: row.name,
    keyPreview: `${row.keyPrefix}…`,
    scopes: row.scopes,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt
  };
}

export async function listApiKeys(orgId) {
  const rows = await db.select().from(apiKeys).where(eq(apiKeys.orgId, orgId)).orderBy(asc(apiKeys.createdAt));
  return rows.map(publicShape);
}

/** Creates a key and returns it in full. This is the only time the plaintext exists. */
export async function createApiKey(orgId, name, scopes = API_KEY_SCOPES) {
  const key = 'ss_live_' + crypto.randomBytes(24).toString('hex');
  return insertApiKey({ orgId, name, key, scopes: [...scopes] });
}

/** Stores an existing plaintext key (used when importing legacy data). */
export async function insertApiKey({ id = newId('key'), orgId, name, key, scopes = [...API_KEY_SCOPES], createdAt }) {
  const [row] = await db
    .insert(apiKeys)
    .values({
      id,
      orgId,
      name,
      scopes,
      keyPrefix: key.slice(0, PREFIX_LENGTH),
      keyHash: sha256(key),
      ...(createdAt ? { createdAt: new Date(createdAt) } : {})
    })
    .returning();
  return { ...publicShape(row), key };
}

/**
 * Changes a key's name or permissions. Only dashboard administrators call this: an API key cannot
 * reach it, so a client can never widen its own access. Returns the key, or null if not found.
 */
export async function updateApiKey(orgId, id, { name, scopes }) {
  const patch = {};
  if (name !== undefined) patch.name = name;
  if (scopes !== undefined) patch.scopes = [...scopes];
  const [row] = await db
    .update(apiKeys)
    .set(patch)
    .where(and(eq(apiKeys.orgId, orgId), eq(apiKeys.id, id)))
    .returning();
  return row ? publicShape(row) : null;
}

export async function getApiKey(orgId, id) {
  const [row] = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.orgId, orgId), eq(apiKeys.id, id)));
  return row ? publicShape(row) : null;
}

export async function revokeApiKey(orgId, id) {
  const deleted = await db
    .delete(apiKeys)
    .where(and(eq(apiKeys.orgId, orgId), eq(apiKeys.id, id)))
    .returning({ id: apiKeys.id });
  return deleted.length > 0;
}

/** Resolves a plaintext key to { id, orgId, name, scopes }, or null. Records last use (at most once a minute). */
export async function findApiKey(key) {
  if (typeof key !== 'string' || !key.startsWith('ss_live_') || key.length > 200) return null;
  const [row] = await db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.keyHash, sha256(key)));
  if (!row) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.id));
  }
  return { id: row.id, orgId: row.orgId, name: row.name, scopes: row.scopes };
}
