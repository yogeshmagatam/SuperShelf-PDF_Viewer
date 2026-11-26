import express from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { requireAdmin } from './auth.js';
import { validateBody } from '../http/validate.js';
import { analyticsLimiter } from '../http/rateLimits.js';
import { getDocument, getDocumentById } from '../repos/documents.js';
import { insertEvents, orgSummary, documentMetrics, touchPresence, removePresence } from '../repos/analytics.js';
import { orgOverview, liveVisitors, sessionsPage, periodFor, PERIODS } from '../services/analyticsOverview.js';
import { locate } from '../services/geo.js';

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
  'session_end'
]);

/** "Still here": keeps a reader on the Live visitors screen. It is not kept as an event. */
const HEARTBEAT = 'heartbeat';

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

/** The browser's IANA time zone, e.g. "Asia/Kolkata": gives the country when the edge does not say. */
const timeZoneSchema = z.string().max(64).optional();

/** One event, or { events: [...] } with up to 50 events (what the viewer sends). */
const ingestSchema = z.union([
  z.object({ events: z.array(eventSchema).min(1).max(MAX_BATCH), timeZone: timeZoneSchema }),
  eventSchema.extend({ timeZone: timeZoneSchema }).transform(({ timeZone, ...e }) => ({ events: [e], timeZone }))
]);

/** What a batch says about who is reading now: the latest state of each viewer, and who has left. */
function presenceFrom(rows) {
  const open = new Map();
  const closed = new Map();
  for (const e of rows) {
    const key = JSON.stringify([e.documentId, e.sessionId]);
    if (e.type === 'session_end') {
      open.delete(key);
      closed.set(key, e);
      continue;
    }
    const before = open.get(key);
    closed.delete(key);
    open.set(key, {
      orgId: e.orgId,
      documentId: e.documentId,
      sessionId: e.sessionId,
      page: e.page ?? before?.page ?? null,
      // Only session_start reports the device; on other events it is just the default.
      device: e.type === 'session_start' ? e.device : (before?.device ?? null),
      country: e.country,
      city: e.city
    });
  }
  return { open: [...open.values()], closed: [...closed.values()] };
}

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
    const place = locate(req, req.body.timeZone);
    const rows = events.map(e => ({
      orgId: orgByDoc.get(e.documentId),
      documentId: e.documentId,
      sessionId: e.sessionId || fallbackSession,
      type: EVENT_TYPES.has(e.type) || e.type === HEARTBEAT ? e.type : 'other',
      page: e.page ?? null,
      duration: e.duration,
      query: e.query ?? null,
      url: e.url ?? null,
      device: e.device,
      location: e.location,
      ...place
    }));

    await insertEvents(rows.filter(r => r.type !== HEARTBEAT));
    const { open, closed } = presenceFrom(rows);
    await touchPresence(open);
    await removePresence(closed);

    res.json({ success: true, accepted: rows.length });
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

/** ?days=7|30|90|365 (default 30). Anything else is a mistake worth reporting, not silently ignoring. */
function parseDays(req, fallback) {
  if (req.query.days === undefined) return fallback;
  const days = Number(req.query.days);
  return PERIODS.includes(days) ? days : null;
}
const badDays = res => res.status(400).json({ success: false, error: `days must be one of ${PERIODS.join(', ')}` });

// GET /api/v1/analytics/overview?days=30 — every document together: totals, trend, ranking, audience (admins)
router.get('/overview', requireAdmin, async (req, res, next) => {
  try {
    const days = parseDays(req, 30);
    if (!days) return badDays(res);
    res.json({ success: true, overview: await orgOverview(req.orgId, days) });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/analytics/sessions?days=30[&documentId=][&cursor=] — reading sessions, newest first (admins)
router.get('/sessions', requireAdmin, async (req, res, next) => {
  try {
    const days = parseDays(req, 30);
    if (!days) return badDays(res);
    let cursor = null;
    if (req.query.cursor !== undefined) {
      const m = /^(\d{1,18})_(\d{1,18})$/.exec(String(req.query.cursor));
      if (!m) return res.status(400).json({ success: false, error: 'Invalid cursor' });
      cursor = { us: m[1], id: m[2] };
    }
    const documentId = req.query.documentId ? String(req.query.documentId) : null;
    res.json({ success: true, ...(await sessionsPage(req.orgId, days, { documentId, cursor })) });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/analytics/live — who has a document open right now (admins)
router.get('/live', requireAdmin, async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, visitors: await liveVisitors(req.orgId) });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/analytics/documents/:id[?days=] — one document's engagement, for a period or all time (admins)
router.get('/documents/:id', requireAdmin, async (req, res, next) => {
  try {
    const days = parseDays(req, null);
    if (days === null && req.query.days !== undefined) return badDays(res);
    const doc = await getDocument(req.orgId, req.params.id);
    if (!doc) return res.status(404).json({ success: false, error: 'Document not found' });
    const since = days ? new Date(periodFor(days).start) : null;
    res.json({ success: true, analytics: await documentMetrics(doc, { since }) });
  } catch (err) {
    next(err);
  }
});

export default router;
