import { db } from './server/services/db.js';
import { TokenService } from './server/services/tokenService.js';
import { PdfService } from './server/services/pdfService.js';
import { AiService } from './server/services/aiService.js';
import { initSeedData } from './server/services/seedData.js';
import fs from 'fs';
import path from 'path';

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

  // Test 1: Seed data initialization
  console.log('1. Testing Seed Data & Database Layer...');
  initSeedData();
  const docs = db.getDocuments();
  assert(docs.length >= 3, `Expected at least 3 seeded documents, got ${docs.length}`);
  
  const secDoc = db.getDocument('doc_sec_arch_2026');
  assert(secDoc !== undefined, 'Found doc_sec_arch_2026');
  assert(secDoc.isPublic === false, 'doc_sec_arch_2026 is Private by default (Zero-Trust)');
  assert(secDoc.settings.allowDownload === false, 'doc_sec_arch_2026 blocks downloads (SuperShelf user control)');
  assert(secDoc.settings.restrictScreenCapture === true, 'doc_sec_arch_2026 restricts screen-capture');
  assert(secDoc.settings.allowedDomains.includes('opencs.in'), 'doc_sec_arch_2026 allowedDomains is linked with opencs.in');
  assert(secDoc.settings.leadGate.enabled === true, 'doc_sec_arch_2026 has lead gate active');

  // Test 2: Storage verification
  console.log('\n2. Testing PDF Storage & Inspection...');
  const filePath = PdfService.getFilePath(secDoc.filename);
  assert(fs.existsSync(filePath), `PDF file exists on disk: ${filePath}`);
  const buffer = fs.readFileSync(filePath);
  const pdfInfo = await PdfService.inspectPdf(buffer);
  assert(pdfInfo.numPages >= 3, `PDF parser extracted ${pdfInfo.numPages} pages`);

  // Test 3: Token Generation & HMAC Verification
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

  // Test 3b: Document ID mismatch check
  const mismatchVerification = TokenService.verifyToken(validToken, 'different_doc_id');
  assert(mismatchVerification.valid === false, 'Token correctly rejected for different docId');

  // Test 3c: Tampered signature check
  const tamperedToken = validToken.slice(0, -4) + 'abcd';
  const tamperedVerification = TokenService.verifyToken(tamperedToken, 'doc_sec_arch_2026');
  assert(tamperedVerification.valid === false, 'Tampered signature successfully rejected');

  // Test 3d: Expired token check
  // Sign a 10s token "an hour ago" so it is genuinely expired now
  const realNow = Date.now;
  Date.now = () => realNow() - 3600 * 1000;
  const expiredToken = TokenService.generateToken({
    documentId: 'doc_sec_arch_2026',
    expiresInSeconds: 10
  });
  Date.now = realNow;
  const expiredVerification = TokenService.verifyToken(expiredToken, 'doc_sec_arch_2026');
  assert(expiredVerification.valid === false, 'Expired token successfully blocked');

  // Test 3e: Invalid lifetimes must never produce a non-expiring token
  for (const bad of [-10, 0, NaN, 'abc', 1.5, TokenService.MAX_TTL_SECONDS + 1]) {
    let threw = false;
    try { TokenService.generateToken({ documentId: 'doc_sec_arch_2026', expiresInSeconds: bad }); }
    catch { threw = true; }
    assert(threw, `generateToken rejects invalid expiresInSeconds=${String(bad)}`);
  }

  // Test 3f: A correctly signed token with no expiry is rejected
  {
    const crypto = await import('crypto');
    const b64u = s => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const body = b64u(JSON.stringify({ docId: 'doc_sec_arch_2026', exp: null }));
    const sig = crypto.createHmac('sha256', TokenService.getMasterSecret()).update(body).digest('base64')
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const noExp = TokenService.verifyToken(`${body}.${sig}`, 'doc_sec_arch_2026');
    assert(noExp.valid === false, 'Signed token without expiry is rejected');
  }

  // Test 4: Lead Capture System
  console.log('\n4. Testing Lead Magnet Engine...');
  const newLead = db.saveLead({
    documentId: 'doc_sec_arch_2026',
    documentTitle: secDoc.title,
    name: 'Jordan Belfort',
    email: 'jordan@wallstreet.com',
    company: 'Stratton Oakmont',
    role: 'Managing Partner',
    capturedAtPage: 2
  });
  assert(newLead.id.startsWith('lead_'), `Lead created with id ${newLead.id}`);
  const leads = db.getLeads('doc_sec_arch_2026');
  assert(leads.some(l => l.email === 'jordan@wallstreet.com'), 'Lead saved in document leads table');

  // Test 5: Analytics Telemetry Engine
  console.log('\n5. Testing Analytics & Telemetry Engine...');
  const evt = db.logAnalyticsEvent({
    documentId: 'doc_sec_arch_2026',
    sessionId: 'test_sess_001',
    type: 'page_view',
    page: 3,
    duration: 42,
    device: 'Desktop (Chrome/Windows)'
  });
  assert(evt.id.startsWith('evt_'), `Analytics event logged with id ${evt.id}`);
  const events = db.getAnalyticsEvents('doc_sec_arch_2026');
  assert(events.length > 0, `Document has ${events.length} telemetry events`);

  // Test 6: AI "Chat with your PDF" Assistant
  console.log('\n6. Testing Document AI Assistant...');
  const aiRes = await AiService.askDocument({
    documentId: 'doc_sec_arch_2026',
    question: 'How does token security work and what is the signature model?'
  });
  assert(aiRes.answer && aiRes.answer.length > 50, 'AI generated intelligent contextual answer');
  assert(aiRes.citations && aiRes.citations.length > 0, `AI provided page citations: ${aiRes.citations.join(', ')}`);

  // Test 7: Authentication & Access Control (RBAC)
  console.log('\n7. Testing Dashboard Authentication & RBAC Layer...');
  const users = db.getUsers();
  const adminUsers = users.filter(u => u.role === 'admin');
  assert(adminUsers.length === 1 && adminUsers[0].email === 'admin@supershelf.io', 'Only 1 authoritative admin user: admin@supershelf.io');
  const defaultAdmin = db.getUserByEmail('admin@supershelf.io');
  assert(defaultAdmin !== undefined, 'Found admin@supershelf.io as primary admin');
  assert(defaultAdmin.role === 'admin', 'admin@supershelf.io has admin role');
  const { PasswordHasher } = await import('./server/services/passwordHasher.js');
  const isValidPassword = defaultAdmin.passwordHash === 'supershelf2026' || await PasswordHasher.verify('supershelf2026', defaultAdmin.passwordHash);
  assert(isValidPassword, 'admin@supershelf.io password validated');
  
  // Dummy accounts removed
  const opencsAdmin = db.getUserByEmail('admin@opencs.in');
  assert(opencsAdmin === undefined, 'Confirmed dummy account admin@opencs.in is completely removed');

  // RBAC Role Resolution Check
  const { resolveUserRole, createAuthToken, verifyAuthToken } = await import('./server/routes/auth.js');
  assert(resolveUserRole('admin@supershelf.io') === 'admin', 'resolveUserRole("admin@supershelf.io") -> admin');
  assert(resolveUserRole('ADMIN@SUPERSHELF.IO') === 'admin', 'Case-insensitive admin role check passed');
  assert(resolveUserRole('member@company.com') === 'user', 'Normal email receives user role');
  assert(resolveUserRole('developer@gmail.com') === 'user', 'Google login email receives user role');

  // Token Role Verification
  const adminToken = createAuthToken(defaultAdmin);
  const verifiedAdmin = verifyAuthToken(adminToken);
  assert(verifiedAdmin && verifiedAdmin.role === 'admin', 'Admin token verifies with admin role');

  const regularToken = createAuthToken({ id: 'usr_reg', email: 'user@example.com', name: 'Regular User' });
  const verifiedUser = verifyAuthToken(regularToken);
  assert(verifiedUser && verifiedUser.role === 'user', 'Normal user token verifies with user role');

  // Test 8: Document PATCH only touches editable fields
  console.log('\n8. Testing Document PATCH field allowlist...');
  const { default: app } = await import('./server/index.js');
  const server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const before = db.getDocument('doc_sec_arch_2026');
    const patchRes = await fetch(`${base}/api/v1/documents/doc_sec_arch_2026`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        title: 'Renamed Security Whitepaper',
        id: 'doc_hijacked',
        filename: '../db.json',
        viewCount: 999999,
        settings: { allowPrint: true }
      })
    });
    assert(patchRes.status === 200, 'Admin PATCH succeeds');
    const after = db.getDocument('doc_sec_arch_2026');
    assert(after && after.title === 'Renamed Security Whitepaper', 'PATCH updates editable title');
    assert(after.filename === before.filename, 'PATCH cannot overwrite filename (path traversal blocked)');
    assert(after.viewCount === before.viewCount, 'PATCH cannot overwrite server-owned counters');
    assert(!db.getDocument('doc_hijacked'), 'PATCH cannot change document id');
    assert(after.settings.allowPrint === true, 'PATCH merges settings updates');

    const userPatch = await fetch(`${base}/api/v1/documents/doc_sec_arch_2026`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${regularToken}` },
      body: JSON.stringify({ title: 'nope' })
    });
    assert(userPatch.status === 403, 'Non-admin PATCH is forbidden');

    const badTtl = await fetch(`${base}/api/v1/tokens/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ documentId: 'doc_sec_arch_2026', expiresInSeconds: 'forever' })
    });
    assert(badTtl.status === 400, 'Token endpoint rejects non-numeric expiresInSeconds with 400');
  } finally {
    server.close();
  }

  console.log(`\n========================================`);
  console.log(`Test Results: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

