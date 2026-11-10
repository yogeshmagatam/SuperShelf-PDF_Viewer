import assert from 'assert';
import { PasswordHasher } from './server/services/passwordHasher.js';
import { CsvSanitizer } from './server/services/csvSanitizer.js';
import { Email } from './server/domain/email.js';
import { SessionService } from './server/services/sessionService.js';
import { TokenService } from './server/services/tokenService.js';
import { GoogleAuthVerifier } from './server/services/googleAuthVerifier.js';
import { AuthService } from './server/services/authService.js';
import { ApiKeyService } from './server/services/apiKeyService.js';

console.log('=== Running SOLID Security TDD Test Suite ===\n');

async function testSuite() {
  let passed = 0;
  let failed = 0;

  function runTest(name, fn) {
    try {
      fn();
      console.log(`  ✅ PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ FAIL: ${name}`);
      console.error(`     Error: ${err.message}`);
      failed++;
    }
  }

  async function runAsyncTest(name, fn) {
    try {
      await fn();
      console.log(`  ✅ PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ FAIL: ${name}`);
      console.error(`     Error: ${err.message}`);
      failed++;
    }
  }

  console.log('1. Testing PasswordHasher (SRP & Cryptographic Security)...');
  await runAsyncTest('PasswordHasher produces salted hash different from plaintext', async () => {
    const raw = 'supershelf2026';
    const hash = await PasswordHasher.hash(raw);
    assert(hash !== raw, 'Hash must not equal plaintext');
    assert(hash.includes(':'), 'Hash must contain salt delimiter');
  });

  await runAsyncTest('PasswordHasher verifies correct password', async () => {
    const raw = 'correct_password_123';
    const hash = await PasswordHasher.hash(raw);
    const valid = await PasswordHasher.verify(raw, hash);
    assert.strictEqual(valid, true, 'Valid password must verify');
  });

  await runAsyncTest('PasswordHasher rejects wrong password', async () => {
    const raw = 'correct_password_123';
    const hash = await PasswordHasher.hash(raw);
    const valid = await PasswordHasher.verify('wrong_password', hash);
    assert.strictEqual(valid, false, 'Wrong password must be rejected');
  });

  await runAsyncTest('PasswordHasher rejects empty or invalid hash format safely', async () => {
    const valid = await PasswordHasher.verify('foo', 'malformed');
    assert.strictEqual(valid, false, 'Malformed hash must safely return false');
  });

  console.log('\n2. Testing Email Value Object (Domain Integrity)...');
  runTest('Email normalizes lowercase and trims', () => {
    const email = new Email('  AdMin@SuperShelf.io  ');
    assert.strictEqual(email.toString(), 'admin@supershelf.io');
    assert.strictEqual(email.domain, 'supershelf.io');
  });

  runTest('Email rejects invalid email format', () => {
    assert.throws(() => new Email('not-an-email'), /Invalid email format/);
    assert.throws(() => new Email(''), /Invalid email format/);
    assert.throws(() => new Email(null), /Invalid email format/);
  });

  console.log('\n3. Testing CsvSanitizer (Formula Injection Defense)...');
  runTest('CsvSanitizer sanitizes formula prefixes (=, +, -, @, tab, cr)', () => {
    assert.strictEqual(CsvSanitizer.sanitizeField('=CMD|...'), "'=CMD|...");
    assert.strictEqual(CsvSanitizer.sanitizeField('+SUM(1,2)'), "'+SUM(1,2)");
    assert.strictEqual(CsvSanitizer.sanitizeField('-10% discount'), "'-10% discount");
    assert.strictEqual(CsvSanitizer.sanitizeField('@mention'), "'@mention");
    assert.strictEqual(CsvSanitizer.sanitizeField('\tTabbed'), "'\tTabbed");
  });

  runTest('CsvSanitizer preserves safe strings and numbers', () => {
    assert.strictEqual(CsvSanitizer.sanitizeField('Jordan Belfort'), 'Jordan Belfort');
    assert.strictEqual(CsvSanitizer.sanitizeField('jordan@wallstreet.com'), 'jordan@wallstreet.com');
    assert.strictEqual(CsvSanitizer.sanitizeField(42), '42');
  });

  runTest('CsvSanitizer escapes double quotes correctly', () => {
    assert.strictEqual(CsvSanitizer.toCsvRow(['Name with "quotes"', '=malicious']), '"Name with ""quotes""","\'=malicious"');
  });

  console.log('\n4. Testing SessionService (opaque, revocable sessions)...');
  function makeSessionDb() {
    return {
      users: [],
      sessions: [],
      getUserById(id) { return this.users.find(u => u.id === id) || null; },
      getUserByEmail(email) { return this.users.find(u => u.email.toLowerCase() === email.toLowerCase()) || null; },
      saveUser(user) {
        const idx = this.users.findIndex(u => u.id === user.id || u.email.toLowerCase() === user.email.toLowerCase());
        if (idx >= 0) this.users[idx] = { ...this.users[idx], ...user };
        else this.users.push(user);
        return user;
      },
      getSession(id) { return this.sessions.find(s => s.id === id) || null; },
      saveSession(s) { this.sessions.push(s); return s; },
      deleteSession(id) { this.sessions = this.sessions.filter(s => s.id !== id); return true; },
      deleteSessionsForUser(userId) { this.sessions = this.sessions.filter(s => s.userId !== userId); return true; }
    };
  }
  const sessionDb = makeSessionDb();
  const sessions = new SessionService({ db: sessionDb, ttlSeconds: 3600 });
  sessionDb.saveUser({ id: 'usr_1', email: 'user@example.com', name: 'User 1', role: 'user' });

  runTest('SessionService issues an opaque token and stores only its hash', () => {
    const { token } = sessions.create({ id: 'usr_1' });
    assert(token.startsWith('sss_') && token.length > 40);
    assert(!JSON.stringify(sessionDb.sessions).includes(token), 'Raw token must not be stored');
    assert.strictEqual(sessions.verify(token).user.id, 'usr_1');
  });

  runTest('SessionService reads the role from the database on every request', () => {
    const { token } = sessions.create({ id: 'usr_1' });
    assert.strictEqual(sessions.verify(token).user.role, 'user');
    sessionDb.saveUser({ id: 'usr_1', email: 'user@example.com', role: 'admin' });
    assert.strictEqual(sessions.verify(token).user.role, 'admin');
    sessionDb.saveUser({ id: 'usr_1', email: 'user@example.com', role: 'user' });
  });

  runTest('SessionService revokes sessions immediately (logout)', () => {
    const { token } = sessions.create({ id: 'usr_1' });
    sessions.revoke(token);
    assert.strictEqual(sessions.verify(token), null);
  });

  runTest('SessionService rejects expired, unknown and disabled-user sessions', () => {
    const { token } = sessions.create({ id: 'usr_1' }, { ttlSeconds: 1 });
    sessionDb.sessions.find(s => s.id === SessionService.hash(token)).expiresAt = new Date(Date.now() - 1000).toISOString();
    assert.strictEqual(sessions.verify(token), null, 'expired');
    assert.strictEqual(sessions.verify('sss_' + 'x'.repeat(43)), null, 'unknown');
    const live = sessions.create({ id: 'usr_1' }).token;
    sessionDb.saveUser({ id: 'usr_1', email: 'user@example.com', disabled: true });
    assert.strictEqual(sessions.verify(live), null, 'disabled user');
    sessionDb.saveUser({ id: 'usr_1', email: 'user@example.com', disabled: false });
  });

  runTest('A document viewing token is never accepted as a session', () => {
    const viewToken = TokenService.generateToken({ documentId: 'doc_x', userEmail: 'admin@supershelf.io' });
    assert.strictEqual(sessions.verify(viewToken), null);
  });

  console.log('\n5. Testing AuthService (no auto-registration, stored roles)...');
  const mockDb = makeSessionDb();
  const googleStub = {
    async verifyIdToken(credential) {
      if (credential === 'valid_google_token_developer') {
        return { email: 'dev@company.com', name: 'Dev User', avatar: null, googleId: '123' };
      }
      if (credential === 'valid_google_token_outsider') {
        return { email: 'someone@gmail.com', name: 'Outsider', avatar: null, googleId: '456' };
      }
      throw new Error('Invalid Google ID token');
    }
  };
  const authService = new AuthService({
    db: mockDb,
    sessions: new SessionService({ db: mockDb, ttlSeconds: 3600 }),
    googleAuthVerifier: googleStub,
    allowedSignupDomains: ['company.com']
  });

  await runAsyncTest('AuthService rejects login for unknown user without auto-registration', async () => {
    await assert.rejects(
      () => authService.loginWithPassword('unknown@example.com', 'password123'),
      /Invalid email or password/
    );
    assert.strictEqual(mockDb.users.length, 0, 'No user should be auto-created during failed login');
  });

  await runAsyncTest('AuthService logs in existing user with hashed password', async () => {
    const hash = await PasswordHasher.hash('valid_secret_pass');
    mockDb.saveUser({ id: 'usr_existing', name: 'Existing Member', email: 'member@company.com', passwordHash: hash, role: 'user' });

    const result = await authService.loginWithPassword('member@company.com', 'valid_secret_pass');
    assert.strictEqual(result.user.email, 'member@company.com');
    assert(result.token.startsWith('sss_'));
    assert.strictEqual(result.user.passwordHash, undefined, 'Password hash must never be returned in user payload');
  });

  await runAsyncTest('AuthService rejects invalid password with generic error (no leak)', async () => {
    await assert.rejects(
      () => authService.loginWithPassword('member@company.com', 'wrong_pass'),
      (err) => err.message === 'Invalid email or password.'
    );
  });

  await runAsyncTest('AuthService does not reveal that an account is Google-only', async () => {
    mockDb.saveUser({ id: 'usr_oauth', name: 'OAuth User', email: 'oauth_only@company.com', passwordHash: null, provider: 'google', role: 'user' });
    await assert.rejects(
      () => authService.loginWithPassword('oauth_only@company.com', 'any_pass'),
      (err) => err.message === 'Invalid email or password.'
    );
  });

  await runAsyncTest('AuthService rejects plaintext stored passwords', async () => {
    mockDb.saveUser({ id: 'usr_plain', email: 'plain@company.com', passwordHash: 'supershelf2026', role: 'admin' });
    await assert.rejects(
      () => authService.loginWithPassword('plain@company.com', 'supershelf2026'),
      /Invalid email or password/
    );
  });

  await runAsyncTest('AuthService requires a verified Google token', async () => {
    await assert.rejects(
      () => authService.loginWithGoogle({ credential: null, email: 'admin@supershelf.io' }),
      /Google ID token is required/
    );
  });

  await runAsyncTest('Google users from an allowed domain register as plain members', async () => {
    const result = await authService.loginWithGoogle({ credential: 'valid_google_token_developer' });
    assert.strictEqual(result.user.email, 'dev@company.com');
    assert.strictEqual(result.user.role, 'user');
  });

  await runAsyncTest('Google users from other domains cannot self-register', async () => {
    await assert.rejects(
      () => authService.loginWithGoogle({ credential: 'valid_google_token_outsider' }),
      /No SuperShelf account/
    );
    assert(!mockDb.getUserByEmail('someone@gmail.com'));
  });

  await runAsyncTest('An "admin-looking" email gets no privileges: roles come from the database', async () => {
    mockDb.saveUser({ id: 'usr_lookalike', email: 'admin@company.com', passwordHash: await PasswordHasher.hash('lookalike_pass'), role: 'user' });
    const result = await authService.loginWithPassword('admin@company.com', 'lookalike_pass');
    assert.strictEqual(result.user.role, 'user');
  });

  await runAsyncTest('GoogleAuthVerifier refuses to work without a configured client ID', async () => {
    const verifier = new GoogleAuthVerifier('');
    await assert.rejects(() => verifier.verifyIdToken('anything-long-enough'), /not configured/);
  });

  console.log('\n6. Testing ApiKeyService (Masking & Secret Protection)...');
  const apiKeyMockDb = {
    keys: [],
    getApiKeys() { return this.keys; },
    saveApiKey(k) { this.keys.push(k); return k; },
    deleteApiKey(id) { this.keys = this.keys.filter(k => k.id !== id); return true; }
  };
  const apiKeyService = new ApiKeyService(apiKeyMockDb);

  runTest('ApiKeyService creates key and returns full secret on creation only', () => {
    const created = apiKeyService.createKey('Prod Integration');
    assert(created.key.startsWith('ss_live_'));
    assert(created.secret.startsWith('ss_sec_'));
  });

  runTest('ApiKeyService listKeys masks secrets and never leaks full secret', () => {
    const list = apiKeyService.listKeys();
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].secret, undefined, 'k.secret must be completely undefined in list output');
    assert(list[0].secretPreview.endsWith('...'));
  });

  runTest('ApiKeyService validates active api key', () => {
    const activeKey = apiKeyMockDb.keys[0].key;
    assert.strictEqual(apiKeyService.validateKey(activeKey), true);
    assert.strictEqual(apiKeyService.validateKey('invalid_key'), false);
  });

  console.log('\n7. Testing HTTP security end to end (real server)...');
  const { db } = await import('./server/services/db.js');
  const { default: app } = await import('./server/index.js');
  const server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = (method, url, body, headers = {}) => fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  try {
    // A regular member account, created directly in the database.
    db.saveUser({
      id: 'usr_member_http',
      name: 'Member',
      email: 'member@supershelf.test',
      passwordHash: await PasswordHasher.hash('member_password_123'),
      role: 'user',
      createdAt: new Date().toISOString()
    });

    const memberLogin = await json('POST', '/api/v1/auth/login', { email: 'member@supershelf.test', password: 'member_password_123' });
    const setCookie = memberLogin.headers.get('set-cookie') || '';
    const memberBody = await memberLogin.json();
    const memberCookie = setCookie.split(';')[0];

    await runAsyncTest('Login sets an httpOnly, SameSite=Strict session cookie and returns no token', async () => {
      assert.strictEqual(memberLogin.status, 200);
      assert(/HttpOnly/i.test(setCookie) && /SameSite=Strict/i.test(setCookie), setCookie);
      assert.strictEqual(memberBody.token, undefined);
      assert.strictEqual(memberBody.user.role, 'user');
    });

    await runAsyncTest('ATTACK BLOCKED: a member cannot turn a viewing token into an admin session', async () => {
      const mint = await json('POST', '/api/v1/tokens/generate', {
        documentId: 'doc_sec_arch_2026',
        userEmail: 'admin@supershelf.io',
        expiresInSeconds: 3600
      }, { Cookie: memberCookie });
      assert.strictEqual(mint.status, 200);
      const { token } = await mint.json();
      const asAdmin = await json('PATCH', '/api/v1/documents/doc_sec_arch_2026', { title: 'pwned' }, { Authorization: `Bearer ${token}` });
      assert.strictEqual(asAdmin.status, 401);
      const keys = await fetch(`${base}/api/v1/apikeys`, { headers: { Authorization: `Bearer ${token}` } });
      assert.strictEqual(keys.status, 401);
    });

    await runAsyncTest('ATTACK BLOCKED: a token forged with the old published secret is rejected', async () => {
      const crypto = await import('crypto');
      const payload = Buffer.from(JSON.stringify({
        userId: 'x', email: 'admin@supershelf.io', role: 'admin', exp: Math.floor(Date.now() / 1000) + 3600
      })).toString('base64url');
      const sig = crypto.createHmac('sha256', 'supershelf_hmac_master_secret_key_prod_v1').update(payload).digest('base64url');
      const res = await fetch(`${base}/api/v1/apikeys`, { headers: { Authorization: `Bearer ${payload}.${sig}` } });
      assert.strictEqual(res.status, 401);
    });

    await runAsyncTest('Members cannot mint tokens beyond the document policy', async () => {
      const res = await json('POST', '/api/v1/tokens/generate', {
        documentId: 'doc_sec_arch_2026', allowDownload: true, expiresInSeconds: 30 * 86400
      }, { Cookie: memberCookie });
      const body = await res.json();
      assert.strictEqual(body.permissions.allowDownload, false);
      const verified = TokenService.verifyToken(body.token, 'doc_sec_arch_2026');
      assert(Date.parse(verified.payload.expiresAt) - Date.now() <= 3600 * 1000 + 5000);
    });

    await runAsyncTest('Members are forbidden from admin endpoints', async () => {
      const res = await fetch(`${base}/api/v1/apikeys`, { headers: { Cookie: memberCookie } });
      assert.strictEqual(res.status, 403);
    });

    await runAsyncTest('Anonymous callers cannot list documents or read private metadata', async () => {
      assert.strictEqual((await fetch(`${base}/api/v1/documents`)).status, 401);
      assert.strictEqual((await fetch(`${base}/api/v1/documents/doc_sec_arch_2026`)).status, 401);
    });

    await runAsyncTest('A viewing token unlocks only public fields of its own document', async () => {
      const token = TokenService.generateToken({ documentId: 'doc_sec_arch_2026' });
      const res = await fetch(`${base}/api/v1/documents/doc_sec_arch_2026`, { headers: { 'X-Viewer-Token': token } });
      assert.strictEqual(res.status, 200);
      const { document } = await res.json();
      assert.strictEqual(document.filename, undefined);
      assert.strictEqual(document.viewCount, undefined);
      assert.strictEqual(document.settings.allowedDomains, undefined);
      const other = db.getDocuments().find(d => d.id !== 'doc_sec_arch_2026' && !d.isPublic);
      if (other) {
        const cross = await fetch(`${base}/api/v1/documents/${other.id}`, { headers: { 'X-Viewer-Token': token } });
        assert.strictEqual(cross.status, 403);
      }
    });

    await runAsyncTest('Chat on a private document needs a token for that document', async () => {
      const anon = await json('POST', '/api/v1/chat', { documentId: 'doc_sec_arch_2026', question: 'summary?' });
      assert.strictEqual(anon.status, 403);
      const wrongDoc = TokenService.generateToken({ documentId: 'some_other_doc' });
      const wrong = await json('POST', '/api/v1/chat', { documentId: 'doc_sec_arch_2026', question: 'summary?', token: wrongDoc });
      assert.strictEqual(wrong.status, 403);
      const right = TokenService.generateToken({ documentId: 'doc_sec_arch_2026' });
      const ok = await json('POST', '/api/v1/chat', { documentId: 'doc_sec_arch_2026', question: 'summary?', token: right });
      assert.strictEqual(ok.status, 200);
    });

    await runAsyncTest('Leads and analytics validate input', async () => {
      assert.strictEqual((await json('POST', '/api/v1/leads', { documentId: 'doc_sec_arch_2026', email: 'not-an-email' })).status, 400);
      assert.strictEqual((await json('POST', '/api/v1/leads', { documentId: 'doc_missing', email: 'a@b.co' })).status, 404);
      assert.strictEqual((await json('POST', '/api/v1/analytics/event', { documentId: 'doc_missing' })).status, 404);
      assert.strictEqual((await json('POST', '/api/v1/analytics/event', { documentId: 'doc_sec_arch_2026', duration: -5 })).status, 400);
    });

    await runAsyncTest('Cross-site cookie requests are blocked (CSRF)', async () => {
      const res = await json('PATCH', '/api/v1/documents/doc_sec_arch_2026', { title: 'csrf' }, { Cookie: memberCookie, Origin: 'https://evil.example' });
      assert.strictEqual(res.status, 403);
    });

    await runAsyncTest('Uploads that are not PDFs are rejected', async () => {
      const adminLogin = await json('POST', '/api/v1/auth/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
      assert.strictEqual(adminLogin.status, 200, 'bootstrap admin can sign in');
      const adminCookie = (adminLogin.headers.get('set-cookie') || '').split(';')[0];
      const form = new FormData();
      form.append('file', new Blob(['<html>not a pdf</html>'], { type: 'application/pdf' }), 'fake.pdf');
      const res = await fetch(`${base}/api/v1/documents`, { method: 'POST', headers: { Cookie: adminCookie }, body: form });
      assert.strictEqual(res.status, 400);
    });

    await runAsyncTest('Logout revokes the session server-side', async () => {
      const out = await fetch(`${base}/api/v1/auth/logout`, { method: 'POST', headers: { Cookie: memberCookie } });
      assert.strictEqual(out.status, 200);
      const me = await fetch(`${base}/api/v1/auth/me`, { headers: { Cookie: memberCookie } });
      assert.strictEqual(me.status, 401);
    });

    await runAsyncTest('Server errors do not leak internal messages', async () => {
      const res = await fetch(`${base}/api/v1/documents/doc_sec_arch_2026/view?token=garbage`);
      const body = await res.json();
      assert.strictEqual(res.status, 403);
      assert(!/signature|HMAC|stack/i.test(body.error));
    });
  } finally {
    server.close();
  }

  console.log('\n========================================');
  console.log(`Results: ${passed} Passed, ${failed} Failed`);
  console.log('========================================\n');
  if (failed > 0) process.exit(1);
}

testSuite().then(() => process.exit(process.exitCode || 0));
