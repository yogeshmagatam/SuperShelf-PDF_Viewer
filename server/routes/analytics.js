import express from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { requireAdmin } from './auth.js';
import { validateBody } from '../http/validate.js';
import { analyticsLimiter } from '../http/rateLimits.js';
import { getDocument, getDocumentById } from '../repos/documents.js';
import { insertEvents, orgSummary, documentMetrics } from '../repos/analytics.js';

const router = express.Router();

const EVENT_TYPES = new Set([
  'session_start',
  'page_view',
  'page_change',
  'search',
  'download',
  'print_attempt',
  'copy_attempt',
  'screenshot_attempt',
  'lead_gate_shown',
  'chat_question',
  'session_end'
]);

const MAX_BATCH = 50;

const eventSchema = z.object({
  documentId: z.string().min(1).max(100),
  sessionId: z.string().max(64).optional(),
  type: z.string().max(40).default('page_view'),
  page: z.coerce.number().int().min(1).max(100000).optional(),
  duration: z.coerce.number().int().min(0).max(86400).default(0),
  query: z.string().max(200).optional(),
  url: z.string().max(500).optional(),
  device: z.string().max(100).default('Desktop'),
  location: z.string().max(100).default('Global (Direct)')
});

/** One event, or { events: [...] } with up to 50 events (what the viewer sends). */
const ingestSchema = z.union([
  z.object({ events: z.array(eventSchema).min(1).max(MAX_BATCH) }),
  eventSchema.transform(e => ({ events: [e] }))
]);

// POST /api/v1/analytics/event — ingest viewer telemetry (single or batched)
router.post('/event', analyticsLimiter, validateBody(ingestSchema), async (req, res, next) => {
  try {
    const { events } = req.body;

    // Resolve each referenced document once; events for unknown documents are rejected.
    const orgByDoc = new Map();
    for (const id of new Set(events.map(e => e.documentId))) {
      const doc = await getDocumentById(id);
      if (!doc) return res.status(404).json({ success: false, error: 'Document not found' });
      orgByDoc.set(id, doc.orgId);
    }

    const fallbackSession = 'sess_' + crypto.randomBytes(6).toString('hex');
    const accepted = await insertEvents(
      events.map(e => ({
        orgId: orgByDoc.get(e.documentId),
        documentId: e.documentId,
        sessionId: e.sessionId || fallbackSession,
        type: EVENT_TYPES.has(e.type) ? e.type : 'other',
        page: e.page ?? null,
        duration: e.duration,
        query: e.query ?? null,
        url: e.url ?? null,
        device: e.device,
        location: e.location
      }))
    );

    res.json({ success: true, accepted });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/analytics/summary — organization overview (admins)
router.get('/summary', requireAdmin, async (req, res, next) => {
  try {
    res.json({ success: true, summary: await orgSummary(req.orgId) });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/analytics/documents/:id — per-document engagement (admins)
router.get('/documents/:id', requireAdmin, async (req, res, next) => {
  try {
    const doc = await getDocument(req.orgId, req.params.id);
    if (!doc) return res.status(404).json({ success: false, error: 'Document not found' });
    res.json({ success: true, analytics: await documentMetrics(doc) });
  } catch (err) {
    next(err);
  }
});

export default router;
