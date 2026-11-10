import express from 'express';
import { requireAdmin } from './auth.js';
import { listAudit } from '../repos/audit.js';

const router = express.Router();

// GET /api/v1/audit?limit=50&before=<id> — activity in the caller's organization, newest first (admins)
router.get('/', requireAdmin, async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 50;
    const before = parseInt(req.query.before, 10) || null;
    const entries = await listAudit(req.orgId, { limit, before });
    res.json({
      success: true,
      entries,
      next: entries.length >= Math.min(Math.max(limit, 1), 200) ? entries[entries.length - 1].id : null
    });
  } catch (err) {
    next(err);
  }
});

export default router;
