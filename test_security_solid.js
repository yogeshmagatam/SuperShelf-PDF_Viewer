import assert from 'assert';
import { PasswordHasher } from './server/services/passwordHasher.js';
import { CsvSanitizer } from './server/services/csvSanitizer.js';
import { Email } from './server/domain/email.js';
import { AuthTokenManager } from './server/services/authTokenManager.js';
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
    assert.strictEqual(email.isAdmin(), true);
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

  console.log('\n4. Testing AuthTokenManager (HMAC & Timing-Safe Verification)...');
  const tokenManager = new AuthTokenManager('test_secret_key_at_least_32_bytes_long_123');

  runTest('AuthTokenManager creates verifiable token for user', () => {
    const user = { id: 'usr_123', email: 'user@example.com', name: 'Test User' };
    const token = tokenManager.createToken(user);
    assert(token.includes('.'), 'Token must be header.sig or payload.sig format');

    const payload = tokenManager.verifyToken(token);
    assert(payload !== null, 'Token must verify successfully');
    assert.strictEqual(payload.email, 'user@example.com');
    assert.strictEqual(payload.role, 'user');
  });

  runTest('AuthTokenManager correctly assigns admin role to admin email', () => {
    const admin = { id: 'usr_admin', email: 'admin@supershelf.io', name: 'Super Admin' };
    const token = tokenManager.createToken(admin);
    const payload = tokenManager.verifyToken(token);
    assert.strictEqual(payload.role, 'admin');
  });

  runTest('AuthTokenManager rejects tampered signature using timingSafeEqual', () => {
    const user = { id: 'usr_123', email: 'user@example.com', name: 'Test User' };
    const token = tokenManager.createToken(user);
    const tampered = token.slice(0, -4) + 'abcd';
    const payload = tokenManager.verifyToken(tampered);
    assert.strictEqual(payload, null, 'Tampered token must be rejected');
  });

  runTest('AuthTokenManager rejects expired token', () => {
    const user = { id: 'usr_123', email: 'user@example.com', name: 'Test User' };
    const expiredToken = tokenManager.createToken(user, -10); // expired 10s ago
    const payload = tokenManager.verifyToken(expiredToken);
    assert.strictEqual(payload, null, 'Expired token must be rejected');
  });

  console.log('\n5. Testing AuthService (SRP, Security & Anti-Spoofing)...');
  const mockDb = {
    users: [],
    getUserByEmail(email) {
      return this.users.find(u => u.email.toLowerCase() === email.toLowerCase()) || null;
    },
    saveUser(user) {
      const idx = this.users.findIndex(u => u.id === user.id || u.email.toLowerCase() === user.email.toLowerCase());
      if (idx >= 0) this.users[idx] = { ...this.users[idx], ...user };
      else this.users.push(user);
      return user;
    }
  };

  const authService = new AuthService({
    db: mockDb,
    tokenManager,
    googleAuthVerifier: {
      async verifyIdToken(credential) {
        if (credential === 'valid_google_token_developer') {
          return { email: 'dev@company.com', name: 'Dev User', avatar: null, googleId: '123' };
        }
        throw new Error('Invalid Google ID token');
      }
    }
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
    mockDb.saveUser({
      id: 'usr_existing',
      name: 'Existing Member',
      email: 'member@company.com',
      passwordHash: hash,
      role: 'user'
    });

    const result = await authService.loginWithPassword('member@company.com', 'valid_secret_pass');
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.user.email, 'member@company.com');
    assert(result.token.length > 20);
    assert.strictEqual(result.user.passwordHash, undefined, 'Password hash must never be returned in user payload');
  });

  await runAsyncTest('AuthService rejects invalid password with generic error (no leak)', async () => {
    await assert.rejects(
      () => authService.loginWithPassword('member@company.com', 'wrong_pass'),
      (err) => {
        assert.strictEqual(err.message, 'Invalid email or password.');
        assert(!err.message.includes('supershelf2026'), 'Error must not leak passwords');
        return true;
      }
    );
  });

  await runAsyncTest('AuthService rejects empty password login on OAuth account', async () => {
    mockDb.saveUser({
      id: 'usr_oauth',
      name: 'OAuth User',
      email: 'oauth_only@company.com',
      passwordHash: null,
      provider: 'google',
      role: 'user'
    });

    await assert.rejects(
      () => authService.loginWithPassword('oauth_only@company.com', 'any_pass'),
      /Google Sign-In/
    );
  });

  await runAsyncTest('AuthService verifies Google token and rejects plain spoofed email body', async () => {
    await assert.rejects(
      () => authService.loginWithGoogle({ credential: null, email: 'admin@supershelf.io' }),
      /Google ID token is required/
    );

    const result = await authService.loginWithGoogle({ credential: 'valid_google_token_developer' });
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.user.email, 'dev@company.com');
    assert.strictEqual(result.user.role, 'user');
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

  console.log('\n7. Testing RBAC & Middleware Security Layer (In-Process)...');
  const { requireAuth, requireAdmin, createAuthToken } = await import('./server/routes/auth.js');

  function mockReqRes(headers = {}) {
    let statusCode = 200;
    let jsonBody = null;
    let nextCalled = false;

    const req = { headers };
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(data) {
        jsonBody = data;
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
      wasNextCalled: () => nextCalled
    };
  }

  runTest('requireAuth rejects request without Authorization header', () => {
    const ctx = mockReqRes({});
    requireAuth(ctx.req, ctx.res, ctx.next);
    assert.strictEqual(ctx.getStatus(), 401);
    assert.strictEqual(ctx.wasNextCalled(), false);
  });

  runTest('requireAuth rejects malformed or tampered token', () => {
    const ctx = mockReqRes({ authorization: 'Bearer invalid.tampered.token' });
    requireAuth(ctx.req, ctx.res, ctx.next);
    assert.strictEqual(ctx.getStatus(), 401);
    assert.strictEqual(ctx.wasNextCalled(), false);
  });

  runTest('requireAuth accepts valid user token', () => {
    const validToken = createAuthToken({ id: 'usr_1', email: 'user@example.com', name: 'User 1' });
    const ctx = mockReqRes({ authorization: `Bearer ${validToken}` });
    requireAuth(ctx.req, ctx.res, ctx.next);
    assert.strictEqual(ctx.wasNextCalled(), true);
    assert.strictEqual(ctx.req.user.email, 'user@example.com');
  });

  runTest('requireAdmin rejects regular user token (403)', () => {
    const userToken = createAuthToken({ id: 'usr_1', email: 'user@example.com', name: 'User 1' });
    const ctx = mockReqRes({ authorization: `Bearer ${userToken}` });
    requireAdmin(ctx.req, ctx.res, ctx.next);
    assert.strictEqual(ctx.getStatus(), 403);
    assert.strictEqual(ctx.wasNextCalled(), false);
  });

  runTest('requireAdmin accepts admin token', () => {
    const adminToken = createAuthToken({ id: 'usr_admin', email: 'admin@supershelf.io', name: 'Super Admin' });
    const ctx = mockReqRes({ authorization: `Bearer ${adminToken}` });
    requireAdmin(ctx.req, ctx.res, ctx.next);
    assert.strictEqual(ctx.wasNextCalled(), true);
    assert.strictEqual(ctx.req.user.role, 'admin');
  });

  console.log('\n========================================');
  console.log(`Results: ${passed} Passed, ${failed} Failed`);
  console.log('========================================\n');
  if (failed > 0) process.exit(1);
}

testSuite();
