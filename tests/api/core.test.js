import crypto from 'crypto';
import { describe, it, expect, beforeAll } from 'vitest';
import app from '../../server/index.js';
import * as documents from '../../server/repos/documents.js';
import * as leadsRepo from '../../server/repos/leads.js';
import * as analytics from '../../server/repos/analytics.js';
import * as orgs from '../../server/repos/orgs.js';
import * as usersRepo from '../../server/repos/users.js';
import { storage } from '../../server/storage/index.js';
import { drain, enqueue, registerJob } from '../../server/jobs/queue.js';
import { sessions } from '../../server/services/container.js';
import { TokenService } from '../../server/services/tokenService.js';
import { PdfService } from '../../server/services/pdfService.js';
import { DocumentAssistant } from '../../server/services/aiService.js';
import { PasswordHasher } from '../../server/services/passwordHasher.js';
import { call } from '../helpers/http.js';

const SEC_DOC = 'doc_sec_arch_2026';
let defaultOrg;

beforeAll(async () => {
  defaultOrg = await orgs.getDefaultOrg();
});

describe('seed data and database layer', () => {
  it('creates a default organization with seeded documents', async () => {
    expect(defaultOrg).toBeTruthy();
    expect((await documents.listDocuments(defaultOrg.id)).length).toBeGreaterThanOrEqual(3);
  });

  it('seeds the security whitepaper as private with strict settings', async () => {
    const secDoc = await documents.getDocument(defaultOrg.id, SEC_DOC);
    expect(secDoc.isPublic).toBe(false);
    expect(secDoc.settings.allowDownload).toBe(false);
    expect(secDoc.settings.restrictScreenCapture).toBe(true);
    expect(secDoc.settings.allowedDomains).toContain('opencs.in');
    expect(secDoc.settings.leadGate.enabled).toBe(true);
  });
});

describe('storage, inspection and background processing', () => {
  it('stores the PDF and extracts text per page', async () => {
    const secDoc = await documents.getDocument(defaultOrg.id, SEC_DOC);
    expect(await storage.exists(secDoc.storageKey)).toBe(true);
    const info = await PdfService.inspectPdf(await storage.get(secDoc.storageKey));
    expect(info.numPages).toBeGreaterThanOrEqual(3);
    expect(info.pages).toHaveLength(info.numPages);
  });

  it('processes queued jobs and marks documents ready', async () => {
    expect(await drain()).toBeGreaterThanOrEqual(3);
    const doc = await documents.getDocument(defaultOrg.id, SEC_DOC);
    expect(doc.status).toBe('ready');
    expect((await documents.getDocumentText(SEC_DOC)).text).toContain('Zero-Trust');
  });

  it('does not retry a failing job beyond maxAttempts', async () => {
    let attempts = 0;
    registerJob('test.flaky', async () => {
      attempts++;
      throw new Error('boom');
    });
    await enqueue('test.flaky', {}, { maxAttempts: 1 });
    await drain();
    expect(attempts).toBe(1);
  });
});

describe('viewing tokens (HMAC-SHA256)', () => {
  it('generates and verifies a token bound to one document', () => {
    const token = TokenService.generateToken({
      documentId: SEC_DOC,
      expiresInSeconds: 3600,
      allowDownload: false,
      userEmail: 'auditor@bigfour.com',
      watermarkText: 'CONFIDENTIAL'
    });
    expect(token).toMatch(/^[^.]+\.[^.]+$/);
    const v = TokenService.verifyToken(token, SEC_DOC);
    expect(v.valid).toBe(true);
    expect(v.payload.userEmail).toBe('auditor@bigfour.com');
    expect(v.payload.allowDownload).toBe(false);
    expect(TokenService.verifyToken(token, 'different_doc_id').valid).toBe(false);
    expect(TokenService.verifyToken(token.slice(0, -4) + 'abcd', SEC_DOC).valid).toBe(false);
  });

  it('rejects expired tokens', () => {
    const realNow = Date.now;
    Date.now = () => realNow() - 3600 * 1000;
    const expired = TokenService.generateToken({ documentId: SEC_DOC, expiresInSeconds: 10 });
    Date.now = realNow;
    expect(TokenService.verifyToken(expired, SEC_DOC).valid).toBe(false);
  });

  it.each([-10, 0, NaN, 'abc', 1.5, TokenService.MAX_TTL_SECONDS + 1])('rejects expiresInSeconds=%s', bad => {
    expect(() => TokenService.generateToken({ documentId: SEC_DOC, expiresInSeconds: bad })).toThrow();
  });

  it('rejects a correctly signed token without an expiry', () => {
    const body = Buffer.from(JSON.stringify({ typ: TokenService.TYPE, docId: SEC_DOC, exp: null })).toString(
      'base64url'
    );
    const sig = crypto.createHmac('sha256', TokenService.getMasterSecret()).update(body).digest('base64url');
    expect(TokenService.verifyToken(`${body}.${sig}`, SEC_DOC).valid).toBe(false);
  });
});

describe('leads, analytics and the assistant', () => {
  it('stores captured leads', async () => {
    const secDoc = await documents.getDocument(defaultOrg.id, SEC_DOC);
    const lead = await leadsRepo.createLead({
      orgId: defaultOrg.id,
      documentId: SEC_DOC,
      documentTitle: secDoc.title,
      name: 'Jordan Belfort',
      email: 'jordan@wallstreet.com',
      company: 'Stratton Oakmont',
      role: 'Managing Partner',
      capturedAtPage: 2
    });
    expect(lead.id.startsWith('lead_')).toBe(true);
    expect((await leadsRepo.listLeads(defaultOrg.id, SEC_DOC)).some(l => l.email === 'jordan@wallstreet.com')).toBe(
      true
    );
  });

  it('computes per-page metrics and the org summary', async () => {
    await analytics.insertEvents([
      {
        orgId: defaultOrg.id,
        documentId: SEC_DOC,
        sessionId: 'test_sess_001',
        type: 'page_view',
        page: 3,
        duration: 42,
        device: 'Desktop (Chrome/Windows)'
      }
    ]);
    const metrics = await analytics.documentMetrics(await documents.getDocument(defaultOrg.id, SEC_DOC));
    expect(metrics.pageDurations.length).toBeGreaterThanOrEqual(5);
    expect(metrics.totalReaders).toBeGreaterThan(0);
    expect(metrics.dropOffFunnel[0].retentionPct).toBeLessThanOrEqual(100);
    const summary = await analytics.orgSummary(defaultOrg.id);
    expect(summary.totalDocuments).toBeGreaterThanOrEqual(3);
    expect(summary.totalLeads).toBeGreaterThanOrEqual(5);
  });

  it('answers with page citations when no model is configured', async () => {
    const doc = await documents.getDocument(defaultOrg.id, SEC_DOC);
    const res = await new DocumentAssistant({ llm: null, dailyQuestionLimit: 0 }).answer({
      doc,
      question: 'How does token security work and what is the signature model?'
    });
    expect(res.answer.length).toBeGreaterThan(50);
    expect(res.citations.length).toBeGreaterThan(0);
  });
});

describe('bootstrap, organizations and the HTTP API', () => {
  let admin, adminToken, regular, regularToken, otherOrg, otherToken;
  const otherKey = 'other_doc.pdf';

  beforeAll(async () => {
    admin = await usersRepo.getUserByEmail(process.env.ADMIN_EMAIL);
    adminToken = (await sessions.create(admin.id, defaultOrg.id)).token;
    regular = await usersRepo.createUser({ email: 'user@example.com', name: 'Regular User' });
    await orgs.setMembership(defaultOrg.id, regular.id, 'member');
    regularToken = (await sessions.create(regular.id, defaultOrg.id)).token;

    otherOrg = await orgs.createOrg('Other Corp');
    const otherAdmin = await usersRepo.createUser({ email: 'boss@other.test', name: 'Other Admin' });
    await orgs.setMembership(otherOrg.id, otherAdmin.id, 'admin');
    otherToken = (await sessions.create(otherAdmin.id, otherOrg.id)).token;
    await storage.put(
      otherKey,
      PdfService.createDocumentPdf({ title: 'Other', pages: [{ heading: 'Secret', body: ['other org only'] }] })
    );
    await documents.createDocument({
      id: 'doc_other_org',
      orgId: otherOrg.id,
      title: 'Other Org Secret',
      storageKey: otherKey
    });
  });

  it('bootstraps the administrator from ADMIN_EMAIL / ADMIN_PASSWORD', async () => {
    expect(admin).toBeTruthy();
    expect(await PasswordHasher.verify(process.env.ADMIN_PASSWORD, admin.passwordHash)).toBe(true);
    expect((await orgs.getMembership(defaultOrg.id, admin.id))?.role).toBe('admin');
    expect(await usersRepo.getUserByEmail('admin@supershelf.io')).toBeFalsy();
    expect((await sessions.verify(adminToken)).role).toBe('admin');
    expect((await sessions.verify(regularToken)).role).toBe('member');
  });

  it('reports database and storage health with a request id', async () => {
    const res = await call(app, 'GET', '/api/health');
    expect(res.status).toBe(200);
    expect(res.body.checks).toEqual({ database: 'ok', storage: 'ok' });
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('PATCH only changes editable fields', async () => {
    const before = await documents.getDocument(defaultOrg.id, SEC_DOC);
    const res = await call(app, 'PATCH', `/api/v1/documents/${SEC_DOC}`, {
      token: adminToken,
      body: {
        title: 'Renamed Security Whitepaper',
        id: 'doc_hijacked',
        filename: '../db.json',
        storageKey: '../../etc/passwd',
        viewCount: 999999,
        orgId: otherOrg.id,
        settings: { allowPrint: true }
      }
    });
    expect(res.status).toBe(200);
    const after = await documents.getDocument(defaultOrg.id, SEC_DOC);
    expect(after.title).toBe('Renamed Security Whitepaper');
    expect(after.storageKey).toBe(before.storageKey);
    expect(after.viewCount).toBe(before.viewCount);
    expect(after.orgId).toBe(defaultOrg.id);
    expect(await documents.getDocumentById('doc_hijacked')).toBeFalsy();
    expect(after.settings.allowPrint).toBe(true);
  });

  it('forbids member PATCH and validates token TTLs', async () => {
    expect(
      (await call(app, 'PATCH', `/api/v1/documents/${SEC_DOC}`, { token: regularToken, body: { title: 'nope' } }))
        .status
    ).toBe(403);
    expect(
      (
        await call(app, 'POST', '/api/v1/tokens/generate', {
          token: adminToken,
          body: { documentId: SEC_DOC, expiresInSeconds: 'forever' }
        })
      ).status
    ).toBe(400);
  });

  it('lists only the caller organization documents', async () => {
    const res = await call(app, 'GET', '/api/v1/documents', { token: otherToken });
    expect(res.body.documents.map(d => d.id)).toEqual(['doc_other_org']);
  });

  it('accepts analytics batches up to 50 events', async () => {
    const ok = await call(app, 'POST', '/api/v1/analytics/event', {
      body: {
        events: Array.from({ length: 5 }, (_, i) => ({
          documentId: SEC_DOC,
          sessionId: 'batch_sess',
          type: 'page_view',
          page: i + 1,
          duration: 10
        }))
      }
    });
    expect(ok.status).toBe(200);
    expect(ok.body.accepted).toBe(5);
    const tooMany = await call(app, 'POST', '/api/v1/analytics/event', {
      body: { events: Array.from({ length: 51 }, () => ({ documentId: SEC_DOC })) }
    });
    expect(tooMany.status).toBe(400);
  });

  it("lets admins manage members and ends removed members' sessions", async () => {
    expect(
      (
        await call(app, 'POST', '/api/v1/org/members', {
          token: adminToken,
          body: { email: 'new.member@example.com', role: 'member' }
        })
      ).status
    ).toBe(201);
    const members = await call(app, 'GET', '/api/v1/org/members', { token: adminToken });
    expect(members.body.members.some(m => m.email === 'new.member@example.com')).toBe(true);
    expect((await call(app, 'GET', '/api/v1/org/members', { token: regularToken })).status).toBe(403);
    expect((await call(app, 'DELETE', `/api/v1/org/members/${regular.id}`, { token: adminToken })).status).toBe(200);
    expect(await sessions.verify(regularToken)).toBeFalsy();
  });

  it('deletes the stored file in a background job', async () => {
    expect((await call(app, 'DELETE', '/api/v1/documents/doc_other_org', { token: otherToken })).status).toBe(200);
    await drain();
    expect(await storage.exists(otherKey)).toBe(false);
  });
});
