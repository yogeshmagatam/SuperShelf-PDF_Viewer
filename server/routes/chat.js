import express from 'express';
import { z } from 'zod';
import { assistant, AiLimitError } from '../services/aiService.js';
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
  conversationHistory: z
    .array(
      z.object({
        role: z.string().max(20),
        content: z.string().max(4000)
      })
    )
    .max(20)
    .optional()
});

/**
 * Loads the document and checks the caller may chat with it.
 * Private documents need a viewing token for THIS document, or a member of the document's organization.
 * Returns { doc } or { error: { status, body } }.
 */
async function authorize(req) {
  const { documentId } = req.body;
  const doc = await getDocumentById(documentId);
  if (!doc) return { error: { status: 404, body: { success: false, error: 'Document not found' } } };

  if (!doc.isPublic) {
    const token = req.body.token || req.headers['x-viewer-token'];
    const tokenOk = typeof token === 'string' && TokenService.verifyToken(token, documentId).valid;
    const memberOk = resolveCaller(req) === 'session' && req.orgId === doc.orgId;
    if (!tokenOk && !memberOk) {
      return {
        error: {
          status: 403,
          body: {
            success: false,
            error: 'Access denied: this document is private. A valid viewing token is required.',
            code: 'AUTH_REQUIRED'
          }
        }
      };
    }
  }
  return { doc };
}

// POST /api/v1/chat — ask a question about a document (JSON response)
router.post('/', chatLimiter, validateBody(chatSchema), async (req, res, next) => {
  try {
    const { doc, error } = await authorize(req);
    if (error) return res.status(error.status).json(error.body);

    const result = await assistant.answer({
      doc,
      question: req.body.question,
      history: req.body.conversationHistory
    });
    res.json({ success: true, ...result });
  } catch (err) {
    if (err instanceof AiLimitError) {
      return res.status(429).json({ success: false, error: err.message, code: err.code });
    }
    next(err);
  }
});

// POST /api/v1/chat/stream — same, as a server-sent event stream:
//   event: delta  data: {"text": "..."}      (repeated)
//   event: done   data: {"answer", "citations", "mode", ...}
//   event: error  data: {"error": "..."}
router.post('/stream', chatLimiter, validateBody(chatSchema), async (req, res, next) => {
  try {
    const { doc, error } = await authorize(req);
    if (error) return res.status(error.status).json(error.body);

    res.status(200).set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no' // tell nginx not to buffer the stream
    });
    res.flushHeaders();

    const send = (event, data) => {
      if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    // Stop paying for tokens if the reader goes away.
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) controller.abort();
    });

    try {
      const result = await assistant.answer({
        doc,
        question: req.body.question,
        history: req.body.conversationHistory,
        signal: controller.signal,
        onDelta: text => send('delta', { text })
      });
      send('done', result);
    } catch (err) {
      if (!controller.signal.aborted) {
        if (!(err instanceof AiLimitError)) (req.log || console).error({ err }, 'chat stream failed');
        send('error', {
          error: err instanceof AiLimitError ? err.message : 'Something went wrong. Please try again.',
          code: err.code
        });
      }
    }
    res.end();
  } catch (err) {
    next(err);
  }
});

export default router;
