import express from 'express';
import crypto from 'crypto';
import { db } from '../services/db.js';
import { requireAdmin } from './auth.js';

const router = express.Router();

// GET /api/v1/apikeys - List API keys
router.get('/', (req, res) => {
  try {
    const keys = db.getApiKeys().map(k => ({
      ...k,
      secretPreview: k.secret ? `${k.secret.substring(0, 10)}...` : undefined
    }));
    res.json({ success: true, apiKeys: keys });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/v1/apikeys - Create new API key (Admin only)
router.post('/', requireAdmin, (req, res) => {
  try {
    const { name = 'Production Secret Key' } = req.body;
    const id = 'key_' + crypto.randomBytes(6).toString('hex');
    const key = 'ss_live_' + crypto.randomBytes(16).toString('hex');
    const secret = 'ss_sec_' + crypto.randomBytes(32).toString('hex');

    const newKey = {
      id,
      name,
      key,
      secret,
      createdAt: new Date().toISOString(),
      lastUsedAt: new Date().toISOString()
    };

    db.saveApiKey(newKey);
    res.status(201).json({ success: true, apiKey: newKey });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/v1/apikeys/:id - Revoke API key (Admin only)
router.delete('/:id', requireAdmin, (req, res) => {
  try {
    db.deleteApiKey(req.params.id);
    res.json({ success: true, message: 'API key revoked' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;

