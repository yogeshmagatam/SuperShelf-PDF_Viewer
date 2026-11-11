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

export async function listLeads(orgId, documentId = null) {
  const where = documentId ? and(eq(leads.orgId, orgId), eq(leads.documentId, documentId)) : eq(leads.orgId, orgId);
  return db.select().from(leads).where(where).orderBy(desc(leads.createdAt)).limit(10000);
}
