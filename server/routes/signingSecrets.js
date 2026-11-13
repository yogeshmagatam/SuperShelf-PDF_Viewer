import express from 'express';
import { requireAdmin } from './auth.js';
import * as signingSecrets from '../services/signingSecrets.js';
import { audit } from '../services/audit.js';

const router = express.Router();

// GET /api/v1/signing-secrets — which secret signs this organization's viewing tokens (previews only)
router.get('/', requireAdmin, async (req, res, next) => {
  try {
    res.json({ success: true, ...(await signingSecrets.describe(req.orgId)) });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/signing-secrets — generate a new active secret (rotating any current one).
// The full secret is returned once, in this response only.
router.post('/', requireAdmin, async (req, res, next) => {
  try {
    const created = await signingSecrets.generateSecret(req.orgId);
    await audit(req, 'signing_secret.create', {
      targetType: 'signing_secret',
      targetId: created.id,
      meta: { keyPreview: created.keyPreview }
    });
    res.status(201).json({ success: true, signingSecret: created });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/signing-secrets/:id — revoke. Tokens signed with it stop working immediately.
router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const revoked = await signingSecrets.revokeSecret(req.orgId, req.params.id);
    if (!revoked) return res.status(404).json({ success: false, error: 'Signing secret not found' });
    await audit(req, 'signing_secret.revoke', { targetType: 'signing_secret', targetId: req.params.id });
    res.json({ success: true, message: 'Signing secret revoked' });
  } catch (err) {
    next(err);
  }
});

export default router;
