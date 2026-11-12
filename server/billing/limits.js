import { planOf, describePlan } from './plans.js';
import { orgUsage } from '../repos/usage.js';
import { getOrg } from '../repos/orgs.js';

/** Thrown when an action would take an organization past its plan. Answered with HTTP 402. */
export class PlanLimitError extends Error {
  constructor({ resource, plan, limit, current, requested }) {
    super(messageFor(resource, plan, limit));
    this.name = 'PlanLimitError';
    this.status = 402;
    this.code = 'PLAN_LIMIT';
    this.details = { resource, plan: plan.key, limit, current, requested };
  }
}

function messageFor(resource, plan, limit) {
  const what = {
    documents: `${limit} documents`,
    storageBytes: `${Math.round(limit / (1024 * 1024))} MB of storage`,
    members: `${limit} team member${limit === 1 ? '' : 's'}`
  }[resource];
  return `The ${plan.name} plan allows ${what}. Upgrade your plan to add more.`;
}

/**
 * Throws PlanLimitError if adding `add` (e.g. { documents: 1, storageBytes: 2_000_000 }) would
 * exceed the organization's plan. Existing data is never touched: after a downgrade an
 * organization keeps what it has and just cannot add more until it is back under the limit.
 */
export async function assertWithinPlan(orgId, add = {}) {
  const org = await getOrg(orgId);
  const plan = planOf(org);
  const usage = await orgUsage(orgId);
  for (const resource of ['documents', 'storageBytes', 'members']) {
    const requested = add[resource] || 0;
    if (!requested) continue;
    const limit = plan.limits[resource];
    if (usage[resource] + requested > limit) {
      throw new PlanLimitError({ resource, plan, limit, current: usage[resource], requested });
    }
  }
}

/** Plan, limits and usage for the billing page and GET /api/v1/billing. */
export async function planStatus(orgId) {
  const org = await getOrg(orgId);
  const plan = planOf(org);
  return {
    org,
    plan: describePlan(plan),
    usage: await orgUsage(orgId)
  };
}
