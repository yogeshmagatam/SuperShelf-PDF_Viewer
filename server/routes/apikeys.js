import express from 'express';
import { requireAdmin } from './auth.js';
import { z } from 'zod';
import * as apiKeys from '../repos/apiKeys.js';
import { validateBody } from '../http/validate.js';
import { audit } from '../services/audit.js';

const createSchema = z.object({
  name: z.string().trim().min(1).max(100).default('Production Secret Key'),
  scopes: z
    .array(z.enum(apiKeys.API_KEY_SCOPES))
    .min(1)
    .default([...apiKeys.API_KEY_SCOPES])
});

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
router.post('/', requireAdmin, validateBody(createSchema), async (req, res, next) => {
  try {
    const apiKey = await apiKeys.createApiKey(req.orgId, req.body.name, req.body.scopes);
    await audit(req, 'apikey.create', {
      targetType: 'api_key',
      targetId: apiKey.id,
      meta: { name: apiKey.name, scopes: apiKey.scopes }
    });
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
    await audit(req, 'apikey.revoke', { targetType: 'api_key', targetId: req.params.id });
    res.json({ success: true, message: 'API key revoked' });
  } catch (err) {
    next(err);
  }
});

export default router;
