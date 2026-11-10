import { db } from './server/services/db.js';
import { TokenService } from './server/services/tokenService.js';
import { ApiKeyService } from './server/services/apiKeyService.js';
import { initSeedData } from './server/services/seedData.js';
import fs from 'fs';
import path from 'path';

console.log('=== SuperShelf LMS Integration Verification Suite ===\n');

function mockReqRes(headers = {}, body = {}, query = {}, params = {}) {
  let statusCode = 200;
  let jsonBody = null;
  let sentData = null;
  let nextCalled = false;

  const req = {
    headers: { ...headers },
    body: { ...body },
    query: { ...query },
    params: { ...params },
    method: 'GET'
  };

  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(data) {
      jsonBody = data;
      return this;
    },
    send(data) {
      sentData = data;
      return this;
    },
    setHeader() {
      return this;
    }
  };

  const next = () => { nextCalled = true; };

  return {
    req,
    res,
    next,
    getStatus: () => statusCode,
    getBody: () => jsonBody,
    getSentData: () => sentData,
    wasNextCalled: () => nextCalled
  };
}

async function runLmsTests() {
  let passed = 0;
  let failed = 0;

  function assert(condition, name) {
    if (condition) {
      console.log(`  ✅ PASS: ${name}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${name}`);
      failed++;
    }
  }

  // 1. Database & Seed documents for LMS E-Books
  console.log('1. Verifying SuperShelf E-Books Available for LMS Library...');
  initSeedData();
  const docs = db.getDocuments();
  assert(docs.length >= 3, `LMS has access to at least 3 eBooks (found ${docs.length})`);
  
  const secDoc = docs.find(d => d.id === 'doc_sec_arch_2026');
  assert(secDoc !== undefined, 'Security Architecture eBook exists for LMS library');
  assert(secDoc.title.length > 0, `eBook title: "${secDoc.title}"`);

  // Verify SuperShelf documents retain their independent security settings
  assert(secDoc.settings?.watermark?.enabled === true, 'SuperShelf document retains its configured watermark in SuperShelf');
  assert(secDoc.settings?.watermark?.text === 'SUPER_SHELF // RESTRICTED', 'SuperShelf watermark text is SUPER_SHELF // RESTRICTED');

  // 2. SuperShelf API Key Integration
  console.log('\n2. Testing SuperShelf API Key Integration with LMS...');
  const apiKeyService = new ApiKeyService(db);
  const created = apiKeyService.createKey('LMS integration test');
  const activeKey = created.key;
  assert(apiKeyService.listKeys().some(k => k.id === created.id), 'API key registered in SuperShelf');
  assert(apiKeyService.validateKey(activeKey), `Active API key ${activeKey.slice(0, 14)}... validated successfully`);
  assert(!apiKeyService.listKeys().some(k => k.id === 'key_live_default_demo_supershelf'), 'Published demo API key is not present');

  const { default: app } = await import('./server/index.js');
  const server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body, headers = {}) => fetch(base + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });

  let bodyA;
  try {
    // 3. Token generation with the API key, over real HTTP
    console.log('\n3. Testing Token Generation API Route via X-API-Key...');

    // Scenario A: Student Reading Session (Strict DRM: No Download, No Print, Zero Student Watermark)
    const studentA = { name: 'Alex Rivera', email: 'alex.rivera@omni-lms.edu', studentId: 'LMS-9402' };
    const resA = await post('/api/v1/tokens/generate', {
      documentId: secDoc.id,
      expiresInSeconds: 7200,
      allowDownload: false,
      allowPrint: false,
      userEmail: '',
      watermarkText: ''
    }, { 'x-api-key': activeKey });

    assert(resA.status === 200, `Token API returned 200 OK (got ${resA.status})`);
    bodyA = await resA.json();
    assert(bodyA.success === true, 'Token API returned success: true');
    assert(typeof bodyA.token === 'string', 'Token string returned');
    assert(bodyA.permissions.allowDownload === false, 'Allocated permission allowDownload is FALSE');
    assert(bodyA.permissions.allowPrint === false, 'Allocated permission allowPrint is FALSE');

    const verifiedA = TokenService.verifyToken(bodyA.token, secDoc.id);
    assert(verifiedA.valid === true, 'Token verified with cryptographic HMAC-SHA256 signature');
    assert(verifiedA.payload.allowDownload === false, 'Verified payload enforces allowDownload = false');
    assert(verifiedA.payload.allowPrint === false, 'Verified payload enforces allowPrint = false');
    assert(verifiedA.payload.userEmail === '', 'Verified payload contains NO student email (Student watermark removed)');
    assert(verifiedA.payload.watermarkText === '', 'Verified payload contains NO student watermark text');
    assert(!JSON.stringify(verifiedA.payload).includes(studentA.name), 'Token payload contains no student name');
    assert(!JSON.stringify(verifiedA.payload).includes(studentA.studentId), 'Token payload contains no student ID');

    // Scenario B: Faculty Auditor (Elevated: Download Permitted, Print Permitted), key as Bearer
    const faculty = { name: 'Prof. David Vance', email: 'vance@omni-lms.edu' };
    const resB = await post('/api/v1/tokens/generate', {
      documentId: secDoc.id,
      expiresInSeconds: 14400,
      allowDownload: true,
      allowPrint: true,
      userEmail: faculty.email,
      watermarkText: `FACULTY COPY: ${faculty.name}`
    }, { Authorization: `Bearer ${activeKey}` });

    assert(resB.status === 200, 'Faculty Token API returned 200 OK');
    const bodyB = await resB.json();
    assert(bodyB.permissions.allowDownload === true, 'Allocated permission allowDownload is TRUE for faculty');
    assert(bodyB.permissions.allowPrint === true, 'Allocated permission allowPrint is TRUE for faculty');

    const verifiedB = TokenService.verifyToken(bodyB.token, secDoc.id);
    assert(verifiedB.valid === true, 'Faculty token HMAC valid');
    assert(verifiedB.payload.allowDownload === true, 'Verified payload has allowDownload = true');
    assert(verifiedB.payload.allowPrint === true, 'Verified payload has allowPrint = true');

    // Scenario C: Unauthorized request without API key
    const resC = await post('/api/v1/tokens/generate', { documentId: secDoc.id });
    assert(resC.status === 401, 'Request without API key rejected with 401 Unauthorized');

    const resRevoked = await post('/api/v1/tokens/generate', { documentId: secDoc.id }, { 'x-api-key': 'ss_live_64656661756c745f73757065725f7368' });
    assert(resRevoked.status === 401, 'Published demo API key is rejected');

    // 4. Document catalog for the LMS e-book section
    console.log('\n4. Testing Document Fetching for LMS E-Book Section...');
    const anon = await fetch(`${base}/api/v1/documents`);
    assert(anon.status === 401, 'GET /documents without credentials is rejected (401)');

    const resDocs = await fetch(`${base}/api/v1/documents`, { headers: { 'x-api-key': activeKey } });
    assert(resDocs.status === 200, 'GET /documents with API key returned 200 OK');
    const docsBody = await resDocs.json();
    assert(docsBody.success === true, 'GET /documents returned success: true');
    assert(Array.isArray(docsBody.documents), 'GET /documents returned array of eBooks');
    assert(docsBody.documents.length >= 3, `LMS received ${docsBody.documents.length} eBooks`);
  } finally {
    server.close();
  }

  // 5. Client-Side Decoding of Allocated Permissions
  console.log('\n5. Testing Client-Side Decoding of Allocated Permissions...');
  const parts = bodyA.token.split('.');
  assert(parts.length === 2, 'Token formatted as payload.signature');
  const decodedPayload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  assert(decodedPayload.docId === secDoc.id, 'Client can decode document ID from token payload');
  assert(decodedPayload.dl === false, 'Client decodes allowDownload: false');
  assert(decodedPayload.pr === false, 'Client decodes allowPrint: false');
  assert(decodedPayload.email === '', 'Client decodes student email as empty string (Zero student watermark)');
  assert(decodedPayload.wm === '', 'Client decodes watermark text as empty string (Zero student watermark)');

  // 6. Verification of LMS Static Application Files & Complete Separation
  console.log('\n6. Verifying Complete Application Separation (LMS != SuperShelf)...');
  const lmsHtmlPath = path.resolve('lms/index.html');
  const lmsAppPath = path.resolve('lms/app.js');
  const lmsCssPath = path.resolve('lms/styles.css');
  const lmsPkgPath = path.resolve('lms/package.json');
  const lmsServerPath = path.resolve('lms/server.js');
  const lmsEnvPath = path.resolve('lms/.env');

  assert(fs.existsSync(lmsPkgPath), 'lms/package.json exists (separate application package)');
  assert(fs.existsSync(lmsServerPath), 'lms/server.js exists (separate application server)');
  assert(fs.existsSync(lmsHtmlPath), 'lms/index.html exists');
  assert(fs.existsSync(lmsAppPath), 'lms/app.js exists');
  assert(fs.existsSync(lmsCssPath), 'lms/styles.css exists');

  // Verify SuperShelf server does NOT serve or couple with LMS
  const serverIndexContent = fs.readFileSync(path.resolve('server/index.js'), 'utf8');
  assert(!serverIndexContent.includes("app.use('/lms'"), 'SuperShelf server does NOT mount /lms (completely decoupled)');

  // Verify SuperShelf client Navbar does NOT link to LMS
  const navbarContent = fs.readFileSync(path.resolve('client/src/components/Navbar.jsx'), 'utf8');
  assert(!navbarContent.includes('/lms'), 'SuperShelf dashboard Navbar does NOT link to LMS (completely separate UI)');

  // Verify LMS connects ONLY via SuperShelf API Key stored on server
  if (fs.existsSync(lmsEnvPath)) {
    const envContent = fs.readFileSync(lmsEnvPath, 'utf8');
    assert(envContent.includes('SUPERSHELF_API_KEY=ss_live_'), 'LMS .env contains SUPERSHELF_API_KEY for authorization');
  } else {
    console.log('  ↷ SKIP: lms/.env not present (local-only file)');
  }

  const htmlContent = fs.readFileSync(lmsHtmlPath, 'utf8');
  assert(htmlContent.includes('EduSphere'), 'lms/index.html is branded as EduSphere LMS');
  assert(htmlContent.includes('view-library'), 'lms/index.html has E-Books Library section');
  assert(htmlContent.includes('view-reader'), 'lms/index.html has SuperShelf Viewer reader section');

  // Verify Security: API Key is NEVER shown or exposed in LMS client UI or JavaScript
  assert(!htmlContent.includes('ss_live_'), 'SuperShelf API key is NEVER present in lms/index.html (Safe from browser exposure)');
  assert(!htmlContent.includes('modal-apikey'), 'No dangerous API key modal in LMS UI');

  const appContent = fs.readFileSync(lmsAppPath, 'utf8');
  assert(!appContent.includes('ss_live_'), 'SuperShelf API key is NEVER present in lms/app.js (Safe from browser exposure)');

  // Verify Permissions: Permissions are NOT displayed or modified in LMS (SuperShelf only)
  assert(!htmlContent.includes('view-simulator'), 'No permissions simulator in LMS (Permissions only modified in SuperShelf)');
  assert(!htmlContent.includes('modal-permissions'), 'No permissions modal in LMS (Permissions only modified in SuperShelf)');
  assert(!htmlContent.includes('badge-perm-download'), 'No permission badge HUD in LMS (Permissions only managed in SuperShelf)');
  assert(!appContent.includes('openPermissionCustomizer'), 'No permission customization functions in LMS frontend');

  assert(appContent.includes('LmsClient'), 'lms/app.js has LMS backend client');
  assert(appContent.includes('openEbookInViewer'), 'lms/app.js mounts SuperShelf Viewer');

  // Verify Student Watermark is completely removed from LMS server & viewer in LMS only
  const serverCode = fs.readFileSync(lmsServerPath, 'utf8');
  assert(!serverCode.includes('${userName} (${userEmail})'), 'lms/server.js does NOT inject student identity into watermarkText');
  assert(serverCode.includes("const watermarkText = '';"), 'lms/server.js explicitly sets watermarkText to empty');
  assert(serverCode.includes("const userEmail = '';"), 'lms/server.js explicitly sets userEmail to empty');
  assert(appContent.includes("watermark: ''"), 'lms/app.js explicitly specifies empty watermark for SuperShelf embed');

  const watermarkOverlayCode = fs.readFileSync(path.resolve('client/src/components/Viewer/WatermarkOverlay.jsx'), 'utf8');
  assert(watermarkOverlayCode.includes('Licensed Student copy'), 'WatermarkOverlay explicitly filters out Licensed Student copy');
  assert(watermarkOverlayCode.includes('student@edusphere.edu'), 'WatermarkOverlay explicitly filters out student@edusphere.edu');

  // 7. Testing LMS Backend Server Endpoints (In-Process)
  console.log('\n7. Testing LMS Backend Server Endpoints (In-Process)...');
  const { handleRequest } = await import('./lms/server.js');
  assert(typeof handleRequest === 'function', 'lms/server.js exports handleRequest dispatcher');

  let healthStatusCode = 0;
  let healthBody = '';
  const mockHealthRes = {
    writeHead(code) { healthStatusCode = code; },
    end(data) { healthBody = data; }
  };
  await handleRequest({ url: '/api/health', method: 'GET', headers: {} }, mockHealthRes);
  assert(healthStatusCode === 200, 'LMS /api/health returns 200 OK');
  const healthJson = JSON.parse(healthBody);
  assert(healthJson.service === 'EduSphere LMS Application', 'LMS health reports EduSphere LMS Application');
  assert(healthJson.port === 5000, 'LMS runs on Port 5000 (separate from SuperShelf on 4000)');

  // 8. Static file serving must never expose server-side files (.env holds the API key)
  console.log('\n8. Testing LMS static file allowlist...');
  const { PassThrough } = await import('stream');
  async function fetchStatic(url) {
    const res = new PassThrough();
    let status = 0;
    res.writeHead = (code) => { status = code; };
    const chunks = [];
    res.on('data', c => chunks.push(c));
    const done = new Promise(resolve => res.on('end', resolve));
    await handleRequest({ url, method: 'GET', headers: {} }, res);
    await done;
    return { status, body: Buffer.concat(chunks).toString('utf8') };
  }
  const indexHtml = fs.readFileSync(path.resolve('lms/index.html'), 'utf8');
  for (const leakPath of ['/.env', '/server.js', '/package.json', '/..%2f.env', '/%2e%2e/server/data/db.json']) {
    const { body } = await fetchStatic(leakPath);
    assert(!body.includes('SUPERSHELF_API_KEY') && !body.includes("import http from 'http'") && !body.includes('"passwordHash"'),
      `LMS does not leak server files via ${leakPath}`);
    assert(body === indexHtml, `LMS falls back to index.html for ${leakPath}`);
  }
  const appJs = await fetchStatic('/app.js');
  assert(appJs.body === fs.readFileSync(path.resolve('lms/app.js'), 'utf8'), 'LMS still serves /app.js');
  const css = await fetchStatic('/styles.css');
  assert(css.body === fs.readFileSync(path.resolve('lms/styles.css'), 'utf8'), 'LMS still serves /styles.css');

  console.log(`\n========================================`);
  console.log(`LMS Integration Tests: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================\n`);

  if (failed > 0) process.exit(1);
}

runLmsTests();
