import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';
import { newId } from '../db/ids.js';

export async function getUserByEmail(email) {
  if (!email) return null;
  const [u] = await db
    .select()
    .from(users)
    .where(eq(users.email, String(email).trim().toLowerCase()));
  return u || null;
}

export async function getUserById(id) {
  if (!id) return null;
  const [u] = await db.select().from(users).where(eq(users.id, id));
  return u || null;
}

export async function createUser({
  id = newId('usr'),
  email,
  name = '',
  avatar = null,
  passwordHash = null,
  provider = 'password'
}) {
  const [u] = await db
    .insert(users)
    .values({
      id,
      email: email.trim().toLowerCase(),
      name,
      avatar,
      passwordHash,
      provider
    })
    .returning();
  return u;
}

export async function updateUser(id, patch) {
  const allowed = {};
  for (const k of ['name', 'avatar', 'passwordHash', 'provider', 'disabled']) {
    if (patch[k] !== undefined) allowed[k] = patch[k];
  }
  if (!Object.keys(allowed).length) return getUserById(id);
  const [u] = await db.update(users).set(allowed).where(eq(users.id, id)).returning();
  return u || null;
}
