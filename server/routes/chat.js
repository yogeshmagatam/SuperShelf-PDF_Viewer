import express from 'express';
import { AiService } from '../services/aiService.js';

const router = express.Router();

// POST /api/v1/chat - AI Chat with PDF
router.post('/', async (req, res) => {
  try {
    const { documentId, question, conversationHistory } = req.body;
    if (!documentId || !question) {
      return res.status(400).json({ success: false, error: 'documentId and question are required' });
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

