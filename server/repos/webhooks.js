import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { webhooks, webhookDeliveries } from '../db/schema.js';
import { newId } from '../db/ids.js';

export async function createWebhook({ orgId, url, events, secret }) {
  const [row] = await db
    .insert(webhooks)
    .values({ id: newId('wh'), orgId, url, events, secret })
    .returning();
  return row;
}

export async function listWebhooks(orgId) {
  return db.select().from(webhooks).where(eq(webhooks.orgId, orgId)).orderBy(desc(webhooks.createdAt));
}

export async function getWebhook(orgId, id) {
  const [row] = await db
    .select()
    .from(webhooks)
    .where(and(eq(webhooks.orgId, orgId), eq(webhooks.id, id)));
  return row || null;
}

export async function getWebhookById(id) {
  const [row] = await db.select().from(webhooks).where(eq(webhooks.id, id));
  return row || null;
}

export async function updateWebhook(orgId, id, patch) {
  const set = {};
  for (const k of ['url', 'events', 'active']) if (patch[k] !== undefined) set[k] = patch[k];
  if (!Object.keys(set).length) return getWebhook(orgId, id);
  const [row] = await db
    .update(webhooks)
    .set(set)
    .where(and(eq(webhooks.orgId, orgId), eq(webhooks.id, id)))
    .returning();
  return row || null;
}

export async function deleteWebhook(orgId, id) {
  const rows = await db
    .delete(webhooks)
    .where(and(eq(webhooks.orgId, orgId), eq(webhooks.id, id)))
    .returning({ id: webhooks.id });
  return rows.length > 0;
}

export async function createDelivery({ webhookId, orgId, event, payload }) {
  const [row] = await db
    .insert(webhookDeliveries)
    .values({ id: newId('whd'), webhookId, orgId, event, payload })
    .returning();
  return row;
}

export async function getDelivery(id) {
  const [row] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.id, id));
  return row || null;
}

export async function updateDelivery(id, patch) {
  await db.update(webhookDeliveries).set(patch).where(eq(webhookDeliveries.id, id));
}

export async function listDeliveries(orgId, webhookId, limit = 50) {
  return db
    .select({
      id: webhookDeliveries.id,
      event: webhookDeliveries.event,
      status: webhookDeliveries.status,
      attempts: webhookDeliveries.attempts,
      responseStatus: webhookDeliveries.responseStatus,
      lastError: webhookDeliveries.lastError,
      createdAt: webhookDeliveries.createdAt,
      deliveredAt: webhookDeliveries.deliveredAt
    })
    .from(webhookDeliveries)
    .where(and(eq(webhookDeliveries.orgId, orgId), eq(webhookDeliveries.webhookId, webhookId)))
    .orderBy(desc(webhookDeliveries.createdAt))
    .limit(limit);
}
