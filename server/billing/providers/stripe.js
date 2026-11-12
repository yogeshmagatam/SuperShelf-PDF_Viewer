import crypto from 'crypto';
import { config } from '../../config.js';
import { providerRequest } from './http.js';

const API = 'https://api.stripe.com/v1';
const TOLERANCE_SECONDS = 300;

/** Stripe wants application/x-www-form-urlencoded with bracketed keys: items[0][price]=... */
export function encodeForm(obj, prefix = '') {
  const pairs = [];
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined || value === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (typeof value === 'object') pairs.push(...encodeForm(value, name).split('&').filter(Boolean));
    else
      pairs.push(
        `${encodeURIComponent(name).replace(/%5B/g, '[').replace(/%5D/g, ']')}=${encodeURIComponent(String(value))}`
      );
  }
  return pairs.join('&');
}

function call(path, { method = 'POST', params } = {}) {
  const { secretKey } = config.billing.stripe;
  return providerRequest('Stripe', `${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {})
    },
    body: params ? encodeForm(params) : undefined
  });
}

function priceFor(plan) {
  const id = config.billing.stripe.prices[plan];
  if (!id) throw Object.assign(new Error(`No Stripe price is configured for the ${plan} plan.`), { status: 503 });
  return id;
}

function planForPrice(priceId) {
  return Object.entries(config.billing.stripe.prices).find(([, id]) => id && id === priceId)?.[0] || null;
}

/** Checks the Stripe-Signature header (HMAC-SHA256 of "<t>.<raw body>") and returns the parsed event. */
export function verifyWebhook(rawBody, headers, secret = config.billing.stripe.webhookSecret, now = Date.now()) {
  const header = headers['stripe-signature'];
  if (!header || !secret) throw Object.assign(new Error('Missing webhook signature'), { status: 400 });
  const items = String(header)
    .split(',')
    .map(kv => kv.trim());
  const timestamp = Number(items.find(kv => kv.startsWith('t='))?.slice(2));
  const signatures = items.filter(kv => kv.startsWith('v1=')).map(kv => kv.slice(3));
  if (!Number.isFinite(timestamp) || !signatures.length) {
    throw Object.assign(new Error('Malformed webhook signature'), { status: 400 });
  }
  if (Math.abs(now / 1000 - timestamp) > TOLERANCE_SECONDS) {
    throw Object.assign(new Error('Webhook timestamp is outside the tolerance window'), { status: 400 });
  }
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody.toString('utf8')}`)
    .digest('hex');
  const ok = signatures.some(
    sig => sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  );
  if (!ok) throw Object.assign(new Error('Invalid webhook signature'), { status: 400 });
  return JSON.parse(rawBody.toString('utf8'));
}

const STATUS = {
  active: 'active',
  trialing: 'active',
  past_due: 'past_due',
  unpaid: 'past_due',
  canceled: 'canceled',
  incomplete_expired: 'canceled'
};

/**
 * Turns a Stripe event into { id, ref, update } or null when it is not one we act on.
 * ref says which organization (by orgId, subscription or customer); update says what changed.
 */
export function parseEvent(event) {
  const obj = event?.data?.object;
  if (!obj) return null;

  if (event.type === 'checkout.session.completed' && obj.mode === 'subscription') {
    const plan = obj.metadata?.plan;
    return {
      id: event.id,
      ref: { orgId: obj.client_reference_id || obj.metadata?.orgId },
      update: {
        ...(plan ? { plan } : {}),
        billingStatus: 'active',
        billingCustomerId: obj.customer,
        billingSubscriptionId: obj.subscription
      }
    };
  }

  const subscriptionEvents = [
    'customer.subscription.created',
    'customer.subscription.updated',
    'customer.subscription.deleted'
  ];
  if (subscriptionEvents.includes(event.type)) {
    const status = event.type === 'customer.subscription.deleted' ? 'canceled' : STATUS[obj.status];
    if (!status) return null; // e.g. "incomplete": the first payment has not happened yet
    const item = obj.items?.data?.[0];
    const periodEnd = obj.current_period_end ?? item?.current_period_end;
    const plan = planForPrice(item?.price?.id) || obj.metadata?.plan;
    return {
      id: event.id,
      ref: { orgId: obj.metadata?.orgId, subscriptionId: obj.id, customerId: obj.customer },
      update:
        status === 'canceled'
          ? { plan: 'free', billingStatus: 'canceled', billingSubscriptionId: null }
          : {
              ...(plan ? { plan } : {}),
              billingStatus: status,
              billingSubscriptionId: obj.id,
              billingCustomerId: obj.customer,
              ...(periodEnd ? { billingPeriodEnd: new Date(periodEnd * 1000) } : {})
            }
    };
  }
  return null;
}

export const stripe = {
  name: 'stripe',
  manage: 'portal',
  verifyWebhook,
  parseEvent,

  async createCheckout({ org, plan, email, successUrl, cancelUrl }) {
    const session = await call('/checkout/sessions', {
      params: {
        mode: 'subscription',
        client_reference_id: org.id,
        ...(org.billingCustomerId ? { customer: org.billingCustomerId } : { customer_email: email }),
        line_items: { 0: { price: priceFor(plan), quantity: 1 } },
        metadata: { orgId: org.id, plan },
        subscription_data: { metadata: { orgId: org.id, plan } },
        allow_promotion_codes: 'true',
        success_url: successUrl,
        cancel_url: cancelUrl
      }
    });
    return { url: session.url };
  },

  async createPortal({ org, returnUrl }) {
    if (!org.billingCustomerId) {
      throw Object.assign(new Error('This organization has no billing account yet.'), { status: 409 });
    }
    const session = await call('/billing_portal/sessions', {
      params: { customer: org.billingCustomerId, return_url: returnUrl }
    });
    return { url: session.url };
  },

  /** Moves an existing subscription to another plan, prorated. */
  async changePlan({ org, plan }) {
    const sub = await call(`/subscriptions/${org.billingSubscriptionId}`, { method: 'GET' });
    const item = sub.items?.data?.[0];
    await call(`/subscriptions/${org.billingSubscriptionId}`, {
      params: {
        items: { 0: { id: item.id, price: priceFor(plan) } },
        proration_behavior: 'create_prorations',
        metadata: { orgId: org.id, plan }
      }
    });
  },

  /** Cancels immediately (used when an organization is erased). */
  async cancelNow({ org }) {
    await call(`/subscriptions/${org.billingSubscriptionId}`, { method: 'DELETE' });
  }
};
