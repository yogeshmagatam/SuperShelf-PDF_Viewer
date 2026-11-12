import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { orgSigningSecrets } from '../db/schema.js';
import { newId } from '../db/ids.js';

/** Retired secrets kept (newest first) so tokens signed just before a rotation keep working. */
export const MAX_RETIRED = 2;

export function publicShape(row) {
  return {
    id: row.id,
    keyPreview: `${row.keyPrefix}…`,
    status: row.status,
    createdAt: row.createdAt,
    retiredAt: row.retiredAt
  };
}

/** All of an organization's secrets, oldest first (rows include the encrypted value). */
export async function listRows(orgId) {
  return db
    .select()
    .from(orgSigningSecrets)
    .where(eq(orgSigningSecrets.orgId, orgId))
    .orderBy(asc(orgSigningSecrets.createdAt));
}

/**
 * Makes `secretEnc` the organization's active secret. The previous active one is retired (it
 * keeps verifying tokens already issued), and retired ones beyond MAX_RETIRED are deleted.
 */
export async function rotate(orgId, { keyPrefix, secretEnc }) {
  return db.transaction(async tx => {
    await tx
      .update(orgSigningSecrets)
      .set({ status: 'retired', retiredAt: new Date() })
      .where(and(eq(orgSigningSecrets.orgId, orgId), eq(orgSigningSecrets.status, 'active')));

    const [row] = await tx
      .insert(orgSigningSecrets)
      .values({ id: newId('sig'), orgId, keyPrefix, secretEnc, status: 'active' })
      .returning();

    const retired = await tx
      .select({ id: orgSigningSecrets.id })
      .from(orgSigningSecrets)
      .where(and(eq(orgSigningSecrets.orgId, orgId), eq(orgSigningSecrets.status, 'retired')))
      .orderBy(desc(orgSigningSecrets.retiredAt), desc(orgSigningSecrets.createdAt));
    for (const old of retired.slice(MAX_RETIRED)) {
      await tx.delete(orgSigningSecrets).where(eq(orgSigningSecrets.id, old.id));
    }
    return row;
  });
}

export async function revoke(orgId, id) {
  const deleted = await db
    .delete(orgSigningSecrets)
    .where(and(eq(orgSigningSecrets.orgId, orgId), eq(orgSigningSecrets.id, id)))
    .returning({ id: orgSigningSecrets.id });
  return deleted.length > 0;
}
