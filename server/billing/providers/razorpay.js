import crypto from 'crypto';
import { config } from '../../config.js';
import { providerRequest } from './http.js';

const API = 'https://api.razorpay.com/v1';

function call(path, { method = 'POST', json } = {}) {
  const { keyId, keySecret } = config.billing.razorpay;
  return providerRequest('Razorpay', `${API}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
      ...(json ? { 'Content-Type': 'application/json' } : {})
    },
    body: json ? JSON.stringify(json) : undefined
  });
}

function planIdFor(plan) {
  const id = config.billing.razorpay.plans[plan];
  if (!id) throw Object.assign(new Error(`No Razorpay plan is configured for the ${plan} plan.`), { status: 503 });
  return id;
}

function planForPlanId(planId) {
  return Object.entries(config.billing.razorpay.plans).find(([, id]) => id && id === planId)?.[0] || null;
}

/** Razorpay signs the raw body with HMAC-SHA256 (hex) in X-Razorpay-Signature. */
export function verifyWebhook(rawBody, headers, secret = config.billing.razorpay.webhookSecret) {
  const signature = headers['x-razorpay-signature'];
  if (!signature || !secret) throw Object.assign(new Error('Missing webhook signature'), { status: 400 });
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const given = String(signature);
  if (given.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    throw Object.assign(new Error('Invalid webhook signature'), { status: 400 });
  }
  const event = JSON.parse(rawBody.toString('utf8'));
  // Razorpay puts the unique event id in a header, not the body.
  event.id = headers['x-razorpay-event-id'] || event.id;
  return event;
}

const STATUS = {
  active: 'active',
  pending: 'past_due',
  halted: 'past_due',
  paused: 'past_due',
  cancelled: 'canceled',
  completed: 'canceled',
  expired: 'canceled'
};

export function parseEvent(event) {
  if (!String(event?.event || '').startsWith('subscription.')) return null;
  const sub = event.payload?.subscription?.entity;
  if (!sub) return null;
  const status = STATUS[sub.status];
  if (!status) return null; // created / authenticated: nothing has been charged yet
  const plan = planForPlanId(sub.plan_id) || sub.notes?.plan;
  return {
    id: event.id,
    ref: { orgId: sub.notes?.orgId, subscriptionId: sub.id, customerId: sub.customer_id },
    update:
      status === 'canceled'
        ? { plan: 'free', billingStatus: 'canceled', billingSubscriptionId: null }
        : {
            ...(plan ? { plan } : {}),
            billingStatus: status,
            billingSubscriptionId: sub.id,
            ...(sub.customer_id ? { billingCustomerId: sub.customer_id } : {}),
            ...(sub.current_end ? { billingPeriodEnd: new Date(sub.current_end * 1000) } : {})
          }
  };
}

export const razorpay = {
  name: 'razorpay',
  manage: 'cancel',
  verifyWebhook,
  parseEvent,

  /** Razorpay has no hosted portal: the subscription's short_url is where the customer pays. */
  async createCheckout({ org, plan }) {
    const sub = await call('/subscriptions', {
      json: {
        plan_id: planIdFor(plan),
        total_count: 120, // up to 10 years of monthly cycles; the customer can cancel any time
        quantity: 1,
        customer_notify: 1,
        notes: { orgId: org.id, plan }
      }
    });
    return { url: sub.short_url };
  },

  async changePlan({ org, plan }) {
    await call(`/subscriptions/${org.billingSubscriptionId}`, {
      method: 'PATCH',
      json: { plan_id: planIdFor(plan), schedule_change_at: 'now', notes: { orgId: org.id, plan } }
    });
  },

  /** Stops renewal at the end of the paid period. */
  async cancelAtPeriodEnd({ org }) {
    await call(`/subscriptions/${org.billingSubscriptionId}/cancel`, { json: { cancel_at_cycle_end: 1 } });
  },

  async cancelNow({ org }) {
    await call(`/subscriptions/${org.billingSubscriptionId}/cancel`, { json: { cancel_at_cycle_end: 0 } });
  }
};
