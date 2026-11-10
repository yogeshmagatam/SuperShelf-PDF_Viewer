import express from 'express';
import { requireAdmin } from './auth.js';
import * as apiKeys from '../repos/apiKeys.js';

const router = express.Router();

// GET /api/v1/apikeys — list the organization's keys (previews only; full keys are never stored)
router.get('/', requireAdmin, async (req, res, next) => {
  try {
    res.json({ success: true, apiKeys: await apiKeys.listApiKeys(req.orgId) });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/apikeys — create a key. The full key is returned once, in this response only.
router.post('/', requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body?.name || 'Production Secret Key').trim().slice(0, 100) || 'Production Secret Key';
    const apiKey = await apiKeys.createApiKey(req.orgId, name);
    res.status(201).json({ success: true, apiKey });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/apikeys/:id — revoke a key
router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const revoked = await apiKeys.revokeApiKey(req.orgId, req.params.id);
    if (!revoked) return res.status(404).json({ success: false, error: 'API key not found' });
    res.json({ success: true, message: 'API key revoked' });
  } catch (err) {
    next(err);
  }
});

export default router;
