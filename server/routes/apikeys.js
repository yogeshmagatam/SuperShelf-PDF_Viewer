import express from 'express';
import { requireAdmin } from './auth.js';
import { z } from 'zod';
import * as apiKeys from '../repos/apiKeys.js';
import * as usage from '../repos/apiKeyUsage.js';
import { validateBody } from '../http/validate.js';
import { audit } from '../services/audit.js';
import { config } from '../config.js';

const ACTIVE_HOURS = 24;

const scopesSchema = z
  .array(z.enum(apiKeys.API_KEY_SCOPES))
  .min(1)
  .transform(list => [...new Set(list)]);

const createSchema = z.object({
  name: z.string().trim().min(1).max(100).default('Production Secret Key'),
  scopes: scopesSchema.default([...apiKeys.API_KEY_SCOPES])
});

const updateSchema = z
  .object({ name: z.string().trim().min(1).max(100).optional(), scopes: scopesSchema.optional() })
  .refine(v => v.name !== undefined || v.scopes !== undefined, { message: 'Nothing to change' });

const router = express.Router();

// All of these are dashboard-administrator routes. An API key is not an administrator session, so a
// client holding a key can neither read the audit nor change its own (or anyone's) permissions.

// GET /api/v1/apikeys — list the organization's keys (previews only; full keys are never stored)
router.get('/', requireAdmin, async (req, res, next) => {
  try {
    res.json({
      success: true,
      apiKeys: await apiKeys.listApiKeys(req.orgId),
      availableScopes: apiKeys.API_KEY_SCOPE_INFO
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/apikeys/audit — which clients (one key each) are connected, with what permissions, and what they did
router.get('/audit', requireAdmin, async (req, res, next) => {
  try {
    const now = Date.now();
    const [keys, stats] = await Promise.all([apiKeys.listApiKeys(req.orgId), usage.usageByKey(req.orgId, now)]);
    const activeSince = now - ACTIVE_HOURS * 3_600_000;

    const rows = keys.map(k => {
      const s = stats.get(k.id);
      const lastSeen = Math.max(
        k.lastUsedAt ? new Date(k.lastUsedAt).getTime() : 0,
        s?.lastAt ? s.lastAt.getTime() : 0
      );
      const status = !lastSeen ? 'never_used' : lastSeen >= activeSince ? 'active' : 'idle';
      return {
        ...k,
        status,
        lastSeenAt: lastSeen ? new Date(lastSeen).toISOString() : null,
        requests24h: s?.requests24h || 0,
        requests30d: s?.requests30d || 0,
        denied30d: s?.denied30d || 0,
        sources30d: s?.sources30d || 0,
        lastIp: s?.lastIp || '',
        lastUserAgent: s?.lastUserAgent || ''
      };
    });

    res.json({
      success: true,
      window: { activeHours: ACTIVE_HOURS, logDays: config.retention.apiKeyLogDays },
      availableScopes: apiKeys.API_KEY_SCOPE_INFO,
      summary: {
        keys: rows.length,
        // Each key belongs to one client, so active keys are the clients connected right now.
        clientsConnected: rows.filter(r => r.status === 'active').length,
        idleKeys: rows.filter(r => r.status === 'idle').length,
        neverUsedKeys: rows.filter(r => r.status === 'never_used').length,
        requests24h: rows.reduce((n, r) => n + r.requests24h, 0),
        denied30d: rows.reduce((n, r) => n + r.denied30d, 0)
      },
      keys: rows
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/apikeys/:id/activity — where one key was used from, and its recent requests
router.get('/:id/activity', requireAdmin, async (req, res, next) => {
  try {
    const key = await apiKeys.getApiKey(req.orgId, req.params.id);
    if (!key) return res.status(404).json({ success: false, error: 'API key not found' });
    const [sources, requests] = await Promise.all([
      usage.sourcesForKey(req.orgId, key.id),
      usage.recentRequests(req.orgId, key.id, req.query.limit)
    ]);
    res.json({ success: true, key, sources, requests });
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

// PATCH /api/v1/apikeys/:id — rename a key or change its permissions. Takes effect on the next request.
router.patch('/:id', requireAdmin, validateBody(updateSchema), async (req, res, next) => {
  try {
    const before = await apiKeys.getApiKey(req.orgId, req.params.id);
    if (!before) return res.status(404).json({ success: false, error: 'API key not found' });
    const apiKey = await apiKeys.updateApiKey(req.orgId, req.params.id, req.body);
    await audit(req, 'apikey.update', {
      targetType: 'api_key',
      targetId: apiKey.id,
      meta: {
        name: apiKey.name,
        ...(req.body.name !== undefined && { previousName: before.name }),
        ...(req.body.scopes !== undefined && { previousScopes: before.scopes, scopes: apiKey.scopes })
      }
    });
    res.json({ success: true, apiKey });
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
