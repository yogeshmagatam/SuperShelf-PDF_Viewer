import { and, desc, eq, lt } from 'drizzle-orm';
import { db } from '../db/client.js';
import { auditLog } from '../db/schema.js';

export async function insertAudit(entry) {
  await db.insert(auditLog).values(entry);
}

/** Newest first. Pass the last id seen as `before` to page backwards. */
export async function listAudit(orgId, { limit = 50, before = null } = {}) {
  const where = before ? and(eq(auditLog.orgId, orgId), lt(auditLog.id, before)) : eq(auditLog.orgId, orgId);
  return db
    .select()
    .from(auditLog)
    .where(where)
    .orderBy(desc(auditLog.id))
    .limit(Math.min(Math.max(limit, 1), 200));
}
