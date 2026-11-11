/**
 * Regression tests for the Phase 1 security fixes. Each block maps to one class of
 * attack that used to work against SuperShelf; if any of these start failing, a fix
 * has been undone.
 *
 *  1. Forging an admin identity (viewing tokens as sessions, forged HMAC "sessions",
 *     the old published secret, spoofed headers, self-promotion).
 *  2. Viewing private documents without a valid token for that exact document.
 *  3. IDOR across organizations: every org-scoped resource addressed by id from
 *     another organization's session or API key.
 */
import crypto from 'crypto';
import { describe, it, expect, beforeAll } from 'vitest';
import app from '../../server/index.js';
import * as orgs from '../../server/repos/orgs.js';
import * as usersRepo from '../../server/repos/users.js';
import * as documents from '../../server/repos/documents.js';
import * as leadsRepo from '../../server/repos/leads.js';
import * as apiKeysRepo from '../../server/repos/apiKeys.js';
import { storage } from '../../server/storage/index.js';
import { sessions } from '../../server/services/container.js';
import { TokenService } from '../../server/services/tokenService.js';
import { PdfService } from '../../server/services/pdfService.js';
import { PasswordHasher } from '../../server/services/passwordHasher.js';
import { call, login } from '../helpers/http.js';

const DOC_A = 'doc_sec_arch_2026'; // seeded, private, belongs to org A (the default org)
const DOC_B = 'doc_idor_org_b'; // private, belongs to org B
const OLD_PUBLISHED_SECRET = 'supershelf_hmac_master_secret_key_prod_v1';

const b64u = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

/** Admin-only endpoints an attacker would most like to reach. */
const ADMIN_PROBES = [
  ['GET', '/api/v1/apikeys'],
  ['GET', '/api/v1/org/members'],
  ['GET', '/api/v1/audit'],
  ['GET', '/api/v1/leads'],
  ['GET', '/api/v1/webhooks'],
  ['PATCH', `/api/v1/documents/${DOC_A}`, { title: 'pwned' }]
];

let orgA, orgB, adminA, adminAToken, memberA, memberAToken, memberACookie, adminBToken, userB;
let keyA, keyB, publicDocId;

beforeAll(async () => {
  orgA = await orgs.getDefaultOrg();
  adminA = await usersRepo.getUserByEmail(process.env.ADMIN_EMAIL);
  adminAToken = (await sessions.create(adminA.id, orgA.id)).token;

  memberA = await usersRepo.createUser({
    email: 'member.a@example.com',
    name: 'Member A',
    passwordHash: await PasswordHasher.hash('member_a_password_123')
  });
  await orgs.setMembership(orgA.id, memberA.id, 'member');
  memberAToken = (await sessions.create(memberA.id, orgA.id)).token;
  memberACookie = (await login(app, 'member.a@example.com', 'member_a_password_123')).cookie;

  orgB = await orgs.createOrg('Org B');
  userB = await usersRepo.createUser({ email: 'admin.b@example.com', name: 'Admin B' });
  await orgs.setMembership(orgB.id, userB.id, 'admin');
  adminBToken = (await sessions.create(userB.id, orgB.id)).token;

  const keyB_ = 'org_b_doc.pdf';
  await storage.put(
    keyB_,
    PdfService.createDocumentPdf({
      title: 'Org B',
      pages: [{ heading: 'Org B only', body: ['confidential to org B'] }]
    })
  );
  await documents.createDocument({ id: DOC_B, orgId: orgB.id, title: 'Org B Secret', storageKey: keyB_ });

  keyA = await apiKeysRepo.createApiKey(orgA.id, 'Org A backend');
  keyB = await apiKeysRepo.createApiKey(orgB.id, 'Org B backend');

  publicDocId = (await documents.listDocuments(orgA.id)).find(d => d.isPublic)?.id;
});

// ---------------------------------------------------------------------------
describe('1. Forging an admin identity', () => {
  it('a viewing token is never accepted as a session, even one naming the admin', async () => {
    const minted = await call(app, 'POST', '/api/v1/tokens/generate', {
      cookie: memberACookie,
      body: { documentId: DOC_A, userEmail: process.env.ADMIN_EMAIL, expiresInSeconds: 3600 }
    });
    expect(minted.status).toBe(200);
    for (const [method, url, body] of ADMIN_PROBES) {
      const res = await call(app, method, url, { token: minted.body.token, body });
      expect(res.status, `${method} ${url}`).toBe(401);
    }
  });

  it('rejects a session-shaped token signed with the old published secret', async () => {
    const payload = b64u({
      userId: adminA.id,
      email: process.env.ADMIN_EMAIL,
      role: 'admin',
      orgId: orgA.id,
      exp: Math.floor(Date.now() / 1000) + 3600
    });
    const forged = `${payload}.${hmac(OLD_PUBLISHED_SECRET, payload)}`;
    for (const [method, url, body] of ADMIN_PROBES) {
      expect((await call(app, method, url, { token: forged, body })).status, `${method} ${url}`).toBe(401);
    }
  });

  it('rejects a session-shaped token signed with the real viewer secret', async () => {
    // Sessions are opaque random ids looked up server-side, not signed claims, so
    // knowing (or leaking) the HMAC key must not let anyone mint a session.
    const payload = b64u({
      userId: adminA.id,
      email: process.env.ADMIN_EMAIL,
      role: 'admin',
      orgId: orgA.id,
      exp: Math.floor(Date.now() / 1000) + 3600
    });
    const forged = `${payload}.${hmac(TokenService.getMasterSecret(), payload)}`;
    expect((await call(app, 'GET', '/api/v1/apikeys', { token: forged })).status).toBe(401);
    expect(
      (await call(app, 'GET', '/api/v1/apikeys', { cookie: `ss_session=${encodeURIComponent(forged)}` })).status
    ).toBe(401);
  });

  it('rejects unsigned "alg: none" JWTs', async () => {
    const jwt = `${b64u({ alg: 'none', typ: 'JWT' })}.${b64u({ sub: adminA.id, role: 'admin', orgId: orgA.id })}.`;
    expect((await call(app, 'GET', '/api/v1/apikeys', { token: jwt })).status).toBe(401);
  });

  it('rejects made-up and guessed session ids', async () => {
    for (const fake of ['sss_' + 'A'.repeat(43), 'sss_admin', `sss_${adminA.id}`]) {
      expect((await call(app, 'GET', '/api/v1/apikeys', { token: fake })).status).toBe(401);
      expect((await call(app, 'GET', '/api/v1/apikeys', { cookie: `ss_session=${fake}` })).status).toBe(401);
    }
  });

  it('ignores client-supplied role / user / org headers', async () => {
    const res = await call(app, 'GET', '/api/v1/apikeys', {
      token: memberAToken,
      headers: {
        'X-User-Role': 'admin',
        'X-Role': 'admin',
        'X-User-Id': adminA.id,
        'X-Org-Id': orgA.id,
        'X-Forwarded-User': process.env.ADMIN_EMAIL
      }
    });
    expect(res.status).toBe(403);
  });

  it('does not let a member promote themselves or add admins', async () => {
    expect(
      (await call(app, 'PATCH', `/api/v1/org/members/${memberA.id}`, { token: memberAToken, body: { role: 'admin' } }))
        .status
    ).toBe(403);
    expect(
      (
        await call(app, 'POST', '/api/v1/org/members', {
          token: memberAToken,
          body: { email: 'friend@example.com', role: 'admin' }
        })
      ).status
    ).toBe(403);
    expect((await orgs.getMembership(orgA.id, memberA.id)).role).toBe('member');
  });

  it('keeps public sign-up disabled', async () => {
    const res = await call(app, 'POST', '/api/v1/auth/signup', {
      body: { email: 'attacker@evil.example', password: 'p@ssword123456', role: 'admin' }
    });
    expect(res.status).toBe(403);
    expect(await usersRepo.getUserByEmail('attacker@evil.example')).toBeFalsy();
  });

  it('an API key is not a session and cannot reach admin endpoints', async () => {
    expect((await call(app, 'GET', '/api/v1/apikeys', { headers: { 'X-API-Key': keyA.key } })).status).toBe(401);
    expect((await call(app, 'GET', '/api/v1/org/members', { token: keyA.key })).status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
describe('2. Viewing private documents', () => {
  const routes = id => [`/api/v1/documents/${id}`, `/api/v1/documents/${id}/view`, `/api/v1/documents/${id}/download`];

  it('anonymous callers get nothing from a private document', async () => {
    for (const url of routes(DOC_A)) {
      const res = await call(app, 'GET', url);
      expect(res.status, url).toBe(401);
      expect(res.headers['content-type'], url).not.toMatch(/pdf/);
    }
  });

  it('a token for another document does not unlock this one', async () => {
    const other = TokenService.generateToken({ documentId: DOC_B, allowDownload: true });
    for (const url of routes(DOC_A)) {
      expect((await call(app, 'GET', url, { headers: { 'X-Viewer-Token': other } })).status, url).toBe(403);
      expect((await call(app, 'GET', `${url}?token=${encodeURIComponent(other)}`)).status, url).toBe(403);
    }
  });

  it('tampered, expired and old-secret tokens are rejected', async () => {
    const good = TokenService.generateToken({ documentId: DOC_A });
    const [body, sig] = good.split('.');
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString());
    const widened = `${b64u({ ...decoded, dl: true, docId: DOC_A })}.${sig}`;

    const realNow = Date.now;
    Date.now = () => realNow() - 2 * 3600 * 1000;
    const expired = TokenService.generateToken({ documentId: DOC_A, expiresInSeconds: 60 });
    Date.now = realNow;

    const oldSecretBody = b64u({ ...decoded, exp: Math.floor(Date.now() / 1000) + 3600 });
    const oldSecret = `${oldSecretBody}.${hmac(OLD_PUBLISHED_SECRET, oldSecretBody)}`;

    for (const bad of [good.slice(0, -3) + 'xyz', widened, expired, oldSecret, 'garbage', `${body}.`]) {
      const res = await call(app, 'GET', `/api/v1/documents/${DOC_A}/view?token=${encodeURIComponent(bad)}`);
      expect(res.status).toBe(403);
      expect(res.headers['content-type']).not.toMatch(/pdf/);
    }
  });

  it('a valid token streams the PDF but exposes only public metadata', async () => {
    const token = TokenService.generateToken({ documentId: DOC_A });
    const view = await call(app, 'GET', `/api/v1/documents/${DOC_A}/view`, { headers: { 'X-Viewer-Token': token } });
    expect(view.status).toBe(200);
    expect(view.headers['content-type']).toBe('application/pdf');
    expect(view.headers['cache-control']).toContain('no-store');

    const meta = await call(app, 'GET', `/api/v1/documents/${DOC_A}`, { headers: { 'X-Viewer-Token': token } });
    expect(meta.status).toBe(200);
    for (const field of ['filename', 'storageKey', 'orgId', 'viewCount']) {
      expect(meta.body.document[field], field).toBeUndefined();
    }
    expect(meta.body.document.settings.allowedDomains).toBeUndefined();
  });

  it('download stays blocked unless the token grants it', async () => {
    const noDl = TokenService.generateToken({ documentId: DOC_A, allowDownload: false });
    expect(
      (await call(app, 'GET', `/api/v1/documents/${DOC_A}/download`, { headers: { 'X-Viewer-Token': noDl } })).status
    ).toBe(403);
    const dl = TokenService.generateToken({ documentId: DOC_A, allowDownload: true });
    expect(
      (await call(app, 'GET', `/api/v1/documents/${DOC_A}/download`, { headers: { 'X-Viewer-Token': dl } })).status
    ).toBe(200);
  });

  it('chat on a private document needs a token for that document', async () => {
    expect(
      (await call(app, 'POST', '/api/v1/chat', { body: { documentId: DOC_A, question: 'secrets?' } })).status
    ).toBe(403);
    const wrong = TokenService.generateToken({ documentId: DOC_B });
    expect(
      (await call(app, 'POST', '/api/v1/chat', { body: { documentId: DOC_A, question: 'secrets?', token: wrong } }))
        .status
    ).toBe(403);
  });

  it('public documents are still viewable without a token', async () => {
    expect(publicDocId, 'seed data should include a public document').toBeTruthy();
    expect((await call(app, 'GET', `/api/v1/documents/${publicDocId}/view`)).status).toBe(200);
  });
});

// ---------------------------------------------------------------------------
describe('3. IDOR across organizations', () => {
  it('lists only the caller organization documents', async () => {
    const b = await call(app, 'GET', '/api/v1/documents', { token: adminBToken });
    expect(b.body.documents.map(d => d.id)).toEqual([DOC_B]);
    const a = await call(app, 'GET', '/api/v1/documents', { token: adminAToken });
    expect(a.body.documents.map(d => d.id)).not.toContain(DOC_B);
  });

  it("cannot read, edit or delete another organization's document", async () => {
    expect((await call(app, 'GET', `/api/v1/documents/${DOC_A}`, { token: adminBToken })).status).toBe(401);
    expect(
      (
        await call(app, 'PATCH', `/api/v1/documents/${DOC_A}`, {
          token: adminBToken,
          body: { title: 'x', isPublic: true }
        })
      ).status
    ).toBe(404);
    expect((await call(app, 'DELETE', `/api/v1/documents/${DOC_A}`, { token: adminBToken })).status).toBe(404);
    const stillThere = await documents.getDocument(orgA.id, DOC_A);
    expect(stillThere.isPublic).toBe(false);
    expect(stillThere.title).not.toBe('x');
    expect(stillThere.deletedAt ?? null).toBeNull();
  });

  it('works in both directions (org A cannot touch org B)', async () => {
    expect((await call(app, 'GET', `/api/v1/documents/${DOC_B}`, { token: adminAToken })).status).toBe(401);
    expect(
      (await call(app, 'PATCH', `/api/v1/documents/${DOC_B}`, { token: adminAToken, body: { title: 'x' } })).status
    ).toBe(404);
    expect((await call(app, 'DELETE', `/api/v1/documents/${DOC_B}`, { token: adminAToken })).status).toBe(404);
    expect(
      (await call(app, 'POST', '/api/v1/tokens/generate', { token: adminAToken, body: { documentId: DOC_B } })).status
    ).toBe(404);
  });

  it("cannot mint viewing tokens or read analytics for another organization's document", async () => {
    expect(
      (await call(app, 'POST', '/api/v1/tokens/generate', { token: adminBToken, body: { documentId: DOC_A } })).status
    ).toBe(404);
    expect((await call(app, 'GET', `/api/v1/analytics/documents/${DOC_A}`, { token: adminBToken })).status).toBe(404);
  });

  it('an API key is confined to its own organization', async () => {
    const headers = { 'X-API-Key': keyB.key };
    expect((await call(app, 'GET', `/api/v1/documents/${DOC_A}`, { headers })).status).toBe(401);
    expect((await call(app, 'POST', '/api/v1/tokens/generate', { headers, body: { documentId: DOC_A } })).status).toBe(
      404
    );
    const listed = await call(app, 'GET', '/api/v1/documents', { headers });
    expect(listed.body.documents.map(d => d.id)).toEqual([DOC_B]);
  });

  it("cannot read another organization's leads, even by filtering on its document id", async () => {
    await leadsRepo.createLead({
      orgId: orgA.id,
      documentId: DOC_A,
      documentTitle: 'A',
      name: 'Lead A',
      email: 'lead.of.org.a@example.com',
      company: 'A Co',
      role: '',
      capturedAtPage: 1
    });
    const list = await call(app, 'GET', `/api/v1/leads?documentId=${DOC_A}`, { token: adminBToken });
    expect(list.status).toBe(200);
    expect(list.body.leads).toEqual([]);
    const csv = await call(app, 'GET', `/api/v1/leads/export?documentId=${DOC_A}`, { token: adminBToken });
    expect(csv.status).toBe(200);
    expect(csv.text).not.toContain('lead.of.org.a@example.com');
  });

  it("cannot revoke another organization's API key", async () => {
    expect((await call(app, 'DELETE', `/api/v1/apikeys/${keyA.id}`, { token: adminBToken })).status).toBe(404);
    expect((await call(app, 'GET', '/api/v1/documents', { headers: { 'X-API-Key': keyA.key } })).status).toBe(200);
    const listedByB = await call(app, 'GET', '/api/v1/apikeys', { token: adminBToken });
    expect(listedByB.body.apiKeys.map(k => k.id)).not.toContain(keyA.id);
  });

  it("cannot change or remove another organization's members", async () => {
    expect(
      (await call(app, 'PATCH', `/api/v1/org/members/${memberA.id}`, { token: adminBToken, body: { role: 'admin' } }))
        .status
    ).toBe(404);
    expect((await call(app, 'DELETE', `/api/v1/org/members/${memberA.id}`, { token: adminBToken })).status).toBe(404);
    expect((await orgs.getMembership(orgA.id, memberA.id)).role).toBe('member');
    expect(await sessions.verify(memberAToken)).toBeTruthy();
    const listedByB = await call(app, 'GET', '/api/v1/org/members', { token: adminBToken });
    expect(listedByB.body.members.map(m => m.email)).not.toContain('member.a@example.com');
  });

  it("cannot see, edit, test or delete another organization's webhook", async () => {
    const created = await call(app, 'POST', '/api/v1/webhooks', {
      token: adminAToken,
      body: { url: 'http://127.0.0.1:9/hook' }
    });
    expect(created.status).toBe(201);
    const id = created.body.webhook.id;
    expect((await call(app, 'GET', '/api/v1/webhooks', { token: adminBToken })).body.webhooks).toEqual([]);
    expect((await call(app, 'GET', `/api/v1/webhooks/${id}/deliveries`, { token: adminBToken })).status).toBe(404);
    expect(
      (
        await call(app, 'PATCH', `/api/v1/webhooks/${id}`, {
          token: adminBToken,
          body: { url: 'https://attacker.example/steal' }
        })
      ).status
    ).toBe(404);
    expect((await call(app, 'POST', `/api/v1/webhooks/${id}/test`, { token: adminBToken })).status).toBe(404);
    expect((await call(app, 'DELETE', `/api/v1/webhooks/${id}`, { token: adminBToken })).status).toBe(404);
    const mine = await call(app, 'GET', '/api/v1/webhooks', { token: adminAToken });
    expect(mine.body.webhooks.find(h => h.id === id).url).toBe('http://127.0.0.1:9/hook');
  });

  it("never shows another organization's audit entries", async () => {
    const res = await call(app, 'GET', '/api/v1/audit?limit=100', { token: adminBToken });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body.entries)).not.toContain(adminA.id);
    expect(JSON.stringify(res.body.entries)).not.toContain(process.env.ADMIN_EMAIL);
  });

  it('a session is bound to the organization it was issued for', async () => {
    // userB is not a member of org A, so a session claiming org A must be refused.
    const crossSession = (await sessions.create(userB.id, orgA.id)).token;
    expect(await sessions.verify(crossSession)).toBeFalsy();
    expect((await call(app, 'GET', '/api/v1/documents', { token: crossSession })).status).toBe(401);
  });
});
