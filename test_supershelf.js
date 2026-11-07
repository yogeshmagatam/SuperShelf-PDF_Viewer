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
  const expiredToken = TokenService.generateToken({
    documentId: 'doc_sec_arch_2026',
    expiresInSeconds: -10 // expired in past
  });
  const expiredVerification = TokenService.verifyToken(expiredToken, 'doc_sec_arch_2026');
  assert(expiredVerification.valid === false, 'Expired token successfully blocked');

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

