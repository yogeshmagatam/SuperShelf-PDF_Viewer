import express from 'express';
import { db } from '../services/db.js';
import { requireAdmin } from './auth.js';
import { apiKeyService } from '../services/container.js';

const router = express.Router();

// GET /api/v1/apikeys - List API keys (Admin only, secrets masked)
router.get('/', requireAdmin, (req, res, next) => {
  try {
    const keys = apiKeyService.listKeys();
    res.json({ success: true, apiKeys: keys });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/apikeys - Create new API key (Admin only)
router.post('/', requireAdmin, (req, res, next) => {
  try {
    const name = String(req.body?.name || 'Production Secret Key').trim().slice(0, 100) || 'Production Secret Key';
    const newKey = apiKeyService.createKey(name);
    res.status(201).json({ success: true, apiKey: newKey });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/apikeys/:id - Revoke API key (Admin only)
router.delete('/:id', requireAdmin, (req, res, next) => {
  try {
    apiKeyService.revokeKey(req.params.id);
    res.json({ success: true, message: 'API key revoked' });
  } catch (err) {
    next(err);
  }
});

export default router;
