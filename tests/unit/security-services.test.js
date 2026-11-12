import { describe, it, expect, beforeAll } from 'vitest';
import { PasswordHasher } from '../../server/services/passwordHasher.js';
import { CsvSanitizer } from '../../server/services/csvSanitizer.js';
import { Email } from '../../server/domain/email.js';
import { SessionService } from '../../server/services/sessionService.js';
import { TokenService } from '../../server/services/tokenService.js';
import { GoogleAuthVerifier } from '../../server/services/googleAuthVerifier.js';
import { AuthService } from '../../server/services/authService.js';
import { makeStores } from '../helpers/memoryStores.js';

describe('PasswordHasher', () => {
  it('produces a salted hash different from the plaintext', async () => {
    const hash = await PasswordHasher.hash('supershelf2026');
    expect(hash).not.toBe('supershelf2026');
    expect(hash).toContain(':');
  });

  it('verifies the correct password and rejects a wrong one', async () => {
    const hash = await PasswordHasher.hash('correct_password_123');
    expect(await PasswordHasher.verify('correct_password_123', hash)).toBe(true);
    expect(await PasswordHasher.verify('wrong_password', hash)).toBe(false);
  });

  it('rejects a malformed hash safely', async () => {
    expect(await PasswordHasher.verify('foo', 'malformed')).toBe(false);
  });
});

describe('Email value object', () => {
  it('normalizes case and whitespace', () => {
    const email = new Email('  AdMin@SuperShelf.io  ');
    expect(email.toString()).toBe('admin@supershelf.io');
    expect(email.domain).toBe('supershelf.io');
  });

  it('rejects invalid input', () => {
    expect(() => new Email('not-an-email')).toThrow(/Invalid email format/);
    expect(() => new Email('')).toThrow(/Invalid email format/);
    expect(() => new Email(null)).toThrow(/Invalid email format/);
  });
});

describe('CsvSanitizer (formula injection)', () => {
  it('neutralizes formula prefixes', () => {
    expect(CsvSanitizer.sanitizeField('=CMD|...')).toBe("'=CMD|...");
    expect(CsvSanitizer.sanitizeField('+SUM(1,2)')).toBe("'+SUM(1,2)");
    expect(CsvSanitizer.sanitizeField('-10% discount')).toBe("'-10% discount");
    expect(CsvSanitizer.sanitizeField('@mention')).toBe("'@mention");
    expect(CsvSanitizer.sanitizeField('\tTabbed')).toBe("'\tTabbed");
  });

  it('keeps safe strings and numbers', () => {
    expect(CsvSanitizer.sanitizeField('Jordan Belfort')).toBe('Jordan Belfort');
    expect(CsvSanitizer.sanitizeField('jordan@wallstreet.com')).toBe('jordan@wallstreet.com');
    expect(CsvSanitizer.sanitizeField(42)).toBe('42');
  });

  it('escapes double quotes', () => {
    expect(CsvSanitizer.toCsvRow(['Name with "quotes"', '=malicious'])).toBe('"Name with ""quotes""","\'=malicious"');
  });
});

describe('SessionService (opaque, revocable sessions)', () => {
  const s1 = makeStores();
  let sessions;

  beforeAll(async () => {
    s1.state.orgs.push({ id: 'org_1', name: 'Acme' });
    await s1.users.createUser({ id: 'usr_1', email: 'user@example.com', name: 'User 1' });
    await s1.orgs.setMembership('org_1', 'usr_1', 'member');
    sessions = new SessionService({ ttlSeconds: 3600, store: s1.sessionStore });
  });

  it('issues an opaque token and stores only its hash', async () => {
    const { token } = await sessions.create('usr_1', 'org_1');
    expect(token.startsWith('sss_')).toBe(true);
    expect(token.length).toBeGreaterThan(40);
    expect(JSON.stringify(s1.state.sessions)).not.toContain(token);
    expect((await sessions.verify(token)).id).toBe('usr_1');
  });

  it('reads the role from the membership on every request', async () => {
    const { token } = await sessions.create('usr_1', 'org_1');
    expect((await sessions.verify(token)).role).toBe('member');
    await s1.orgs.setMembership('org_1', 'usr_1', 'admin');
    expect((await sessions.verify(token)).role).toBe('admin');
    await s1.orgs.setMembership('org_1', 'usr_1', 'member');
  });

  it('revokes sessions immediately on logout', async () => {
    const { token } = await sessions.create('usr_1', 'org_1');
    await sessions.revoke(token);
    expect(await sessions.verify(token)).toBeNull();
  });

  it('rejects expired, unknown, disabled-user and removed-member sessions', async () => {
    const { token } = await sessions.create('usr_1', 'org_1');
    s1.state.sessions.find(s => s.id === SessionService.hash(token)).expiresAt = new Date(Date.now() - 1000);
    expect(await sessions.verify(token)).toBeNull();
    expect(await sessions.verify('sss_' + 'x'.repeat(43))).toBeNull();

    const live = (await sessions.create('usr_1', 'org_1')).token;
    await s1.users.updateUser('usr_1', { disabled: true });
    expect(await sessions.verify(live)).toBeNull();
    await s1.users.updateUser('usr_1', { disabled: false });

    s1.state.memberships = s1.state.memberships.filter(m => m.userId !== 'usr_1');
    expect(await sessions.verify(live)).toBeNull();
    await s1.orgs.setMembership('org_1', 'usr_1', 'member');
  });

  it('never accepts a document viewing token as a session', async () => {
    const viewToken = TokenService.generateToken({ documentId: 'doc_x', userEmail: 'admin@supershelf.io' });
    expect(await sessions.verify(viewToken)).toBeNull();
  });
});

describe('AuthService (no auto-registration, roles from memberships)', () => {
  const s2 = makeStores();
  let authService;

  beforeAll(() => {
    s2.state.orgs.push({ id: 'org_main', name: 'Main' });
    const googleStub = {
      async verifyIdToken(credential) {
        if (credential === 'valid_google_token_developer')
          return { email: 'dev@company.com', name: 'Dev User', avatar: null, googleId: '123' };
        if (credential === 'valid_google_token_outsider')
          return { email: 'someone@gmail.com', name: 'Outsider', avatar: null, googleId: '456' };
        throw new Error('Invalid Google ID token');
      }
    };
    authService = new AuthService({
      sessions: new SessionService({ ttlSeconds: 3600, store: s2.sessionStore }),
      googleAuthVerifier: googleStub,
      allowedSignupDomains: ['company.com'],
      users: s2.users,
      orgs: s2.orgs
    });
  });

  it('rejects an unknown user without auto-registering them', async () => {
    await expect(authService.loginWithPassword('unknown@example.com', 'password123')).rejects.toThrow(
      /Invalid email or password/
    );
    expect(s2.state.users).toHaveLength(0);
  });

  it('logs in an existing member and never returns the password hash', async () => {
    await s2.users.createUser({
      id: 'usr_existing',
      name: 'Existing Member',
      email: 'member@company.com',
      passwordHash: await PasswordHasher.hash('valid_secret_pass')
    });
    await s2.orgs.setMembership('org_main', 'usr_existing', 'member');
    const result = await authService.loginWithPassword('member@company.com', 'valid_secret_pass');
    expect(result.user.email).toBe('member@company.com');
    expect(result.user.orgId).toBe('org_main');
    expect(result.token.startsWith('sss_')).toBe(true);
    expect(result.user.passwordHash).toBeUndefined();
  });

  it('refuses users who belong to no organization', async () => {
    await s2.users.createUser({
      id: 'usr_orphan',
      email: 'orphan@company.com',
      passwordHash: await PasswordHasher.hash('orphan_password')
    });
    await expect(authService.loginWithPassword('orphan@company.com', 'orphan_password')).rejects.toThrow(
      /not a member of any organization/
    );
  });

  it('uses one generic error for a wrong password', async () => {
    await expect(authService.loginWithPassword('member@company.com', 'wrong_pass')).rejects.toThrow(
      /^Invalid email or password\.$/
    );
  });

  it('does not reveal that an account is Google-only', async () => {
    await s2.users.createUser({
      id: 'usr_oauth',
      email: 'oauth_only@company.com',
      passwordHash: null,
      provider: 'google'
    });
    await expect(authService.loginWithPassword('oauth_only@company.com', 'any_pass')).rejects.toThrow(
      /^Invalid email or password\.$/
    );
  });

  it('rejects plaintext stored passwords', async () => {
    await s2.users.createUser({ id: 'usr_plain', email: 'plain@company.com', passwordHash: 'supershelf2026' });
    await s2.orgs.setMembership('org_main', 'usr_plain', 'admin');
    await expect(authService.loginWithPassword('plain@company.com', 'supershelf2026')).rejects.toThrow(
      /Invalid email or password/
    );
  });

  it('requires a verified Google token', async () => {
    await expect(authService.loginWithGoogle({ credential: null, email: 'admin@supershelf.io' })).rejects.toThrow(
      /Google ID token is required/
    );
  });

  it('lets Google users from an allowed domain join as members', async () => {
    const result = await authService.loginWithGoogle({ credential: 'valid_google_token_developer' });
    expect(result.user).toMatchObject({ email: 'dev@company.com', role: 'member', orgId: 'org_main' });
  });

  it('does not let Google users from other domains self-register', async () => {
    await expect(authService.loginWithGoogle({ credential: 'valid_google_token_outsider' })).rejects.toThrow(
      /No SuperShelf account/
    );
    expect(await s2.users.getUserByEmail('someone@gmail.com')).toBeNull();
  });

  it('gives an "admin-looking" email no privileges', async () => {
    await s2.users.createUser({
      id: 'usr_lookalike',
      email: 'admin@company.com',
      passwordHash: await PasswordHasher.hash('lookalike_pass')
    });
    await s2.orgs.setMembership('org_main', 'usr_lookalike', 'member');
    const result = await authService.loginWithPassword('admin@company.com', 'lookalike_pass');
    expect(result.user.role).toBe('member');
  });

  it('GoogleAuthVerifier refuses to work without a client ID', async () => {
    await expect(new GoogleAuthVerifier('').verifyIdToken('anything-long-enough')).rejects.toThrow(/not configured/);
  });
});

describe('viewer token secret rotation', () => {
  it('accepts tokens signed with a previous key only while it is configured', async () => {
    const { config } = await import('../../server/config.js');
    const previousKey = 'previous-' + 'k'.repeat(40);
    const opts = { documentId: 'doc_rotation', expiresInSeconds: 600 };

    // A token issued before the rotation, signed with what is now the previous key.
    const oldToken = TokenService.generateToken(opts, previousKey);
    // A token issued after the rotation, signed with the current key.
    const newToken = TokenService.generateToken(opts);

    try {
      expect(TokenService.verifyToken(newToken, 'doc_rotation').valid).toBe(true);
      // Before SUPERSHELF_SECRET_KEY_PREVIOUS is set, the old token is rejected.
      expect(TokenService.verifyToken(oldToken, 'doc_rotation').valid).toBe(false);

      // During the rotation window both work.
      config.previousViewerTokenSecrets.push(previousKey);
      expect(TokenService.verifyToken(oldToken, 'doc_rotation').valid).toBe(true);
      expect(TokenService.verifyToken(newToken, 'doc_rotation').valid).toBe(true);

      // A key that was never configured is still rejected.
      const forged = TokenService.generateToken(opts, 'someone-else-' + 'x'.repeat(40));
      expect(TokenService.verifyToken(forged, 'doc_rotation').valid).toBe(false);

      // Window closed: the previous key is removed and the old token stops working.
      config.previousViewerTokenSecrets.length = 0;
      expect(TokenService.verifyToken(oldToken, 'doc_rotation').error).toMatch(/signature/i);
      expect(TokenService.verifyToken(newToken, 'doc_rotation').valid).toBe(true);
    } finally {
      config.previousViewerTokenSecrets.length = 0;
    }
  });
});
