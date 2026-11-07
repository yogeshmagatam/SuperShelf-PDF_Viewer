import express from 'express';
import { db } from '../services/db.js';
import { requireAdmin } from './auth.js';
import { CsvSanitizer } from '../services/csvSanitizer.js';

const router = express.Router();

// POST /api/v1/leads - Ingest captured lead (Public viewer lead capture gate)
router.post('/', (req, res) => {
  try {
    const {
      documentId,
      name,
      email,
      company = '',
      role = '',
      page = 1
    } = req.body;

    if (!documentId || !email) {
      return res.status(400).json({ success: false, error: 'documentId and email are required' });
    }

    const doc = db.getDocument(documentId);
    const documentTitle = doc ? doc.title : 'Document ' + documentId;

    const lead = db.saveLead({
      documentId,
      documentTitle,
      name: name || email.split('@')[0],
      email,
      company,
      role,
      capturedAtPage: parseInt(page, 10) || 1
    });

    // Increment document lead count
    if (doc) {
      doc.leadCount = (doc.leadCount || 0) + 1;
      db.saveDocument(doc);
    }

    // Log telemetry event
    db.logAnalyticsEvent({
      documentId,
      type: 'lead_captured',
      email,
      page: parseInt(page, 10) || 1
    });

    res.status(201).json({ success: true, lead });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/v1/leads - Get leads list (Admin only)
router.get('/', requireAdmin, (req, res) => {
  try {
    const { documentId } = req.query;
    const leads = db.getLeads(documentId || null);
    res.json({ success: true, leads });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/v1/leads/export - Export leads to CSV with Formula Injection defense (Admin only)
router.get('/export', requireAdmin, (req, res) => {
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
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
