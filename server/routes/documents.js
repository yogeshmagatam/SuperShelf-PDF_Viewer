import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { config } from '../config.js';
import * as documents from '../repos/documents.js';
import { storage } from '../storage/index.js';
import { enqueue } from '../jobs/queue.js';
import { newId } from '../db/ids.js';
import { PdfService } from '../services/pdfService.js';
import { verifyForDocument } from '../services/signingSecrets.js';
import { requireAdmin, requireAccess, resolveCaller } from './auth.js';
import { audit } from '../services/audit.js';
import { validateBody } from '../http/validate.js';
import { assertWithinPlan } from '../billing/limits.js';

const router = express.Router();

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 30 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
      cb(null, true);
    } else {
      cb(Object.assign(new Error('Only PDF files are supported by SuperShelf'), { status: 400 }));
    }
  }
});

// ---------- helpers ----------

const DOMAIN_RE = /^(\*\.)?([a-z0-9-]+\.)+[a-z]{2,}$|^localhost(:\d+)?$/i;

/** Parses "a.com, https://b.org" into ['a.com','b.org'], rejecting anything that is not a hostname. */
function parseDomains(value) {
  if (value === undefined || value === null) return [];
  const raw = Array.isArray(value) ? value : String(value).split(',');
  const out = [];
  for (const entry of raw) {
    const d = String(entry)
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '');
    if (!d) continue;
    if (!DOMAIN_RE.test(d)) throw Object.assign(new Error(`Invalid domain: ${d}`), { status: 400 });
    out.push(d);
  }
  return out;
}

function flag(value, fallback = false) {
  if (value === undefined) return fallback;
  return value === true || value === 'true';
}

function viewerTokenFrom(req) {
  const t = req.query.token ?? req.headers['x-viewer-token'];
  return typeof t === 'string' && t ? t : null;
}

/** API shape for dashboard / API-key callers. `filename` is kept for older clients. */
function fullView(doc) {
  const { storageKey, ...rest } = doc;
  return { ...rest, filename: storageKey };
}

/** Fields a viewer (public link or token holder) may see. */
function publicView(doc) {
  const s = doc.settings || {};
  return {
    id: doc.id,
    title: doc.title,
    numPages: doc.numPages,
    isPublic: doc.isPublic,
    theme: doc.theme,
    accentColor: doc.accentColor,
    settings: {
      allowDownload: Boolean(s.allowDownload),
      allowPrint: Boolean(s.allowPrint),
      preventTextSelection: s.preventTextSelection !== false,
      restrictScreenCapture: s.restrictScreenCapture !== false,
      watermark: s.watermark,
      leadGate: s.leadGate
    }
  };
}

/** Builds the CSP frame-ancestors value for a document. */
function frameAncestorsFor(doc) {
  const sources = ["'self'", ...config.frameAncestors];
  let domains = [];
  try {
    domains = parseDomains(doc.settings?.allowedDomains);
  } catch {
    domains = [];
  }
  for (const d of domains) {
    sources.push(d.startsWith('localhost') ? `http://${d}` : `https://${d}`);
    if (!d.startsWith('*.') && !d.startsWith('localhost')) sources.push(`https://*.${d}`);
  }
  return [...new Set(sources)].join(' ');
}

/** Checks a private document's viewing token. Returns null when access is allowed. */
async function denyViewer(doc, token) {
  if (doc.isPublic) return null;
  if (!token) {
    return {
      status: 401,
      body: {
        success: false,
        error: 'Document is private. A signed SuperShelf token is required.',
        code: 'AUTH_REQUIRED'
      }
    };
  }
  const verification = await verifyForDocument(token, doc);
  if (!verification.valid) {
    return {
      status: 403,
      body: { success: false, error: 'Access denied: the viewing token is invalid or expired.', code: 'TOKEN_INVALID' }
    };
  }
  return null;
}

const notFound = res => res.status(404).json({ success: false, error: 'Document not found' });

// ---------- routes ----------

// GET /api/v1/documents — the caller's organization's documents
router.get('/', requireAccess('documents:read'), async (req, res, next) => {
  try {
    const docs = await documents.listDocuments(req.orgId);
    res.json({ success: true, documents: docs.map(fullView) });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/documents/:id — full metadata for org members/API keys; public fields for viewers
router.get('/:id', async (req, res, next) => {
  try {
    if (resolveCaller(req)) {
      if (req.caller === 'apiKey' && !(req.apiKey.scopes || []).includes('documents:read')) {
        return res.status(403).json({
          success: false,
          error: 'This API key does not have the "documents:read" scope.',
          code: 'INSUFFICIENT_SCOPE'
        });
      }
      const doc = await documents.getDocument(req.orgId, req.params.id);
      if (doc) return res.json({ success: true, document: fullView(doc) });
      // Not in the caller's organization: fall through to viewer rules.
    }

    const doc = await documents.getDocumentById(req.params.id);
    if (!doc) return notFound(res);
    const denied = await denyViewer(doc, viewerTokenFrom(req));
    if (denied) return res.status(denied.status).json(denied.body);
    res.json({ success: true, document: publicView(doc) });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/documents — upload (organization admins)
router.post('/', requireAdmin, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No PDF file uploaded' });
    }
    if (!PdfService.looksLikePdf(req.file.buffer)) {
      return res.status(400).json({ success: false, error: 'The uploaded file is not a valid PDF' });
    }

    // Plan limits: refuse before anything is stored (the error is a 402 with the limit that was hit).
    await assertWithinPlan(req.orgId, { documents: 1, storageBytes: req.file.size });

    const body = req.body || {};
    const title = String(body.title || req.file.originalname.replace(/\.pdf$/i, ''))
      .trim()
      .slice(0, 200);
    const allowedDomains = parseDomains(body.allowedDomains).join(',');
    const pagesBeforeGate = Math.min(Math.max(parseInt(body.pagesBeforeGate, 10) || 2, 1), 1000);
    const gateType = body.leadGateType === 'upfront' ? 'upfront' : 'after_pages';

    const docId = newId('doc');
    const safeName =
      req.file.originalname
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/^\.+/, '')
        .slice(-100) || 'document.pdf';
    const storageKey = `${docId}_${safeName}`;

    // Page count is quick and the dashboard needs it now; text extraction runs in the background.
    const numPages = await PdfService.countPages(req.file.buffer);
    await storage.put(storageKey, req.file.buffer, 'application/pdf');

    const doc = await documents.createDocument({
      id: docId,
      orgId: req.orgId,
      title: title || 'Untitled document',
      storageKey,
      fileSize: req.file.size,
      numPages,
      isPublic: flag(body.isPublic),
      status: 'processing',
      settings: {
        allowDownload: flag(body.allowDownload),
        allowPrint: flag(body.allowPrint),
        preventTextSelection: flag(body.preventTextSelection, true),
        restrictScreenCapture: flag(body.restrictScreenCapture, true),
        allowedDomains,
        watermark: {
          enabled: flag(body.watermarkEnabled),
          text: String(body.watermarkText || 'CONFIDENTIAL').slice(0, 120),
          opacity: 0.15,
          angle: -30
        },
        leadGate: {
          enabled: flag(body.leadGateEnabled),
          gateType,
          pagesBeforeGate,
          title: 'Unlock Full Document',
          description: 'Enter your contact details to continue reading.',
          buttonText: 'Continue Reading',
          requireCompany: true
        }
      }
    });

    await enqueue('document.process', { documentId: doc.id });
    await audit(req, 'document.upload', {
      targetType: 'document',
      targetId: doc.id,
      meta: { title: doc.title, fileSize: doc.fileSize }
    });
    res.status(201).json({ success: true, document: fullView(doc) });
  } catch (err) {
    next(err);
  }
});

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const patchSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  isPublic: z.boolean().optional(),
  theme: z.enum(['dark', 'light']).optional(),
  accentColor: hexColor.optional(),
  settings: z
    .object({
      allowDownload: z.boolean().optional(),
      allowPrint: z.boolean().optional(),
      preventTextSelection: z.boolean().optional(),
      restrictScreenCapture: z.boolean().optional(),
      allowedDomains: z.union([z.string().max(2000), z.array(z.string().max(253)).max(50)]).optional(),
      watermark: z
        .object({
          enabled: z.boolean().optional(),
          text: z.string().max(120).optional(),
          opacity: z.number().min(0).max(1).optional(),
          angle: z.number().min(-180).max(180).optional()
        })
        .optional(),
      leadGate: z
        .object({
          enabled: z.boolean().optional(),
          gateType: z.enum(['upfront', 'after_pages', 'none']).optional(),
          pagesBeforeGate: z.number().int().min(1).max(1000).optional(),
          title: z.string().max(200).optional(),
          description: z.string().max(1000).optional(),
          buttonText: z.string().max(60).optional(),
          requireCompany: z.boolean().optional()
        })
        .optional()
    })
    .optional()
}); // unknown keys (id, filename, counters, ...) are stripped

// PATCH /api/v1/documents/:id — update editable metadata and settings (organization admins)
router.patch('/:id', requireAdmin, validateBody(patchSchema), async (req, res, next) => {
  try {
    const doc = await documents.getDocument(req.orgId, req.params.id);
    if (!doc) return notFound(res);

    const { settings: settingsUpdate = {}, ...editable } = req.body;
    const settings = { ...doc.settings };
    for (const [key, value] of Object.entries(settingsUpdate)) {
      if (key === 'allowedDomains') {
        settings.allowedDomains = parseDomains(value).join(',');
      } else if (key === 'watermark' || key === 'leadGate') {
        settings[key] = { ...(doc.settings?.[key] || {}), ...value };
      } else {
        settings[key] = value;
      }
    }

    const updated = await documents.updateDocument(req.orgId, doc.id, { ...editable, settings });
    await audit(req, 'document.update', {
      targetType: 'document',
      targetId: doc.id,
      meta: { fields: [...Object.keys(editable), ...Object.keys(settingsUpdate).map(k => 'settings.' + k)] }
    });
    res.json({ success: true, document: fullView(updated) });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/documents/:id — delete (organization admins)
router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const doc = await documents.deleteDocument(req.orgId, req.params.id);
    if (!doc) return notFound(res);
    // The row is gone (and with it every way to reach the file); remove the file in the background.
    await enqueue('storage.delete', { key: doc.storageKey });
    await audit(req, 'document.delete', { targetType: 'document', targetId: doc.id, meta: { title: doc.title } });
    res.json({ success: true, message: 'Document deleted successfully' });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/documents/:id/view — stream the PDF to the viewer after access checks
router.get('/:id/view', async (req, res, next) => {
  try {
    const doc = await documents.getDocumentById(req.params.id);
    if (!doc) return notFound(res);

    const denied = await denyViewer(doc, viewerTokenFrom(req) || req.headers.authorization?.replace(/^Bearer\s+/i, ''));
    if (denied) return res.status(denied.status).json(denied.body);

    const file = await storage.stream(doc.storageKey);
    if (!file) {
      return res.status(404).json({ success: false, error: 'Document file is missing' });
    }

    res.setHeader('Content-Security-Policy', `frame-ancestors ${frameAncestorsFor(doc)};`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'private, no-store');
    if (file.size) res.setHeader('Content-Length', String(file.size));

    await documents.incrementViewCount(doc.id);
    file.body.on('error', next).pipe(res);
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/documents/:id/download — download, if the document or token allows it
router.get('/:id/download', async (req, res, next) => {
  try {
    const doc = await documents.getDocumentById(req.params.id);
    if (!doc) return notFound(res);

    const token = viewerTokenFrom(req);
    const denied = await denyViewer(doc, token);
    if (denied) return res.status(denied.status).json(denied.body);

    let downloadAllowed = Boolean(doc.settings?.allowDownload);
    if (token) {
      const verification = await verifyForDocument(token, doc);
      if (verification.valid) downloadAllowed = Boolean(verification.payload.allowDownload);
    }
    if (!downloadAllowed) {
      return res
        .status(403)
        .json({ success: false, error: 'Download disabled by document security policy', code: 'DOWNLOAD_FORBIDDEN' });
    }

    const file = await storage.stream(doc.storageKey);
    if (!file) return res.status(404).json({ success: false, error: 'File not found' });

    const safeTitle = String(doc.title || 'document')
      .replace(/[^\w .-]/g, '_')
      .slice(0, 120);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.pdf"`);
    if (file.size) res.setHeader('Content-Length', String(file.size));
    file.body.on('error', next).pipe(res);
  } catch (err) {
    next(err);
  }
});

export { parseDomains, frameAncestorsFor, publicView };
export default router;
