import { and, eq, gt, lte } from 'drizzle-orm';
import { db } from '../db/client.js';
import { sessions, users, memberships } from '../db/schema.js';

export async function insertSession({ id, userId, orgId, expiresAt }) {
  await db.insert(sessions).values({ id, userId, orgId, expiresAt });
}

/**
 * Looks up a live session together with its user and the user's role in the
 * session's organization. Returns null if expired, the user is disabled, or the
 * membership no longer exists.
 */
export async function findLiveSession(id) {
  const [row] = await db
    .select({
      sessionId: sessions.id,
      orgId: sessions.orgId,
      expiresAt: sessions.expiresAt,
      userId: users.id,
      email: users.email,
      name: users.name,
      avatar: users.avatar,
      disabled: users.disabled,
      role: memberships.role
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(memberships, and(eq(memberships.userId, sessions.userId), eq(memberships.orgId, sessions.orgId)))
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, new Date())));
  if (!row || row.disabled) return null;
  return row;
}

export async function deleteSession(id) {
  await db.delete(sessions).where(eq(sessions.id, id));
}

export async function deleteSessionsForUser(userId) {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export async function purgeExpiredSessions() {
  await db.delete(sessions).where(lte(sessions.expiresAt, new Date()));
}
