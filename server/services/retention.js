import { lt, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { analyticsEvents, apiKeyRequests, auditLog, leads, webhookDeliveries, billingEvents } from '../db/schema.js';
import { purgePresence } from '../repos/analytics.js';
import { config } from '../config.js';
import { logger } from '../http/logger.js';

const daysAgo = days => new Date(Date.now() - days * 86_400_000);

/**
 * Deletes data that has outlived its purpose (storage limitation under GDPR and the DPDP Act).
 * Limits come from config.retention; 0 means "keep". Returns how many rows each step removed.
 */
export async function purgeExpiredData() {
  const { analyticsDays, auditDays, leadDays, apiKeyLogDays } = config.retention;
  const removed = {};

  if (analyticsDays > 0) {
    const r = await db
      .delete(analyticsEvents)
      .where(lt(analyticsEvents.createdAt, daysAgo(analyticsDays)))
      .returning({ id: analyticsEvents.id });
    removed.analyticsEvents = r.length;
  }
  if (auditDays > 0) {
    const r = await db
      .delete(auditLog)
      .where(lt(auditLog.createdAt, daysAgo(auditDays)))
      .returning({ id: auditLog.id });
    removed.auditLog = r.length;
  }
  if (leadDays > 0) {
    const r = await db
      .delete(leads)
      .where(lt(leads.createdAt, daysAgo(leadDays)))
      .returning({ id: leads.id });
    removed.leads = r.length;
    if (r.length) await recountLeads();
  }
  if (apiKeyLogDays > 0) {
    const r = await db
      .delete(apiKeyRequests)
      .where(lt(apiKeyRequests.at, daysAgo(apiKeyLogDays)))
      .returning({ id: apiKeyRequests.id });
    removed.apiKeyRequests = r.length;
  }
  // "Reading right now" rows mean nothing once the reader has gone.
  removed.viewerPresence = await purgePresence(daysAgo(1));
  // Operational records: delivery attempts carry lead payloads, so they do not stay forever.
  const deliveries = await db
    .delete(webhookDeliveries)
    .where(lt(webhookDeliveries.createdAt, daysAgo(90)))
    .returning({ id: webhookDeliveries.id });
  removed.webhookDeliveries = deliveries.length;
  const events = await db
    .delete(billingEvents)
    .where(lt(billingEvents.receivedAt, daysAgo(400)))
    .returning({ id: billingEvents.id });
  removed.billingEvents = events.length;

  logger.info({ removed }, 'retention purge done');
  return removed;
}

/** Keeps documents.lead_count in step after leads were deleted. */
export async function recountLeads(orgId = null) {
  await db.execute(sql`
    UPDATE documents d SET lead_count = (SELECT count(*)::int FROM leads l WHERE l.document_id = d.id)
    ${orgId ? sql`WHERE d.org_id = ${orgId}` : sql``}`);
}
