import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { documents, memberships } from '../db/schema.js';

/** What an organization currently uses, for plan limits and the billing page. */
export async function orgUsage(orgId) {
  const [d] = await db
    .select({
      documents: sql`count(*)::int`,
      storageBytes: sql`coalesce(sum(${documents.fileSize}), 0)::float8`
    })
    .from(documents)
    .where(eq(documents.orgId, orgId));
  const [m] = await db
    .select({ members: sql`count(*)::int` })
    .from(memberships)
    .where(eq(memberships.orgId, orgId));
  return { documents: d.documents, storageBytes: Number(d.storageBytes), members: m.members };
}
