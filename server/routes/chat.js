import express from 'express';
import { z } from 'zod';
import { AiService } from '../services/aiService.js';
import { getDocumentById } from '../repos/documents.js';
import { TokenService } from '../services/tokenService.js';
import { resolveCaller } from './auth.js';
import { validateBody } from '../http/validate.js';
import { chatLimiter } from '../http/rateLimits.js';

const router = express.Router();

const chatSchema = z.object({
  documentId: z.string().min(1).max(100),
  question: z.string().trim().min(1).max(2000),
  token: z.string().max(4096).optional(),
  conversationHistory: z.array(z.object({
    role: z.string().max(20),
    content: z.string().max(4000)
  })).max(20).optional()
});

// POST /api/v1/chat — ask a question about a document
router.post('/', chatLimiter, validateBody(chatSchema), async (req, res, next) => {
  try {
    const { documentId, question, conversationHistory = [] } = req.body;

    const doc = await getDocumentById(documentId);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    // Private documents: a viewing token for THIS document, or a member of the document's organization.
    if (!doc.isPublic) {
      const token = req.body.token || req.headers['x-viewer-token'];
      const tokenOk = typeof token === 'string' && TokenService.verifyToken(token, documentId).valid;
      const memberOk = resolveCaller(req) === 'session' && req.orgId === doc.orgId;
      if (!tokenOk && !memberOk) {
        return res.status(403).json({
          success: false,
          error: 'Access denied: this document is private. A valid viewing token is required.',
          code: 'AUTH_REQUIRED'
        });
      }
    }

    const response = await AiService.askDocument({ doc, question, conversationHistory });
    res.json({ success: true, ...response });
  } catch (err) {
    next(err);
  }
});

export default router;
