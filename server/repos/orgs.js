import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { organizations, memberships, users } from '../db/schema.js';
import { newId } from '../db/ids.js';

export const ORG_ROLES = Object.freeze(['admin', 'member']);

export async function createOrg(name, id = newId('org')) {
  const [org] = await db.insert(organizations).values({ id, name }).returning();
  return org;
}

/** The oldest organization: where bootstrap admins and domain sign-ups land. */
export async function getDefaultOrg() {
  const [org] = await db
    .select()
    .from(organizations)
    .orderBy(asc(organizations.createdAt), asc(organizations.id))
    .limit(1);
  return org || null;
}

export async function getOrg(id) {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, id));
  return org || null;
}

export async function getMembership(orgId, userId) {
  const [m] = await db
    .select()
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId)));
  return m || null;
}

/** All organizations a user belongs to, oldest membership first. */
export async function listMembershipsForUser(userId) {
  return db
    .select({ orgId: memberships.orgId, role: memberships.role, orgName: organizations.name })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.orgId))
    .where(eq(memberships.userId, userId))
    .orderBy(asc(memberships.createdAt));
}

export async function setMembership(orgId, userId, role) {
  if (!ORG_ROLES.includes(role)) throw new Error(`Invalid role: ${role}`);
  await db
    .insert(memberships)
    .values({ orgId, userId, role })
    .onConflictDoUpdate({ target: [memberships.orgId, memberships.userId], set: { role } });
}

export async function removeMembership(orgId, userId) {
  const rows = await db
    .delete(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId)))
    .returning({ userId: memberships.userId });
  return rows.length > 0;
}

export async function listMembers(orgId) {
  return db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: memberships.role,
      disabled: users.disabled
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.orgId, orgId))
    .orderBy(asc(users.email));
}
