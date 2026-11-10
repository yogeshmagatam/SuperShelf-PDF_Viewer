import { TokenService } from './server/services/tokenService.js';
import { PdfService } from './server/services/pdfService.js';
import { DocumentAssistant } from './server/services/aiService.js';

console.log('=== SuperShelf Full-Stack Verification Suite ===\n');

async function runTests() {
  let passed = 0;
  let failed = 0;

  function assert(condition, testName) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      failed++;
    }
  }

  // Importing the app connects the database, runs migrations, bootstraps the admin and seeds demo data.
  const { default: app } = await import('./server/index.js');
  const documents = await import('./server/repos/documents.js');
  const leadsRepo = await import('./server/repos/leads.js');
  const analytics = await import('./server/repos/analytics.js');
  const orgs = await import('./server/repos/orgs.js');
  const usersRepo = await import('./server/repos/users.js');
  const { storage } = await import('./server/storage/index.js');
  const { drain, enqueue, registerJob } = await import('./server/jobs/queue.js');

  // Test 1: Seed data and database layer
  console.log('1. Testing Seed Data & Database Layer (Postgres via PGlite)...');
  const defaultOrg = await orgs.getDefaultOrg();
  assert(Boolean(defaultOrg), 'A default organization exists');
  const docs = await documents.listDocuments(defaultOrg.id);
  assert(docs.length >= 3, `Expected at least 3 seeded documents, got ${docs.length}`);

  const secDoc = await documents.getDocument(defaultOrg.id, 'doc_sec_arch_2026');
  assert(Boolean(secDoc), 'Found doc_sec_arch_2026');
  assert(secDoc.isPublic === false, 'doc_sec_arch_2026 is Private by default (Zero-Trust)');
  assert(secDoc.settings.allowDownload === false, 'doc_sec_arch_2026 blocks downloads');
  assert(secDoc.settings.restrictScreenCapture === true, 'doc_sec_arch_2026 restricts screen-capture');
  assert(secDoc.settings.allowedDomains.includes('opencs.in'), 'doc_sec_arch_2026 allowedDomains is linked with opencs.in');
  assert(secDoc.settings.leadGate.enabled === true, 'doc_sec_arch_2026 has lead gate active');

  // Test 2: Storage, inspection and the background processing job
  console.log('\n2. Testing PDF Storage, Inspection & Background Processing...');
  assert(await storage.exists(secDoc.storageKey), `PDF stored under key ${secDoc.storageKey}`);
  const buffer = await storage.get(secDoc.storageKey);
  const pdfInfo = await PdfService.inspectPdf(buffer);
  assert(pdfInfo.numPages >= 3, `PDF parser extracted ${pdfInfo.numPages} pages`);
  assert(pdfInfo.pages.length === pdfInfo.numPages, 'Text is extracted per page');

  const processed = await drain();
  assert(processed >= 3, `Background worker processed ${processed} queued job(s)`);
  const afterJob = await documents.getDocument(defaultOrg.id, 'doc_sec_arch_2026');
  assert(afterJob.status === 'ready', 'Document is marked ready after processing');
  const text = await documents.getDocumentText('doc_sec_arch_2026');
  assert(text && text.text.includes('Zero-Trust'), 'Extracted text is stored for the AI assistant');

  let attempts = 0;
  registerJob('test.flaky', async () => { attempts++; throw new Error('boom'); });
  await enqueue('test.flaky', {}, { maxAttempts: 1 });
  await drain();
  assert(attempts === 1, 'A failing job is not retried beyond maxAttempts');

  // Test 3: Token generation and HMAC verification
  console.log('\n3. Testing Token Cryptographic Engine (HMAC-SHA256)...');
  const validToken = TokenService.generateToken({
    documentId: 'doc_sec_arch_2026',
    expiresInSeconds: 3600,
    allowDownload: false,
    userEmail: 'auditor@bigfour.com',
    watermarkText: 'CONFIDENTIAL'
  });
  assert(typeof validToken === 'string' && validToken.includes('.'), 'Token generated as {payload}.{signature}');

  const verification = TokenService.verifyToken(validToken, 'doc_sec_arch_2026');
  assert(verification.valid === true, 'Valid token passes verification');
  assert(verification.payload.userEmail === 'auditor@bigfour.com', 'Viewer identity correctly parsed in token payload');
  assert(verification.payload.allowDownload === false, 'Token correctly enforces allowDownload=false');
  assert(TokenService.verifyToken(validToken, 'different_doc_id').valid === false, 'Token correctly rejected for different docId');
  assert(TokenService.verifyToken(validToken.slice(0, -4) + 'abcd', 'doc_sec_arch_2026').valid === false, 'Tampered signature successfully rejected');

  const realNow = Date.now;
  Date.now = () => realNow() - 3600 * 1000;
  const expiredToken = TokenService.generateToken({ documentId: 'doc_sec_arch_2026', expiresInSeconds: 10 });
  Date.now = realNow;
  assert(TokenService.verifyToken(expiredToken, 'doc_sec_arch_2026').valid === false, 'Expired token successfully blocked');

  for (const bad of [-10, 0, NaN, 'abc', 1.5, TokenService.MAX_TTL_SECONDS + 1]) {
    let threw = false;
    try { TokenService.generateToken({ documentId: 'doc_sec_arch_2026', expiresInSeconds: bad }); }
    catch { threw = true; }
    assert(threw, `generateToken rejects invalid expiresInSeconds=${String(bad)}`);
  }

  {
    const crypto = await import('crypto');
    const b64u = s => Buffer.from(s).toString('base64url');
    const body = b64u(JSON.stringify({ typ: TokenService.TYPE, docId: 'doc_sec_arch_2026', exp: null }));
    const sig = crypto.createHmac('sha256', TokenService.getMasterSecret()).update(body).digest('base64url');
    assert(TokenService.verifyToken(`${body}.${sig}`, 'doc_sec_arch_2026').valid === false, 'Signed token without expiry is rejected');
  }

  // Test 4: Leads
  console.log('\n4. Testing Lead Magnet Engine...');
  const newLead = await leadsRepo.createLead({
    orgId: defaultOrg.id,
    documentId: 'doc_sec_arch_2026',
    documentTitle: secDoc.title,
    name: 'Jordan Belfort',
    email: 'jordan@wallstreet.com',
    company: 'Stratton Oakmont',
    role: 'Managing Partner',
    capturedAtPage: 2
  });
  assert(newLead.id.startsWith('lead_'), `Lead created with id ${newLead.id}`);
  const leads = await leadsRepo.listLeads(defaultOrg.id, 'doc_sec_arch_2026');
  assert(leads.some(l => l.email === 'jordan@wallstreet.com'), 'Lead saved in document leads table');

  // Test 5: Analytics
  console.log('\n5. Testing Analytics & Telemetry Engine...');
  await analytics.insertEvents([{
    orgId: defaultOrg.id, documentId: 'doc_sec_arch_2026', sessionId: 'test_sess_001',
    type: 'page_view', page: 3, duration: 42, device: 'Desktop (Chrome/Windows)'
  }]);
  const metrics = await analytics.documentMetrics(afterJob);
  assert(metrics.pageDurations.length >= 5, 'Per-page durations computed for every page');
  assert(metrics.totalReaders > 0, `Document has ${metrics.totalReaders} distinct readers`);
  assert(metrics.dropOffFunnel[0].retentionPct <= 100, 'Drop-off funnel is computed from real sessions');
  const summary = await analytics.orgSummary(defaultOrg.id);
  assert(summary.totalDocuments >= 3 && summary.totalLeads >= 5, 'Organization summary aggregates documents and leads');

  // Test 6: AI assistant
  console.log('\n6. Testing Document AI Assistant...');
  // No model configured in tests: the assistant answers with the best-matching passages.
  const aiRes = await new DocumentAssistant({ llm: null, dailyQuestionLimit: 0 }).answer({
    doc: afterJob,
    question: 'How does token security work and what is the signature model?'
  });
  assert(aiRes.answer && aiRes.answer.length > 50, 'AI generated a contextual answer');
  assert(aiRes.citations && aiRes.citations.length > 0, `AI provided page citations: ${aiRes.citations.join(', ')}`);

  // Test 7: Bootstrap, organizations and roles
  console.log('\n7. Testing Bootstrap, Organizations & RBAC...');
  const { PasswordHasher } = await import('./server/services/passwordHasher.js');
  const admin = await usersRepo.getUserByEmail(process.env.ADMIN_EMAIL);
  assert(Boolean(admin), 'Administrator created from ADMIN_EMAIL');
  assert(await PasswordHasher.verify(process.env.ADMIN_PASSWORD, admin.passwordHash), 'Administrator password comes from ADMIN_PASSWORD and is hashed');
  assert((await orgs.getMembership(defaultOrg.id, admin.id))?.role === 'admin', 'Administrator is an admin of the default organization');
  assert(!(await usersRepo.getUserByEmail('admin@supershelf.io')), 'The old hardcoded admin@supershelf.io account is not created');

  const { sessions } = await import('./server/services/container.js');
  const adminToken = (await sessions.create(admin.id, defaultOrg.id)).token;
  const regular = await usersRepo.createUser({ email: 'user@example.com', name: 'Regular User' });
  await orgs.setMembership(defaultOrg.id, regular.id, 'member');
  const regularToken = (await sessions.create(regular.id, defaultOrg.id)).token;
  assert((await sessions.verify(adminToken))?.role === 'admin', 'Admin session resolves to admin role');
  assert((await sessions.verify(regularToken))?.role === 'member', 'Member session resolves to member role');

  // A second organization with its own admin and document.
  const otherOrg = await orgs.createOrg('Other Corp');
  const otherAdmin = await usersRepo.createUser({ email: 'boss@other.test', name: 'Other Admin' });
  await orgs.setMembership(otherOrg.id, otherAdmin.id, 'admin');
  const otherToken = (await sessions.create(otherAdmin.id, otherOrg.id)).token;
  const otherKey = 'other_doc.pdf';
  await storage.put(otherKey, PdfService.createDocumentPdf({ title: 'Other', pages: [{ heading: 'Secret', body: ['other org only'] }] }));
  await documents.createDocument({ id: 'doc_other_org', orgId: otherOrg.id, title: 'Other Org Secret', storageKey: otherKey });

  // Test 8: HTTP layer
  console.log('\n8. Testing Document API, PATCH allowlist & Organization Isolation...');
  const server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, url, token, body) => fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  try {
    const health = await fetch(`${base}/api/health`);
    const healthBody = await health.json();
    assert(health.status === 200 && healthBody.checks.database === 'ok' && healthBody.checks.storage === 'ok', 'Health check reports database and storage ok');
    assert(Boolean(health.headers.get('x-request-id')), 'Responses carry an X-Request-Id');

    const before = await documents.getDocument(defaultOrg.id, 'doc_sec_arch_2026');
    const patchRes = await call('PATCH', '/api/v1/documents/doc_sec_arch_2026', adminToken, {
      title: 'Renamed Security Whitepaper',
      id: 'doc_hijacked',
      filename: '../db.json',
      storageKey: '../../etc/passwd',
      viewCount: 999999,
      orgId: otherOrg.id,
      settings: { allowPrint: true }
    });
    assert(patchRes.status === 200, 'Admin PATCH succeeds');
    const after = await documents.getDocument(defaultOrg.id, 'doc_sec_arch_2026');
    assert(after && after.title === 'Renamed Security Whitepaper', 'PATCH updates editable title');
    assert(after.storageKey === before.storageKey, 'PATCH cannot overwrite the storage key');
    assert(after.viewCount === before.viewCount, 'PATCH cannot overwrite server-owned counters');
    assert(after.orgId === defaultOrg.id, 'PATCH cannot move a document to another organization');
    assert(!(await documents.getDocumentById('doc_hijacked')), 'PATCH cannot change document id');
    assert(after.settings.allowPrint === true, 'PATCH merges settings updates');

    assert((await call('PATCH', '/api/v1/documents/doc_sec_arch_2026', regularToken, { title: 'nope' })).status === 403, 'Member PATCH is forbidden');
    assert((await call('POST', '/api/v1/tokens/generate', adminToken, { documentId: 'doc_sec_arch_2026', expiresInSeconds: 'forever' })).status === 400, 'Token endpoint rejects non-numeric expiresInSeconds with 400');

    // Organization isolation
    const otherList = await (await call('GET', '/api/v1/documents', otherToken)).json();
    assert(otherList.documents.length === 1 && otherList.documents[0].id === 'doc_other_org', 'Each organization lists only its own documents');
    assert((await call('PATCH', '/api/v1/documents/doc_sec_arch_2026', otherToken, { title: 'x' })).status === 404, 'Another organization cannot edit our document');
    assert((await call('DELETE', '/api/v1/documents/doc_sec_arch_2026', otherToken)).status === 404, 'Another organization cannot delete our document');
    assert((await call('POST', '/api/v1/tokens/generate', otherToken, { documentId: 'doc_sec_arch_2026' })).status === 404, 'Another organization cannot mint tokens for our document');
    assert((await call('GET', '/api/v1/analytics/documents/doc_sec_arch_2026', otherToken)).status === 404, 'Another organization cannot read our analytics');
    const otherLeads = await (await call('GET', '/api/v1/leads', otherToken)).json();
    assert(otherLeads.leads.length === 0, 'Another organization sees none of our leads');
    const crossMeta = await call('GET', '/api/v1/documents/doc_sec_arch_2026', otherToken);
    assert(crossMeta.status === 401, 'Another organization gets no metadata for our private document');

    // Batched analytics ingestion
    const batch = await call('POST', '/api/v1/analytics/event', null, {
      events: Array.from({ length: 5 }, (_, i) => ({ documentId: 'doc_sec_arch_2026', sessionId: 'batch_sess', type: 'page_view', page: i + 1, duration: 10 }))
    });
    assert(batch.status === 200 && (await batch.json()).accepted === 5, 'Analytics accepts a batch of events in one request');
    const tooMany = await call('POST', '/api/v1/analytics/event', null, {
      events: Array.from({ length: 51 }, () => ({ documentId: 'doc_sec_arch_2026' }))
    });
    assert(tooMany.status === 400, 'Analytics rejects batches over 50 events');

    // Members API
    const added = await call('POST', '/api/v1/org/members', adminToken, { email: 'new.member@example.com', role: 'member' });
    assert(added.status === 201, 'Admin can grant a new person access');
    const members = await (await call('GET', '/api/v1/org/members', adminToken)).json();
    assert(members.members.some(m => m.email === 'new.member@example.com'), 'New member is listed');
    assert((await call('GET', '/api/v1/org/members', regularToken)).status === 403, 'Members cannot manage membership');
    const removed = await call('DELETE', `/api/v1/org/members/${regular.id}`, adminToken);
    assert(removed.status === 200, 'Admin can remove a member');
    assert(!(await sessions.verify(regularToken)), "Removing a member ends that person's sessions");

    // Delete removes the file through a background job
    const delRes = await call('DELETE', '/api/v1/documents/doc_other_org', otherToken);
    assert(delRes.status === 200, 'Organization admin can delete its own document');
    await drain();
    assert(!(await storage.exists(otherKey)), 'Stored file is removed after the document is deleted');
  } finally {
    server.close();
  }

  console.log(`\n========================================`);
  console.log(`Test Results: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================\n`);

  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
