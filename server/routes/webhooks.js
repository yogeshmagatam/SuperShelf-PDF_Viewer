import express from 'express';
import { z } from 'zod';
import { requireAdmin } from './auth.js';
import { validateBody } from '../http/validate.js';
import * as hooks from '../repos/webhooks.js';
import { WEBHOOK_EVENTS, newSecret, emit } from '../services/webhookService.js';
import { assertSafeWebhookUrl } from '../services/netGuard.js';
import { audit } from '../services/audit.js';

const router = express.Router();

const SUBSCRIBABLE = WEBHOOK_EVENTS.filter(e => e !== 'webhook.test');
const MAX_WEBHOOKS_PER_ORG = 20;

const eventsField = z
  .array(z.enum([...SUBSCRIBABLE, '*']))
  .min(1)
  .max(10);

const createSchema = z.object({
  url: z.string().trim().url().max(2000),
  events: eventsField.default(['lead.captured'])
});

const patchSchema = z.object({
  url: z.string().trim().url().max(2000).optional(),
  events: eventsField.optional(),
  active: z.boolean().optional()
});

/** Never includes the secret; only creation returns it. */
const publicShape = h => ({ id: h.id, url: h.url, events: h.events, active: h.active, createdAt: h.createdAt });

router.use(requireAdmin);

// GET /api/v1/webhooks/events — what can be subscribed to
router.get('/events', (req, res) => {
  res.json({ success: true, events: SUBSCRIBABLE });
});

// GET /api/v1/webhooks
router.get('/', async (req, res, next) => {
  try {
    res.json({ success: true, webhooks: (await hooks.listWebhooks(req.orgId)).map(publicShape) });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/webhooks — the signing secret is returned once, in this response only
router.post('/', validateBody(createSchema), async (req, res, next) => {
  try {
    if ((await hooks.listWebhooks(req.orgId)).length >= MAX_WEBHOOKS_PER_ORG) {
      return res
        .status(400)
        .json({ success: false, error: `An organization can have at most ${MAX_WEBHOOKS_PER_ORG} webhooks` });
    }
    await assertSafeWebhookUrl(req.body.url);
    const secret = newSecret();
    const hook = await hooks.createWebhook({ orgId: req.orgId, url: req.body.url, events: req.body.events, secret });
    await audit(req, 'webhook.create', {
      targetType: 'webhook',
      targetId: hook.id,
      meta: { url: hook.url, events: hook.events }
    });
    res.status(201).json({ success: true, webhook: { ...publicShape(hook), secret } });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/webhooks/:id
router.patch('/:id', validateBody(patchSchema), async (req, res, next) => {
  try {
    if (req.body.url) await assertSafeWebhookUrl(req.body.url);
    const hook = await hooks.updateWebhook(req.orgId, req.params.id, req.body);
    if (!hook) return res.status(404).json({ success: false, error: 'Webhook not found' });
    await audit(req, 'webhook.update', {
      targetType: 'webhook',
      targetId: hook.id,
      meta: { fields: Object.keys(req.body) }
    });
    res.json({ success: true, webhook: publicShape(hook) });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/webhooks/:id
router.delete('/:id', async (req, res, next) => {
  try {
    if (!(await hooks.deleteWebhook(req.orgId, req.params.id))) {
      return res.status(404).json({ success: false, error: 'Webhook not found' });
    }
    await audit(req, 'webhook.delete', { targetType: 'webhook', targetId: req.params.id });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/webhooks/:id/test — send a test event to this webhook only
router.post('/:id/test', async (req, res, next) => {
  try {
    const hook = await hooks.getWebhook(req.orgId, req.params.id);
    if (!hook) return res.status(404).json({ success: false, error: 'Webhook not found' });
    const { createDelivery } = hooks;
    const { enqueue } = await import('../jobs/queue.js');
    const delivery = await createDelivery({
      webhookId: hook.id,
      orgId: req.orgId,
      event: 'webhook.test',
      payload: {
        id: null,
        event: 'webhook.test',
        createdAt: new Date().toISOString(),
        data: { message: 'Test event from SuperShelf' }
      }
    });
    await enqueue('webhook.deliver', { deliveryId: delivery.id }, { maxAttempts: 1 });
    res.status(202).json({ success: true, deliveryId: delivery.id });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/webhooks/:id/deliveries — recent delivery attempts
router.get('/:id/deliveries', async (req, res, next) => {
  try {
    if (!(await hooks.getWebhook(req.orgId, req.params.id))) {
      return res.status(404).json({ success: false, error: 'Webhook not found' });
    }
    res.json({ success: true, deliveries: await hooks.listDeliveries(req.orgId, req.params.id) });
  } catch (err) {
    next(err);
  }
});

export { emit };
export default router;
