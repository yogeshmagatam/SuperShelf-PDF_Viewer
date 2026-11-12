import { db } from '../db/client.js';
import { billingEvents } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import * as orgs from '../repos/orgs.js';
import { insertAudit } from '../repos/audit.js';
import { logger } from '../http/logger.js';
import { PLANS } from './plans.js';

const VALID_PLANS = new Set(Object.keys(PLANS).filter(k => k !== 'internal'));

async function findOrg(provider, ref) {
  if (ref.orgId) {
    const org = await orgs.getOrg(ref.orgId);
    if (org) return org;
  }
  if (ref.subscriptionId) {
    const org = await orgs.findOrgBySubscription(provider, ref.subscriptionId);
    if (org) return org;
  }
  if (ref.customerId) return orgs.findOrgByCustomer(provider, ref.customerId);
  return null;
}

/**
 * Applies a parsed provider event to an organization. Safe to call twice with the same event
 * (the provider redelivers on any error or timeout): the second call does nothing.
 * @returns {'applied' | 'duplicate' | 'unknown-org' | 'ignored'}
 */
export async function applyBillingEvent(provider, parsed, eventType = '') {
  if (!parsed) return 'ignored';

  const claimed = await db
    .insert(billingEvents)
    .values({ id: `${provider}:${parsed.id}`, provider, type: eventType || 'event' })
    .onConflictDoNothing()
    .returning({ id: billingEvents.id });
  if (!claimed.length) return 'duplicate';

  try {
    const org = await findOrg(provider, parsed.ref);
    if (!org) {
      // Could be another product on the same payment account; do not make the provider retry.
      logger.warn({ provider, eventId: parsed.id }, 'billing event for an unknown organization');
      return 'unknown-org';
    }
    // Organizations on the internal plan are never touched by a payment provider.
    if (org.plan === 'internal') return 'ignored';

    const update = { ...parsed.update, billingProvider: provider };
    if (update.plan && !VALID_PLANS.has(update.plan)) delete update.plan;
    await orgs.updateOrg(org.id, update);

    await insertAudit({
      orgId: org.id,
      actorId: null,
      actorLabel: `billing:${provider}`,
      action: 'billing.update',
      targetType: 'organization',
      targetId: org.id,
      meta: { event: eventType, plan: update.plan || org.plan, status: update.billingStatus },
      ip: null
    });
    return 'applied';
  } catch (err) {
    // Let the provider's retry process this event again.
    await db.delete(billingEvents).where(eq(billingEvents.id, `${provider}:${parsed.id}`));
    throw err;
  }
}
