import express from 'express';
import { db } from '../services/db.js';
import { z } from 'zod';
import { requireAdmin } from './auth.js';
import { Email } from '../domain/email.js';
import { validateBody } from '../http/validate.js';
import { leadLimiter } from '../http/rateLimits.js';
import { CsvSanitizer } from '../services/csvSanitizer.js';

const router = express.Router();

const leadSchema = z.object({
  documentId: z.string().min(1).max(100),
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().max(254),
  company: z.string().trim().max(200).default(''),
  role: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1)
});

// POST /api/v1/leads — lead capture gate submission (public, rate limited)
router.post('/', leadLimiter, validateBody(leadSchema), (req, res, next) => {
  try {
    const { documentId, name, company, role, page } = req.body;

    let email;
    try {
      email = new Email(req.body.email).value;
    } catch {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address' });
    }

    const doc = db.getDocument(documentId);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    const lead = db.saveLead({
      documentId,
      documentTitle: doc.title,
      name: name || email.split('@')[0],
      email,
      company,
      role,
      capturedAtPage: page
    });

    db.saveDocument({ id: doc.id, leadCount: (doc.leadCount || 0) + 1 });

    db.logAnalyticsEvent({ documentId, type: 'lead_captured', page });

    // The viewer only needs to know it worked; lead data stays with admins.
    res.status(201).json({ success: true, lead: { id: lead.id, email } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/leads - Get leads list (Admin only)
router.get('/', requireAdmin, (req, res, next) => {
  try {
    const { documentId } = req.query;
    const leads = db.getLeads(documentId || null);
    res.json({ success: true, leads });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/leads/export - Export leads to CSV with Formula Injection defense (Admin only)
router.get('/export', requireAdmin, (req, res, next) => {
  try {
    const { documentId } = req.query;
    const leads = db.getLeads(documentId || null);

    const headers = ['ID', 'Document ID', 'Document Title', 'Name', 'Email', 'Company', 'Role', 'Page Captured', 'Created At'];
    const headerRow = headers.map(h => `"${h}"`).join(',');

    const rows = leads.map(l => CsvSanitizer.toCsvRow([
      l.id,
      l.documentId,
      l.documentTitle || '',
      l.name || '',
      l.email,
      l.company || '',
      l.role || '',
      l.capturedAtPage,
      l.createdAt
    ]));

    const csvContent = [headerRow, ...rows].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="supershelf-leads-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csvContent);
  } catch (err) {
    next(err);
  }
});

export default router;
