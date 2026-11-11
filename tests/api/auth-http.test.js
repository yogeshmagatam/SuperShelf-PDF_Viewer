import { describe, it, expect, beforeAll } from 'vitest';
import app from '../../server/index.js';
import * as usersRepo from '../../server/repos/users.js';
import * as orgsRepo from '../../server/repos/orgs.js';
import { db } from '../../server/db/client.js';
import { apiKeys } from '../../server/db/schema.js';
import { PasswordHasher } from '../../server/services/passwordHasher.js';
import { TokenService } from '../../server/services/tokenService.js';
import { call, login } from '../helpers/http.js';

const SEC_DOC = 'doc_sec_arch_2026';
let defaultOrg, memberLogin, memberCookie, adminCookie;

beforeAll(async () => {
  defaultOrg = await orgsRepo.getDefaultOrg();
  const member = await usersRepo.createUser({
    id: 'usr_member_http',
    name: 'Member',
    email: 'member@supershelf.test',
    passwordHash: await PasswordHasher.hash('member_password_123')
  });
  await orgsRepo.setMembership(defaultOrg.id, member.id, 'member');
  memberLogin = await login(app, 'member@supershelf.test', 'member_password_123');
  memberCookie = memberLogin.cookie;
  adminCookie = (await login(app, process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD)).cookie;
});

describe('sessions and login', () => {
  it('sets an httpOnly SameSite=Strict cookie and returns no token', () => {
    expect(memberLogin.res.status).toBe(200);
    expect(memberLogin.setCookie).toMatch(/HttpOnly/i);
    expect(memberLogin.setCookie).toMatch(/SameSite=Strict/i);
    expect(memberLogin.res.body.token).toBeUndefined();
    expect(memberLogin.res.body.user.role).toBe('member');
  });

  it('lets the bootstrap admin sign in', () => {
    expect(adminCookie).toMatch(/=/);
  });
});

describe('access rules', () => {
  it('caps member-minted tokens at the document policy', async () => {
    const res = await call(app, 'POST', '/api/v1/tokens/generate', {
      cookie: memberCookie,
      body: { documentId: SEC_DOC, allowDownload: true, expiresInSeconds: 30 * 86400 }
    });
    expect(res.body.permissions.allowDownload).toBe(false);
    const verified = TokenService.verifyToken(res.body.token, SEC_DOC);
    expect(Date.parse(verified.payload.expiresAt) - Date.now()).toBeLessThanOrEqual(3600 * 1000 + 5000);
  });

  it('forbids members from admin endpoints', async () => {
    expect((await call(app, 'GET', '/api/v1/apikeys', { cookie: memberCookie })).status).toBe(403);
  });

  it('requires a token for chat on a private document', async () => {
    const anon = await call(app, 'POST', '/api/v1/chat', { body: { documentId: SEC_DOC, question: 'summary?' } });
    expect(anon.status).toBe(403);
    const wrong = await call(app, 'POST', '/api/v1/chat', {
      body: {
        documentId: SEC_DOC,
        question: 'summary?',
        token: TokenService.generateToken({ documentId: 'some_other_doc' })
      }
    });
    expect(wrong.status).toBe(403);
    const ok = await call(app, 'POST', '/api/v1/chat', {
      body: { documentId: SEC_DOC, question: 'summary?', token: TokenService.generateToken({ documentId: SEC_DOC }) }
    });
    expect(ok.status).toBe(200);
  });

  it('validates lead and analytics input', async () => {
    expect(
      (await call(app, 'POST', '/api/v1/leads', { body: { documentId: SEC_DOC, email: 'not-an-email' } })).status
    ).toBe(400);
    expect(
      (await call(app, 'POST', '/api/v1/leads', { body: { documentId: 'doc_missing', email: 'a@b.co' } })).status
    ).toBe(404);
    expect((await call(app, 'POST', '/api/v1/analytics/event', { body: { documentId: 'doc_missing' } })).status).toBe(
      404
    );
    expect(
      (await call(app, 'POST', '/api/v1/analytics/event', { body: { documentId: SEC_DOC, duration: -5 } })).status
    ).toBe(400);
  });

  it('blocks cross-site cookie requests (CSRF)', async () => {
    const res = await call(app, 'PATCH', `/api/v1/documents/${SEC_DOC}`, {
      cookie: memberCookie,
      headers: { Origin: 'https://evil.example' },
      body: { title: 'csrf' }
    });
    expect(res.status).toBe(403);
  });

  it('rejects uploads that are not PDFs', async () => {
    const res = await call(app, 'POST', '/api/v1/documents', { cookie: adminCookie }).attach(
      'file',
      Buffer.from('<html>not a pdf</html>'),
      { filename: 'fake.pdf', contentType: 'application/pdf' }
    );
    expect(res.status).toBe(400);
  });
});

describe('API keys', () => {
  it('shows the full key once, stores a hash, lists previews and can be revoked', async () => {
    const created = (await call(app, 'POST', '/api/v1/apikeys', { cookie: adminCookie, body: { name: 'Test key' } }))
      .body;
    expect(created.apiKey.key).toMatch(/^ss_live_.{32,}/);

    const listed = (await call(app, 'GET', '/api/v1/apikeys', { cookie: adminCookie })).body;
    const entry = listed.apiKeys.find(k => k.id === created.apiKey.id);
    expect(entry.key).toBeUndefined();
    expect(entry.secret).toBeUndefined();
    expect(created.apiKey.key.startsWith(entry.keyPreview.replace('…', ''))).toBe(true);

    const rows = await db.select().from(apiKeys);
    expect(JSON.stringify(rows)).not.toContain(created.apiKey.key);

    const headers = { 'X-API-Key': created.apiKey.key };
    expect((await call(app, 'GET', '/api/v1/documents', { headers })).status).toBe(200);
    expect((await call(app, 'DELETE', `/api/v1/apikeys/${created.apiKey.id}`, { cookie: adminCookie })).status).toBe(
      200
    );
    expect((await call(app, 'GET', '/api/v1/documents', { headers })).status).toBe(401);
  });
});

describe('logout and errors', () => {
  it('revokes the session server-side on logout', async () => {
    expect((await call(app, 'POST', '/api/v1/auth/logout', { cookie: memberCookie })).status).toBe(200);
    expect((await call(app, 'GET', '/api/v1/auth/me', { cookie: memberCookie })).status).toBe(401);
  });

  it('does not leak internal messages', async () => {
    const res = await call(app, 'GET', `/api/v1/documents/${SEC_DOC}/view?token=garbage`);
    expect(res.status).toBe(403);
    expect(res.body.error).not.toMatch(/signature|HMAC|stack/i);
  });
});
