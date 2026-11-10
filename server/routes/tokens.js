import express from 'express';
import { TokenService } from '../services/tokenService.js';
import { db } from '../services/db.js';
import { verifyAuthToken } from './auth.js';
import { ApiKeyService } from '../services/apiKeyService.js';

const router = express.Router();
const apiKeyService = new ApiKeyService(db);

function requireTokenGenerationAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  const rawToken = authHeader?.replace(/^Bearer\s+/i, '');
  const apiKey = req.headers['x-api-key'] || (rawToken?.startsWith('ss_live_') ? rawToken : null);

  if (apiKey && apiKeyService.validateKey(apiKey)) {
    return next();
  }

  if (rawToken) {
    const verified = verifyAuthToken(rawToken);
    if (verified) {
      req.user = verified;
      return next();
    }
  }

  return res.status(401).json({
    success: false,
    error: 'Authentication required to generate viewing tokens. Please provide a valid Bearer token or X-API-Key header.'
  });
}

// POST /api/v1/tokens/generate - Generate viewing token (Requires Auth or API Key)
router.post('/generate', requireTokenGenerationAuth, (req, res) => {
  try {
    const {
      documentId,
      expiresInSeconds = 86400,
      allowDownload = false,
      allowPrint = false,
      userEmail = '',
      watermarkText = ''
    } = req.body;

    if (!documentId) {
      return res.status(400).json({ success: false, error: 'documentId is required' });
    }

    const doc = db.getDocument(documentId);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    const ttl = Number(expiresInSeconds);
    if (!Number.isInteger(ttl) || ttl <= 0 || ttl > TokenService.MAX_TTL_SECONDS) {
      return res.status(400).json({
        success: false,
        error: `expiresInSeconds must be an integer between 1 and ${TokenService.MAX_TTL_SECONDS}`
      });
    }

    const token = TokenService.generateToken({
      documentId,
      expiresInSeconds: ttl,
      allowDownload: Boolean(allowDownload),
      allowPrint: Boolean(allowPrint),
      userEmail,
      watermarkText
    });

    const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();

    res.json({
      success: true,
      token,
      documentId,
      expiresAt,
      permissions: {
        allowDownload: Boolean(allowDownload),
        allowPrint: Boolean(allowPrint)
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/v1/tokens/verify - Validate token
router.post('/verify', (req, res) => {
  try {
    const { token, documentId } = req.body;
    if (!token) {
      return res.status(400).json({ success: false, error: 'Token is required' });
    }

    const result = TokenService.verifyToken(token, documentId);
    if (!result.valid) {
      return res.status(403).json({ success: false, error: result.error });
    }

    res.json({ success: true, payload: result.payload });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
