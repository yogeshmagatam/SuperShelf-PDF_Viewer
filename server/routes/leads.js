import express from 'express';
import { z } from 'zod';
import { requireAdmin } from './auth.js';
import { Email } from '../domain/email.js';
import { validateBody } from '../http/validate.js';
import { leadLimiter } from '../http/rateLimits.js';
import { CsvSanitizer } from '../services/csvSanitizer.js';
import { getDocumentById, incrementLeadCount } from '../repos/documents.js';
import { createLead, listLeads } from '../repos/leads.js';
import { insertEvents } from '../repos/analytics.js';
import { emit } from '../services/webhookService.js';

const router = express.Router();

const leadSchema = z.object({
  documentId: z.string().min(1).max(100),
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().max(254),
  company: z.string().trim().max(200).default(''),
  role: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  sessionId: z.string().max(64).optional()
});

// POST /api/v1/leads — lead capture gate submission (public, rate limited)
router.post('/', leadLimiter, validateBody(leadSchema), async (req, res, next) => {
  try {
    const { documentId, name, company, role, page } = req.body;

    let email;
    try {
      email = new Email(req.body.email).value;
    } catch {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address' });
    }

    const doc = await getDocumentById(documentId);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    const lead = await createLead({
      orgId: doc.orgId,
      documentId,
      documentTitle: doc.title,
      name: name || email.split('@')[0],
      email,
      company,
      role,
      capturedAtPage: page
    });
    await incrementLeadCount(doc.id);
    await insertEvents([
      {
        orgId: doc.orgId,
        documentId,
        sessionId: req.body.sessionId || lead.id,
        type: 'lead_captured',
        page
      }
    ]);

    await emit(doc.orgId, 'lead.captured', {
      leadId: lead.id,
      documentId,
      documentTitle: doc.title,
      name: lead.name,
      email,
      company,
      role,
      page
    });

    // The viewer only needs to know it worked; lead data stays with the organization.
    res.status(201).json({ success: true, lead: { id: lead.id, email } });
  } catch (err) {
    next(err);
  }
});

function documentFilter(req) {
  const id = req.query.documentId;
  return typeof id === 'string' && id ? id.slice(0, 100) : null;
}

// GET /api/v1/leads — the organization's leads (admins)
router.get('/', requireAdmin, async (req, res, next) => {
  try {
    res.json({ success: true, leads: await listLeads(req.orgId, documentFilter(req)) });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/leads/export — CSV export with formula-injection defence (admins)
router.get('/export', requireAdmin, async (req, res, next) => {
  try {
    const leads = await listLeads(req.orgId, documentFilter(req));

    const headers = [
      'ID',
      'Document ID',
      'Document Title',
      'Name',
      'Email',
      'Company',
      'Role',
      'Page Captured',
      'Created At'
    ];
    const headerRow = headers.map(h => `"${h}"`).join(',');
    const rows = leads.map(l =>
      CsvSanitizer.toCsvRow([
        l.id,
        l.documentId || '',
        l.documentTitle || '',
        l.name || '',
        l.email,
        l.company || '',
        l.role || '',
        l.capturedAtPage,
        new Date(l.createdAt).toISOString()
      ])
    );

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="supershelf-leads-${new Date().toISOString().slice(0, 10)}.csv"`
    );
    res.send([headerRow, ...rows].join('\n'));
  } catch (err) {
    next(err);
  }
});

export default router;
