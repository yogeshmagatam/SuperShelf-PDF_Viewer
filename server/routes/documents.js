import express from 'express';
import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../services/db.js';
import { PdfService } from '../services/pdfService.js';
import { TokenService } from '../services/tokenService.js';
import { requireAdmin, requireAuthOrApiKey, resolveCaller } from './auth.js';
import { validateBody } from '../http/validate.js';

const router = express.Router();

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 30 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
      cb(null, true);
    } else {
      const err = new Error('Only PDF files are supported by SuperShelf');
      err.status = 400;
      cb(err);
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
    const d = String(entry).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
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
  try { domains = parseDomains(doc.settings?.allowedDomains); } catch { domains = []; }
  for (const d of domains) {
    sources.push(d.startsWith('localhost') ? `http://${d}` : `https://${d}`);
    if (!d.startsWith('*.') && !d.startsWith('localhost')) sources.push(`https://*.${d}`);
  }
  return [...new Set(sources)].join(' ');
}

/** Checks a private document's viewing token. Returns null when access is allowed. */
function denyViewer(doc, token) {
  if (doc.isPublic) return null;
  if (!token) {
    return { status: 401, body: { success: false, error: 'Document is private. A signed SuperShelf token is required.', code: 'AUTH_REQUIRED' } };
  }
  const verification = TokenService.verifyToken(token, doc.id);
  if (!verification.valid) {
    return { status: 403, body: { success: false, error: 'Access denied: the viewing token is invalid or expired.', code: 'TOKEN_INVALID' } };
  }
  return null;
}

// ---------- routes ----------

// GET /api/v1/documents — list documents (signed-in users and API keys only)
router.get('/', requireAuthOrApiKey, (req, res, next) => {
  try {
    res.json({ success: true, documents: db.getDocuments() });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/documents/:id — full metadata for users/API keys; public fields for viewers
router.get('/:id', (req, res, next) => {
  try {
    const doc = db.getDocument(req.params.id);
    const caller = resolveCaller(req);

    if (caller) {
      if (!doc) return res.status(404).json({ success: false, error: 'Document not found' });
      return res.json({ success: true, document: doc });
    }

    if (!doc) return res.status(404).json({ success: false, error: 'Document not found' });
    const denied = denyViewer(doc, viewerTokenFrom(req));
    if (denied) return res.status(denied.status).json(denied.body);
    res.json({ success: true, document: publicView(doc) });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/documents — upload (admin only)
router.post('/', requireAdmin, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No PDF file uploaded' });
    }
    if (!PdfService.looksLikePdf(req.file.buffer)) {
      return res.status(400).json({ success: false, error: 'The uploaded file is not a valid PDF' });
    }

    const body = req.body || {};
    const title = String(body.title || req.file.originalname.replace(/\.pdf$/i, '')).trim().slice(0, 200);
    const allowedDomains = parseDomains(body.allowedDomains).join(',');
    const pagesBeforeGate = Math.min(Math.max(parseInt(body.pagesBeforeGate, 10) || 2, 1), 1000);
    const gateType = body.leadGateType === 'upfront' ? 'upfront' : 'after_pages';

    const parsed = await PdfService.inspectPdf(req.file.buffer);
    const docId = 'doc_' + crypto.randomBytes(8).toString('hex');
    const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100);
    const filename = `${docId}_${safeName}`;

    PdfService.ensureUploadsDir();
    fs.writeFileSync(PdfService.getFilePath(filename), req.file.buffer);

    const newDoc = {
      id: docId,
      title: title || 'Untitled document',
      filename,
      fileSize: req.file.size,
      numPages: parsed.numPages || 1,
      isPublic: flag(body.isPublic),
      theme: 'dark',
      accentColor: '#6366f1',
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
      },
      viewCount: 0,
      leadCount: 0,
      createdAt: new Date().toISOString()
    };

    db.saveDocument(newDoc);
    res.status(201).json({ success: true, document: newDoc });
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
  settings: z.object({
    allowDownload: z.boolean().optional(),
    allowPrint: z.boolean().optional(),
    preventTextSelection: z.boolean().optional(),
    restrictScreenCapture: z.boolean().optional(),
    allowedDomains: z.union([z.string().max(2000), z.array(z.string().max(253)).max(50)]).optional(),
    watermark: z.object({
      enabled: z.boolean().optional(),
      text: z.string().max(120).optional(),
      opacity: z.number().min(0).max(1).optional(),
      angle: z.number().min(-180).max(180).optional()
    }).optional(),
    leadGate: z.object({
      enabled: z.boolean().optional(),
      gateType: z.enum(['upfront', 'after_pages', 'none']).optional(),
      pagesBeforeGate: z.number().int().min(1).max(1000).optional(),
      title: z.string().max(200).optional(),
      description: z.string().max(1000).optional(),
      buttonText: z.string().max(60).optional(),
      requireCompany: z.boolean().optional()
    }).optional()
  }).optional()
}); // unknown keys (id, filename, counters, ...) are stripped

// PATCH /api/v1/documents/:id — update editable metadata and settings (admin only)
router.patch('/:id', requireAdmin, validateBody(patchSchema), (req, res, next) => {
  try {
    const doc = db.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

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

    const updatedDoc = { ...doc, ...editable, settings };
    db.saveDocument(updatedDoc);
    res.json({ success: true, document: updatedDoc });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/documents/:id — delete (admin only)
router.delete('/:id', requireAdmin, (req, res, next) => {
  try {
    const doc = db.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    const filePath = PdfService.getFilePath(doc.filename);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (e) {
        console.warn('Could not delete physical file', e.message);
      }
    }

    db.deleteDocument(req.params.id);
    res.json({ success: true, message: 'Document deleted successfully' });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/documents/:id/view — stream the PDF to the viewer after access checks
router.get('/:id/view', (req, res, next) => {
  try {
    const doc = db.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    const denied = denyViewer(doc, viewerTokenFrom(req) || req.headers.authorization?.replace(/^Bearer\s+/i, ''));
    if (denied) return res.status(denied.status).json(denied.body);

    const filePath = PdfService.getFilePath(doc.filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'Document file is missing' });
    }

    res.setHeader('Content-Security-Policy', `frame-ancestors ${frameAncestorsFor(doc)};`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'private, no-store');

    db.saveDocument({ id: doc.id, viewCount: (doc.viewCount || 0) + 1 });

    fs.createReadStream(filePath).on('error', next).pipe(res);
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/documents/:id/download — download, if the document or token allows it
router.get('/:id/download', (req, res, next) => {
  try {
    const doc = db.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    const token = viewerTokenFrom(req);
    const denied = denyViewer(doc, token);
    if (denied) return res.status(denied.status).json(denied.body);

    let downloadAllowed = Boolean(doc.settings?.allowDownload);
    if (token) {
      const verification = TokenService.verifyToken(token, doc.id);
      if (verification.valid) downloadAllowed = Boolean(verification.payload.allowDownload);
    }

    if (!downloadAllowed) {
      return res.status(403).json({
        success: false,
        error: 'Download disabled by document security policy',
        code: 'DOWNLOAD_FORBIDDEN'
      });
    }

    const filePath = PdfService.getFilePath(doc.filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'File not found' });
    }

    const safeTitle = String(doc.title || 'document').replace(/[^\w .-]/g, '_').slice(0, 120);
    res.download(filePath, `${safeTitle}.pdf`);
  } catch (err) {
    next(err);
  }
});

export { parseDomains, frameAncestorsFor, publicView };
export default router;
