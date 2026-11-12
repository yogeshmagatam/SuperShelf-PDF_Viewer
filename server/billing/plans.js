/**
 * Subscription plans and their limits. Prices are what the checkout shows; the amounts that are
 * actually charged live in the payment provider (Stripe Prices / Razorpay Plans), so change them
 * there too. Limits are enforced by billing/limits.js when documents are uploaded and members added.
 */
const MB = 1024 * 1024;
const GB = 1024 * MB;

export const PLANS = Object.freeze({
  free: Object.freeze({
    key: 'free',
    name: 'Free',
    priceUsd: 0,
    priceInr: 0,
    limits: Object.freeze({ documents: 3, storageBytes: 100 * MB, members: 1 })
  }),
  starter: Object.freeze({
    key: 'starter',
    name: 'Starter',
    priceUsd: 19,
    priceInr: 1499,
    limits: Object.freeze({ documents: 25, storageBytes: 2 * GB, members: 3 })
  }),
  pro: Object.freeze({
    key: 'pro',
    name: 'Pro',
    priceUsd: 79,
    priceInr: 5999,
    limits: Object.freeze({ documents: 250, storageBytes: 25 * GB, members: 10 })
  }),
  business: Object.freeze({
    key: 'business',
    name: 'Business',
    priceUsd: 249,
    priceInr: 19999,
    limits: Object.freeze({ documents: 2000, storageBytes: 200 * GB, members: 50 })
  }),
  /** The operator's own organizations and negotiated customers: no limits, no billing. */
  internal: Object.freeze({
    key: 'internal',
    name: 'Internal',
    priceUsd: 0,
    priceInr: 0,
    limits: Object.freeze({ documents: Infinity, storageBytes: Infinity, members: Infinity })
  })
});

/** Plans a customer can buy. */
export const PAID_PLANS = Object.freeze(['starter', 'pro', 'business']);

export function getPlan(key) {
  return PLANS[key] || PLANS.free;
}

/** The plan an organization is entitled to right now. */
export function planOf(org) {
  return getPlan(org?.plan);
}

/** JSON-safe version of a plan (Infinity becomes null, meaning "unlimited"). */
export function describePlan(plan) {
  const lim = v => (Number.isFinite(v) ? v : null);
  return {
    key: plan.key,
    name: plan.name,
    priceUsd: plan.priceUsd,
    priceInr: plan.priceInr,
    limits: {
      documents: lim(plan.limits.documents),
      storageBytes: lim(plan.limits.storageBytes),
      members: lim(plan.limits.members)
    }
  };
}
