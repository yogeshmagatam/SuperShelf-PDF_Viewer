import { and, eq, inArray, isNotNull, lte, notExists, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { organizations, memberships, users, documents, leads, erasureLog } from '../db/schema.js';
import * as orgs from '../repos/orgs.js';
import { enqueue } from '../jobs/queue.js';
import { logger } from '../http/logger.js';
import { config } from '../config.js';
import { providerByName } from '../billing/providers/index.js';

/**
 * Asks for an organization to be erased. After the grace period (ORG_DELETION_GRACE_DAYS) a
 * background job deletes everything; `immediate` skips the wait. Billing stops straight away.
 */
export async function requestDeletion(orgId, { immediate = false } = {}) {
  const org = await orgs.getOrg(orgId);
  if (!org) throw Object.assign(new Error('Organization not found'), { status: 404 });

  const now = new Date();
  const scheduledFor = immediate ? now : new Date(now.getTime() + config.retention.orgDeletionGraceDays * 86_400_000);
  const updated = await orgs.updateOrg(orgId, { deletionRequestedAt: now, deletionScheduledFor: scheduledFor });

  // Stop charging at once. Failing to reach the provider must not block the erasure request.
  const provider = org.billingSubscriptionId ? providerByName(org.billingProvider) : null;
  if (provider) {
    try {
      await provider.cancelNow({ org });
    } catch (err) {
      logger.error({ err, orgId }, 'could not cancel the subscription for an organization being deleted');
    }
  }

  if (immediate) await enqueue('org.purge', { orgId });
  return updated;
}

/** Withdraws a deletion request that has not run yet. */
export async function cancelDeletion(orgId) {
  return orgs.updateOrg(orgId, { deletionRequestedAt: null, deletionScheduledFor: null });
}

/** Queues the purge of every organization whose grace period has ended. */
export async function sweepScheduledDeletions() {
  const due = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(and(isNotNull(organizations.deletionScheduledFor), lte(organizations.deletionScheduledFor, new Date())));
  for (const { id } of due) await enqueue('org.purge', { orgId: id });
  return due.length;
}

/**
 * Permanently erases an organization: its documents, leads, analytics, webhooks, API keys,
 * audit log and memberships, the people who belonged only to it, and the stored PDFs.
 * Leaves a no-personal-data record in erasure_log. Safe to run twice.
 */
export async function purgeOrg(orgId) {
  const org = await orgs.getOrg(orgId);
  if (!org) return null; // already gone
  if (!org.deletionScheduledFor || org.deletionScheduledFor > new Date()) {
    logger.warn({ orgId }, 'purge skipped: deletion is not scheduled or has been cancelled');
    return null;
  }

  const docs = await db.select({ storageKey: documents.storageKey }).from(documents).where(eq(documents.orgId, orgId));
  const [{ n: leadCount }] = await db
    .select({ n: sql`count(*)::int` })
    .from(leads)
    .where(eq(leads.orgId, orgId));
  const memberIds = (
    await db.select({ userId: memberships.userId }).from(memberships).where(eq(memberships.orgId, orgId))
  ).map(m => m.userId);

  let removedUsers = 0;
  await db.transaction(async tx => {
    // Cascades remove documents (and their text and events), leads, webhooks, API keys, the audit log,
    // sessions and memberships of this organization.
    await tx.delete(organizations).where(eq(organizations.id, orgId));

    if (memberIds.length) {
      // A person who belonged to no other organization has no reason to keep an account.
      const orphans = await tx
        .delete(users)
        .where(
          and(
            inArray(users.id, memberIds),
            notExists(
              tx
                .select({ one: sql`1` })
                .from(memberships)
                .where(eq(memberships.userId, users.id))
            )
          )
        )
        .returning({ id: users.id });
      removedUsers = orphans.length;
    }

    await tx.insert(erasureLog).values({
      orgId,
      requestedAt: org.deletionRequestedAt,
      details: { documents: docs.length, leads: leadCount, members: memberIds.length, accountsRemoved: removedUsers }
    });
  });

  // The rows are gone, so nothing can reach the files any more; remove them (retried by the queue).
  for (const d of docs) await enqueue('storage.delete', { key: d.storageKey });

  logger.info(
    { orgId, documents: docs.length, leads: leadCount, accountsRemoved: removedUsers },
    'organization erased'
  );
  return { documents: docs.length, leads: leadCount, accountsRemoved: removedUsers };
}
