import crypto from 'crypto';
import * as hooks from '../repos/webhooks.js';
import { enqueue } from '../jobs/queue.js';
import { assertSafeWebhookUrl } from './netGuard.js';

export const WEBHOOK_EVENTS = Object.freeze(['lead.captured', 'document.ready', 'webhook.test']);

const MAX_ATTEMPTS = 6;
const TIMEOUT_MS = 10_000;

export function newSecret() {
  return 'whsec_' + crypto.randomBytes(24).toString('hex');
}

/** Signature over "<timestamp>.<body>", sent as `t=<timestamp>,v1=<hex>`. Receivers should reject old timestamps. */
export function sign(secret, timestamp, body) {
  return crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

/**
 * Queues a delivery of `event` to every active webhook of the organization that subscribed to it.
 * @returns {Promise<number>} how many deliveries were queued
 */
export async function emit(orgId, event, data) {
  const all = await hooks.listWebhooks(orgId);
  const targets = all.filter(h => h.active && (h.events.includes(event) || h.events.includes('*')));
  for (const hook of targets) {
    const delivery = await hooks.createDelivery({
      webhookId: hook.id,
      orgId,
      event,
      payload: { id: null, event, createdAt: new Date().toISOString(), data }
    });
    await enqueue('webhook.deliver', { deliveryId: delivery.id }, { maxAttempts: MAX_ATTEMPTS });
  }
  return targets.length;
}

/** Sends one delivery. Throws on failure so the job queue retries it with backoff. */
export async function deliver(deliveryId, { attempt = 1, maxAttempts = MAX_ATTEMPTS, log = console } = {}) {
  const delivery = await hooks.getDelivery(deliveryId);
  if (!delivery || delivery.status === 'delivered') return;

  const hook = await hooks.getWebhookById(delivery.webhookId);
  if (!hook || !hook.active) {
    await hooks.updateDelivery(delivery.id, { status: 'cancelled', lastError: 'Webhook was deleted or disabled' });
    return;
  }

  const payload = { ...delivery.payload, id: delivery.id };
  const body = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000);

  let responseStatus = null;
  let failure = null;
  try {
    const url = await assertSafeWebhookUrl(hook.url);
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'manual', // a redirect could point somewhere internal
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'SuperShelf-Webhooks/1.0',
        'X-SuperShelf-Event': delivery.event,
        'X-SuperShelf-Delivery': delivery.id,
        'X-SuperShelf-Signature': `t=${timestamp},v1=${sign(hook.secret, timestamp, body)}`
      },
      body
    });
    responseStatus = res.status;
    if (res.status < 200 || res.status >= 300) failure = `Receiver responded with HTTP ${res.status}`;
  } catch (err) {
    failure = err.name === 'TimeoutError' ? 'Timed out waiting for the receiver' : String(err.message || err);
  }

  if (!failure) {
    await hooks.updateDelivery(delivery.id, {
      status: 'delivered',
      attempts: attempt,
      responseStatus,
      lastError: null,
      deliveredAt: new Date()
    });
    return;
  }

  const finalAttempt = attempt >= maxAttempts;
  await hooks.updateDelivery(delivery.id, {
    status: finalAttempt ? 'failed' : 'retrying',
    attempts: attempt,
    responseStatus,
    lastError: failure
  });
  log.warn?.({ deliveryId, attempt, failure }, 'webhook delivery failed');
  throw new Error(failure);
}
