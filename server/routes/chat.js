import express from 'express';
import { AiService } from '../services/aiService.js';
import { db } from '../services/db.js';
import { TokenService } from '../services/tokenService.js';
import { verifyAuthToken } from './auth.js';

const router = express.Router();

// POST /api/v1/chat - AI Chat with PDF (Protected for private documents)
router.post('/', async (req, res) => {
  try {
    const { documentId, question, conversationHistory, token } = req.body;
    if (!documentId || !question) {
      return res.status(400).json({ success: false, error: 'documentId and question are required' });
    }

    const doc = db.getDocument(documentId);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    // Access control check for private documents
    if (!doc.isPublic) {
      const candidateToken = token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
      let authorized = false;

      if (candidateToken) {
        const docTokenVerification = TokenService.verifyToken(candidateToken, documentId);
        if (docTokenVerification.valid) {
          authorized = true;
        } else {
          const sessionVerification = verifyAuthToken(candidateToken);
          if (sessionVerification) {
            authorized = true;
          }
        }
      }

      if (!authorized) {
        return res.status(403).json({
          success: false,
          error: 'Access denied: this document is private. A valid SuperShelf token or session is required to chat with this document.',
          code: 'AUTH_REQUIRED'
        });
      }
    }

    const response = await AiService.askDocument({
      documentId,
      question,
      conversationHistory
    });

    res.json({ success: true, ...response });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
