import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { leads } from '../db/schema.js';
import { newId } from '../db/ids.js';

export async function createLead(values) {
  const [lead] = await db
    .insert(leads)
    .values({
      id: values.id || newId('lead'),
      ...values,
      ...(values.createdAt ? { createdAt: new Date(values.createdAt) } : {})
    })
    .returning();
  return lead;
}

/** Erasure of one lead (right to erasure). Returns how many rows were removed. */
export async function deleteLead(orgId, id) {
  const rows = await db
    .delete(leads)
    .where(and(eq(leads.orgId, orgId), eq(leads.id, id)))
    .returning({ id: leads.id });
  return rows.length;
}

/** Erasure of everything one person submitted to the organization, across documents. */
export async function deleteLeadsByEmail(orgId, email) {
  const rows = await db
    .delete(leads)
    .where(and(eq(leads.orgId, orgId), eq(leads.email, email.trim().toLowerCase())))
    .returning({ id: leads.id });
  return rows.length;
}

export async function listLeads(orgId, documentId = null) {
  const where = documentId ? and(eq(leads.orgId, orgId), eq(leads.documentId, documentId)) : eq(leads.orgId, orgId);
  return db.select().from(leads).where(where).orderBy(desc(leads.createdAt)).limit(10000);
}
