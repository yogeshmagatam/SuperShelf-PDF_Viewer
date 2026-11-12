import express from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { requireAdmin } from './auth.js';
import { validateBody } from '../http/validate.js';
import { audit } from '../services/audit.js';
import { logger } from '../http/logger.js';
import { PLANS, PAID_PLANS, describePlan } from '../billing/plans.js';
import { planStatus } from '../billing/limits.js';
import { activeProvider, providerByName } from '../billing/providers/index.js';
import { applyBillingEvent } from '../billing/service.js';

const router = express.Router();

/** Payment-provider webhooks. Mounted with a raw body parser, before JSON parsing. */
export const webhookRouter = express.Router();

webhookRouter.post('/:provider', async (req, res) => {
  const provider = providerByName(req.params.provider);
  if (!provider || provider.name !== config.billing.provider) {
    return res.status(404).json({ success: false, error: 'Unknown billing provider' });
  }
  let event;
  try {
    event = provider.verifyWebhook(req.body, req.headers);
  } catch (err) {
    logger.warn({ provider: provider.name, reason: err.message }, 'rejected billing webhook');
    return res.status(400).json({ success: false, error: 'Invalid webhook' });
  }
  try {
    const result = await applyBillingEvent(provider.name, provider.parseEvent(event), event.type || event.event);
    res.json({ success: true, result });
  } catch (err) {
    logger.error({ err, provider: provider.name }, 'billing webhook failed');
    // 500 makes the provider retry later.
    res.status(500).json({ success: false, error: 'Webhook processing failed' });
  }
});

// GET /api/v1/billing — plan, usage and what can be bought (admins)
router.get('/', requireAdmin, async (req, res, next) => {
  try {
    const { org, plan, usage } = await planStatus(req.orgId);
    const provider = activeProvider();
    res.json({
      success: true,
      billingEnabled: Boolean(provider),
      provider: provider?.name || null,
      manage: provider?.manage || null,
      current: {
        plan,
        status: org.billingStatus,
        periodEnd: org.billingPeriodEnd,
        hasSubscription: Boolean(org.billingSubscriptionId)
      },
      usage,
      plans: ['free', ...PAID_PLANS].map(k => describePlan(PLANS[k]))
    });
  } catch (err) {
    next(err);
  }
});

const checkoutSchema = z.object({ plan: z.enum(['starter', 'pro', 'business']) });

// POST /api/v1/billing/checkout — start a subscription, or switch plan on an existing one (admins)
router.post('/checkout', requireAdmin, validateBody(checkoutSchema), async (req, res, next) => {
  try {
    const provider = activeProvider();
    if (!provider) return res.status(503).json({ success: false, error: 'Billing is not enabled on this server.' });

    const { org } = await planStatus(req.orgId);
    if (org.plan === 'internal') {
      return res.status(409).json({ success: false, error: 'This organization is not billed.' });
    }
    if (org.plan === req.body.plan && org.billingStatus === 'active') {
      return res.status(409).json({ success: false, error: 'You are already on this plan.' });
    }

    if (org.billingSubscriptionId && org.billingProvider === provider.name && org.billingStatus !== 'canceled') {
      await provider.changePlan({ org, plan: req.body.plan });
      await audit(req, 'billing.change_plan', {
        targetType: 'organization',
        targetId: org.id,
        meta: { plan: req.body.plan }
      });
      // The new plan takes effect when the provider's webhook arrives, usually within seconds.
      return res.json({ success: true, changed: true });
    }

    const session = await provider.createCheckout({
      org,
      plan: req.body.plan,
      email: req.user?.email,
      successUrl: `${config.appUrl}/?billing=success`,
      cancelUrl: `${config.appUrl}/?billing=cancelled`
    });
    await audit(req, 'billing.checkout', {
      targetType: 'organization',
      targetId: org.id,
      meta: { plan: req.body.plan }
    });
    res.json({ success: true, url: session.url });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/billing/portal — payment methods, invoices, cancel (Stripe) (admins)
router.post('/portal', requireAdmin, async (req, res, next) => {
  try {
    const provider = activeProvider();
    if (!provider?.createPortal) {
      return res.status(400).json({ success: false, error: 'This payment provider has no billing portal.' });
    }
    const { org } = await planStatus(req.orgId);
    const session = await provider.createPortal({ org, returnUrl: `${config.appUrl}/` });
    res.json({ success: true, url: session.url });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/billing/cancel — stop renewing at the end of the paid period (Razorpay) (admins)
router.post('/cancel', requireAdmin, async (req, res, next) => {
  try {
    const provider = activeProvider();
    if (!provider?.cancelAtPeriodEnd) {
      return res.status(400).json({ success: false, error: 'Use the billing portal to cancel.' });
    }
    const { org } = await planStatus(req.orgId);
    if (!org.billingSubscriptionId) return res.status(409).json({ success: false, error: 'There is no subscription.' });
    await provider.cancelAtPeriodEnd({ org });
    await audit(req, 'billing.cancel', { targetType: 'organization', targetId: org.id });
    res.json({ success: true, message: 'Your plan will not renew after the current period.' });
  } catch (err) {
    next(err);
  }
});

export default router;
