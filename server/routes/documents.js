import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { db } from '../services/db.js';
import { PdfService } from '../services/pdfService.js';
import { TokenService } from '../services/tokenService.js';
import { requireAdmin } from './auth.js';

const router = express.Router();

const EDITABLE_DOCUMENT_FIELDS = ['title', 'isPublic', 'theme', 'accentColor'];

// Multer upload config for PDFs
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are supported by SuperShelf'));
    }
  }
});

// GET /api/v1/documents - List all documents
router.get('/', (req, res) => {
  try {
    const documents = db.getDocuments();
    res.json({ success: true, documents });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/v1/documents/:id - Single document metadata
router.get('/:id', (req, res) => {
  try {
    const doc = db.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }
    res.json({ success: true, document: doc });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/v1/documents - Upload document (Admin only)
router.post('/', requireAdmin, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No PDF file uploaded' });
    }

    const {
      title = req.file.originalname.replace(/\.pdf$/i, ''),
      isPublic = 'false',
      allowDownload = 'false',
      allowPrint = 'false',
      preventTextSelection = 'true',
      restrictScreenCapture = 'true',
      allowedDomains = 'opencs.in',
      watermarkText = '',
      watermarkEnabled = 'false',
      leadGateEnabled = 'false',
      leadGateType = 'after_pages',
      pagesBeforeGate = '2'
    } = req.body;

    // Inspect PDF buffer
    const parsed = await PdfService.inspectPdf(req.file.buffer);
    const docId = 'doc_' + Math.random().toString(36).substring(2, 10);
    const filename = `${docId}_${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

    // Write file to uploads directory
    PdfService.ensureUploadsDir();
    const filePath = PdfService.getFilePath(filename);
    fs.writeFileSync(filePath, req.file.buffer);

    const newDoc = {
      id: docId,
      title: title || req.file.originalname,
      filename,
      fileSize: req.file.size,
      numPages: parsed.numPages || 1,
      isPublic: isPublic === 'true' || isPublic === true,
      theme: 'dark',
      accentColor: '#6366f1',
      settings: {
        allowDownload: allowDownload === 'true' || allowDownload === true,
        allowPrint: allowPrint === 'true' || allowPrint === true,
        preventTextSelection: preventTextSelection === 'true' || preventTextSelection === true,
        restrictScreenCapture: restrictScreenCapture === 'true' || restrictScreenCapture === true,
        allowedDomains: allowedDomains || 'opencs.in',
        watermark: {
          enabled: watermarkEnabled === 'true' || watermarkEnabled === true,
          text: watermarkText || 'CONFIDENTIAL',
          opacity: 0.15,
          angle: -30
        },
        leadGate: {
          enabled: leadGateEnabled === 'true' || leadGateEnabled === true,
          gateType: leadGateType,
          pagesBeforeGate: parseInt(pagesBeforeGate, 10) || 2,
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
    console.error('Upload error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// PATCH /api/v1/documents/:id - Update document settings & metadata (Admin only)
router.patch('/:id', requireAdmin, (req, res) => {
  try {
    const doc = db.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    // Only editable metadata may be changed. Server-owned fields (id, filename,
    // fileSize, numPages, counters, timestamps) are never taken from the request —
    // overwriting `filename` would let the view endpoint stream arbitrary files.
    const updates = req.body || {};
    const editable = {};
    for (const key of EDITABLE_DOCUMENT_FIELDS) {
      if (updates[key] !== undefined) editable[key] = updates[key];
    }
    if (editable.title !== undefined && (typeof editable.title !== 'string' || !editable.title.trim())) {
      return res.status(400).json({ success: false, error: 'title must be a non-empty string' });
    }
    if (editable.isPublic !== undefined) editable.isPublic = editable.isPublic === true || editable.isPublic === 'true';

    const settingsUpdate = updates.settings && typeof updates.settings === 'object' ? updates.settings : {};
    const updatedDoc = {
      ...doc,
      ...editable,
      settings: {
        ...doc.settings,
        ...settingsUpdate
      }
    };

    db.saveDocument(updatedDoc);
    res.json({ success: true, document: updatedDoc });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/v1/documents/:id - Delete document (Admin only)
router.delete('/:id', requireAdmin, (req, res) => {
  try {
    const doc = db.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    // Try deleting physical file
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
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/v1/documents/:id/view - Secure view verification and binary streaming
router.get('/:id/view', (req, res) => {
  try {
    const doc = db.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    const token = req.query.token || req.headers.authorization?.replace(/^Bearer\s+/i, '');

    // Access control check
    if (!doc.isPublic) {
      if (!token) {
        return res.status(401).json({
          success: false,
          error: 'Document is private. A signed SuperShelf token is required.',
          code: 'AUTH_REQUIRED'
        });
      }

      const verification = TokenService.verifyToken(token, doc.id);
      if (!verification.valid) {
        return res.status(403).json({
          success: false,
          error: `Access Denied: ${verification.error}`,
          code: 'TOKEN_INVALID'
        });
      }
    }

    const filePath = PdfService.getFilePath(doc.filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'Document binary file missing on storage server' });
    }

    // Stream PDF file with CSP frame-ancestors permitting opencs.in & allowed origins
    const allowed = doc.settings?.allowedDomains || 'opencs.in';
    const domainList = allowed.split(',').map(d => d.trim().replace(/^https?:\/\//, '')).filter(Boolean);
    const frameAncestors = ["'self'", 'http://localhost:*', ...domainList.map(d => `https://${d} https://*.${d}`)].join(' ');
    
    res.setHeader('Content-Security-Policy', `frame-ancestors ${frameAncestors};`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(doc.filename)}"`);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    
    // Increment view count
    doc.viewCount = (doc.viewCount || 0) + 1;
    db.saveDocument(doc);

    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  } catch (err) {
    console.error('View streaming error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/v1/documents/:id/download - Direct download (if authorized)
router.get('/:id/download', (req, res) => {
  try {
    const doc = db.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    const token = req.query.token;

    // Check if document allows download
    let downloadAllowed = doc.settings?.allowDownload;

    // If private or token provided, token can grant download permission
    if (token) {
      const verification = TokenService.verifyToken(token, doc.id);
      if (verification.valid && verification.payload.allowDownload) {
        downloadAllowed = true;
      }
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

    res.download(filePath, `${doc.title}.pdf`);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;

