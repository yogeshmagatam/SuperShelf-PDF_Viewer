import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { documents, documentTexts } from '../db/schema.js';

const EDITABLE = ['title', 'isPublic', 'theme', 'accentColor', 'settings', 'status', 'numPages'];

export async function listDocuments(orgId) {
  return db.select().from(documents).where(eq(documents.orgId, orgId)).orderBy(desc(documents.createdAt));
}

/** A document inside an organization (dashboard and API key callers). */
export async function getDocument(orgId, id) {
  const [doc] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.orgId, orgId), eq(documents.id, id)));
  return doc || null;
}

/** A document by id alone, for viewer requests authorised by a viewing token. */
export async function getDocumentById(id) {
  if (typeof id !== 'string' || id.length > 100) return null;
  const [doc] = await db.select().from(documents).where(eq(documents.id, id));
  return doc || null;
}

export async function createDocument(values) {
  const [doc] = await db
    .insert(documents)
    .values({
      ...values,
      ...(values.createdAt ? { createdAt: new Date(values.createdAt) } : {})
    })
    .returning();
  return doc;
}

export async function updateDocument(orgId, id, patch) {
  const set = { updatedAt: new Date() };
  for (const k of EDITABLE) if (patch[k] !== undefined) set[k] = patch[k];
  const [doc] = await db
    .update(documents)
    .set(set)
    .where(and(eq(documents.orgId, orgId), eq(documents.id, id)))
    .returning();
  return doc || null;
}

export async function deleteDocument(orgId, id) {
  const [doc] = await db
    .delete(documents)
    .where(and(eq(documents.orgId, orgId), eq(documents.id, id)))
    .returning();
  return doc || null;
}

/** Atomic counter updates: no read-modify-write races between requests or instances. */
export async function incrementViewCount(id) {
  await db
    .update(documents)
    .set({ viewCount: sql`${documents.viewCount} + 1` })
    .where(eq(documents.id, id));
}

export async function incrementLeadCount(id) {
  await db
    .update(documents)
    .set({ leadCount: sql`${documents.leadCount} + 1` })
    .where(eq(documents.id, id));
}

export async function saveDocumentText(documentId, { text, pages }) {
  await db
    .insert(documentTexts)
    .values({ documentId, text, pages })
    .onConflictDoUpdate({ target: documentTexts.documentId, set: { text, pages, extractedAt: new Date() } });
}

export async function getDocumentText(documentId) {
  const [row] = await db.select().from(documentTexts).where(eq(documentTexts.documentId, documentId));
  return row || null;
}
