import express from 'express';
import { db } from '../services/db.js';
import { requireAdmin } from './auth.js';
import { ApiKeyService } from '../services/apiKeyService.js';

const router = express.Router();
const apiKeyService = new ApiKeyService(db);

// GET /api/v1/apikeys - List API keys (Admin only, secrets masked)
router.get('/', requireAdmin, (req, res) => {
  try {
    const keys = apiKeyService.listKeys();
    res.json({ success: true, apiKeys: keys });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/v1/apikeys - Create new API key (Admin only)
router.post('/', requireAdmin, (req, res) => {
  try {
    const { name = 'Production Secret Key' } = req.body;
    const newKey = apiKeyService.createKey(name);
    res.status(201).json({ success: true, apiKey: newKey });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/v1/apikeys/:id - Revoke API key (Admin only)
router.delete('/:id', requireAdmin, (req, res) => {
  try {
    apiKeyService.revokeKey(req.params.id);
    res.json({ success: true, message: 'API key revoked' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
