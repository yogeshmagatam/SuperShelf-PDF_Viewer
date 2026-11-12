import express from 'express';
import { z } from 'zod';
import { TokenService } from '../services/tokenService.js';
import { getDocument } from '../repos/documents.js';
import { mintToken, verifyViewerToken } from '../services/signingSecrets.js';
import { requireAccess } from './auth.js';
import { validateBody } from '../http/validate.js';

const router = express.Router();

/** Signed-in members (non-admins) may only mint short tokens that follow the document's own policy. */
const MEMBER_MAX_TTL_SECONDS = 3600;

const generateSchema = z.object({
  documentId: z.string().min(1).max(100),
  expiresInSeconds: z.coerce.number().int().min(1).max(TokenService.MAX_TTL_SECONDS).default(86400),
  allowDownload: z.boolean().default(false),
  allowPrint: z.boolean().default(false),
  userEmail: z.string().max(254).default(''),
  watermarkText: z.string().max(200).default('')
});

// POST /api/v1/tokens/generate — create a viewing token for a document in the caller's organization
router.post('/generate', requireAccess('tokens:create'), validateBody(generateSchema), async (req, res, next) => {
  try {
    const { documentId, userEmail, watermarkText } = req.body;
    let { expiresInSeconds, allowDownload, allowPrint } = req.body;

    const doc = await getDocument(req.orgId, documentId);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    // API keys (your backend) and org admins choose permissions freely. Members cannot
    // grant themselves more than the document allows, and only get short-lived tokens.
    const trusted = Boolean(req.apiKey) || req.user?.role === 'admin';
    if (!trusted) {
      allowDownload = allowDownload && Boolean(doc.settings?.allowDownload);
      allowPrint = allowPrint && Boolean(doc.settings?.allowPrint);
      expiresInSeconds = Math.min(expiresInSeconds, MEMBER_MAX_TTL_SECONDS);
    }

    const token = await mintToken(req.orgId, {
      documentId,
      expiresInSeconds,
      allowDownload,
      allowPrint,
      userEmail,
      watermarkText
    });

    res.json({
      success: true,
      token,
      documentId,
      expiresAt: new Date(Date.now() + expiresInSeconds * 1000).toISOString(),
      permissions: { allowDownload, allowPrint }
    });
  } catch (err) {
    next(err);
  }
});

const verifySchema = z.object({
  token: z.string().min(1).max(4096),
  documentId: z.string().max(100).optional()
});

// POST /api/v1/tokens/verify — check a viewing token
router.post('/verify', validateBody(verifySchema), async (req, res, next) => {
  try {
    const result = await verifyViewerToken(req.body.token, req.body.documentId || null);
    if (!result.valid) {
      return res.status(403).json({ success: false, error: result.error });
    }
    res.json({ success: true, payload: result.payload });
  } catch (err) {
    next(err);
  }
});

export default router;
