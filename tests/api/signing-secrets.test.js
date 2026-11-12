import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { call } from '../helpers/http.js';

// Sign-up is needed to create several organizations. Set before the app (and its frozen config) loads.
process.env.SELF_SIGNUP_ENABLED = 'true';
process.env.LEGAL_COMPANY_NAME = '';

const { default: app } = await import('../../server/index.js');
const { TokenService } = await import('../../server/services/tokenService.js');
const signing = await import('../../server/services/signingSecrets.js');
const apiKeys = await import('../../server/repos/apiKeys.js');
const { db } = await import('../../server/db/client.js');
const schema = await import('../../server/db/schema.js');
const { eq } = await import('../../server/node_modules/drizzle-orm/index.js');

function tinyPdf() {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Length 44 >>\nstream\nBT /F1 12 Tf 20 100 Td (hi) Tj ET\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach(o => (out += `${String(o).padStart(10, '0')} 00000 n \n`));
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out);
}

let counter = 0;
/** A new organization with an admin session, one private document and an API key. */
async function newOrg() {
  const n = ++counter;
  const res = await call(app, 'POST', '/api/v1/auth/signup', {
    body: {
      name: 'Owner',
      email: `signing${n}@secrets.test`,
      password: 'a-very-long-password',
      organizationName: `Signing Org ${n}`,
      acceptTerms: true
    }
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const cookie = res.headers['set-cookie'][0].split(';')[0];
  const orgId = res.body.user.orgId;
  const up = await request(app)
    .post('/api/v1/documents')
    .set('Cookie', cookie)
    .field('title', `Private ${n}`)
    .field('isPublic', 'false')
    .attach('file', tinyPdf(), { filename: 'a.pdf', contentType: 'application/pdf' });
  expect(up.status, JSON.stringify(up.body)).toBe(201);
  const key = (await apiKeys.createApiKey(orgId, 'test key')).key;
  return { cookie, orgId, key, docId: up.body.document.id };
}

const generate = org => call(app, 'POST', '/api/v1/signing-secrets', { cookie: org.cookie });
const list = org => call(app, 'GET', '/api/v1/signing-secrets', { cookie: org.cookie });
const mint = async (org, docId = org.docId) =>
  (
    await call(app, 'POST', '/api/v1/tokens/generate', {
      headers: { 'x-api-key': org.key },
      body: { documentId: docId }
    })
  ).body.token;
const view = (docId, token) => call(app, 'GET', `/api/v1/documents/${docId}/view?token=${encodeURIComponent(token)}`);

describe('platform default (no organization secret yet)', () => {
  it('reports platform mode and signs with the platform key', async () => {
    const org = await newOrg();
    const res = await list(org);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ mode: 'platform', secrets: [], platformKeyAcceptedUntil: null });

    const token = await mint(org);
    expect(TokenService.verifyToken(token, org.docId).valid).toBe(true);
    expect((await view(org.docId, token)).status).toBe(200);
  });
});

describe('generating an organization secret', () => {
  it('returns the secret once, stores it encrypted, and lists only a preview', async () => {
    const org = await newOrg();
    const res = await generate(org);
    expect(res.status).toBe(201);
    const { secret, id, keyPreview } = res.body.signingSecret;
    expect(secret).toMatch(/^ss_sec_[0-9a-f]{64}$/);
    expect(keyPreview).toBe(secret.slice(0, 11) + '…');

    const listed = await list(org);
    expect(listed.body.mode).toBe('organization');
    expect(listed.body.secrets).toHaveLength(1);
    expect(listed.body.secrets[0]).toMatchObject({ id, status: 'active' });
    expect(JSON.stringify(listed.body)).not.toContain(secret);

    const [row] = await db.select().from(schema.orgSigningSecrets).where(eq(schema.orgSigningSecrets.id, id));
    expect(row.secretEnc).not.toContain(secret);
    expect(signing.decryptSecret(row.secretEnc)).toBe(secret);
  });

  it('signs new tokens with it, not with the platform key', async () => {
    const org = await newOrg();
    const { secret } = (await generate(org)).body.signingSecret;
    const token = await mint(org);

    expect(TokenService.verifyToken(token, org.docId).valid).toBe(false); // platform key rejects it
    expect(TokenService.verifyToken(token, org.docId, secret).valid).toBe(true);
    expect((await view(org.docId, token)).status).toBe(200);
  });

  it('accepts a token the customer signs themselves with the secret', async () => {
    const org = await newOrg();
    const { secret } = (await generate(org)).body.signingSecret;
    const own = TokenService.generateToken({ documentId: org.docId, expiresInSeconds: 600 }, secret);
    expect((await view(org.docId, own)).status).toBe(200);
  });

  it('keeps tokens signed with the platform key before the switch working until they would expire', async () => {
    const org = await newOrg();
    const before = await mint(org);
    const res = await generate(org);
    expect((await view(org.docId, before)).status).toBe(200);

    const info = (await list(org)).body;
    const until = new Date(info.platformKeyAcceptedUntil).getTime();
    expect(until - Date.now()).toBeGreaterThan(29 * 24 * 3600 * 1000);
    expect(res.status).toBe(201);
  });

  it('can be generated by admins only', async () => {
    const org = await newOrg();
    expect((await call(app, 'POST', '/api/v1/signing-secrets')).status).toBe(401);
    expect((await call(app, 'GET', '/api/v1/signing-secrets')).status).toBe(401);
    // An API key is not an admin session, whatever its scopes.
    expect((await call(app, 'POST', '/api/v1/signing-secrets', { headers: { 'x-api-key': org.key } })).status).toBe(
      401
    );
  });

  it('is recorded in the activity log without the secret', async () => {
    const org = await newOrg();
    const { secret } = (await generate(org)).body.signingSecret;
    const audit = await call(app, 'GET', '/api/v1/audit', { cookie: org.cookie });
    expect(JSON.stringify(audit.body)).toContain('signing_secret.create');
    expect(JSON.stringify(audit.body)).not.toContain(secret);
  });
});

describe('rotation and revocation', () => {
  it('retires the old secret (still verifies) and signs with the new one', async () => {
    const org = await newOrg();
    const first = (await generate(org)).body.signingSecret;
    const oldToken = await mint(org);
    const second = (await generate(org)).body.signingSecret;
    expect(second.secret).not.toBe(first.secret);

    const info = (await list(org)).body;
    expect(info.secrets.map(s => s.status)).toEqual(['active', 'retired']);

    const newToken = await mint(org);
    expect(TokenService.verifyToken(newToken, org.docId, second.secret).valid).toBe(true);
    expect(TokenService.verifyToken(newToken, org.docId, first.secret).valid).toBe(false);
    expect((await view(org.docId, oldToken)).status).toBe(200);
    expect((await view(org.docId, newToken)).status).toBe(200);
  });

  it('stops tokens signed with a revoked secret immediately', async () => {
    const org = await newOrg();
    const first = (await generate(org)).body.signingSecret;
    const oldToken = await mint(org);
    await generate(org);
    expect((await view(org.docId, oldToken)).status).toBe(200);

    const revoked = await call(app, 'DELETE', `/api/v1/signing-secrets/${first.id}`, { cookie: org.cookie });
    expect(revoked.status).toBe(200);
    expect((await view(org.docId, oldToken)).status).toBe(403);
    expect((await call(app, 'DELETE', `/api/v1/signing-secrets/${first.id}`, { cookie: org.cookie })).status).toBe(404);
  });

  it('keeps only a few retired secrets', async () => {
    const org = await newOrg();
    for (let i = 0; i < 5; i++) await generate(org);
    const info = (await list(org)).body;
    expect(info.secrets.filter(s => s.status === 'active')).toHaveLength(1);
    expect(info.secrets.filter(s => s.status === 'retired')).toHaveLength(2);
  });

  it('returns to the platform default when every secret is revoked', async () => {
    const org = await newOrg();
    const { id } = (await generate(org)).body.signingSecret;
    await call(app, 'DELETE', `/api/v1/signing-secrets/${id}`, { cookie: org.cookie });
    expect((await list(org)).body.mode).toBe('platform');
    const token = await mint(org);
    expect(TokenService.verifyToken(token, org.docId).valid).toBe(true);
  });
});

describe('isolation between organizations', () => {
  it("one organization's secret cannot open another organization's document", async () => {
    const a = await newOrg();
    const b = await newOrg();
    const { secret: secretA } = (await generate(a)).body.signingSecret;
    await generate(b);

    // A signs a token naming B's document with A's own secret.
    const forged = TokenService.generateToken({ documentId: b.docId, expiresInSeconds: 600 }, secretA);
    expect((await view(b.docId, forged)).status).toBe(403);

    // The same secret works for A's own document.
    const ok = TokenService.generateToken({ documentId: a.docId, expiresInSeconds: 600 }, secretA);
    expect((await view(a.docId, ok)).status).toBe(200);
  });

  it("an organization's token verifies through /tokens/verify without naming the document", async () => {
    const org = await newOrg();
    await generate(org);
    const token = await mint(org);
    const res = await call(app, 'POST', '/api/v1/tokens/verify', { body: { token } });
    expect(res.status).toBe(200);
    expect(res.body.payload.documentId).toBe(org.docId);

    const bad = await call(app, 'POST', '/api/v1/tokens/verify', { body: { token: token.slice(0, -3) + 'abc' } });
    expect(bad.status).toBe(403);
  });
});

describe('storage encryption', () => {
  it('round-trips and rejects tampering', () => {
    const stored = signing.encryptSecret('ss_sec_example');
    expect(stored).not.toContain('ss_sec_example');
    expect(signing.decryptSecret(stored)).toBe('ss_sec_example');

    const parts = stored.split('.');
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith('AA') ? 'BB' : 'AA');
    expect(() => signing.decryptSecret(parts.join('.'))).toThrow();
    expect(() => signing.decryptSecret('garbage')).toThrow();
  });
});

describe('a stored secret that can no longer be decrypted', () => {
  // As if SUPERSHELF_SECRET_KEY had been replaced after the secret was generated.
  const UNREADABLE = 'v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  async function breakSecret(id, { daysOld = 0 } = {}) {
    await db
      .update(schema.orgSigningSecrets)
      .set({ secretEnc: UNREADABLE, createdAt: new Date(Date.now() - daysOld * 86_400_000) })
      .where(eq(schema.orgSigningSecrets.id, id));
  }

  it('does not break token minting: the platform key is used and the document still opens', async () => {
    const org = await newOrg();
    const { id } = (await generate(org)).body.signingSecret;
    await breakSecret(id);

    const res = await call(app, 'POST', '/api/v1/tokens/generate', {
      headers: { 'x-api-key': org.key },
      body: { documentId: org.docId }
    });
    expect(res.status).toBe(200);
    expect(TokenService.verifyToken(res.body.token, org.docId).valid).toBe(true); // signed with the platform key
    expect((await view(org.docId, res.body.token)).status).toBe(200);
  });

  it('keeps working however old the unreadable secret is, because nothing readable is left to prefer', async () => {
    const org = await newOrg();
    const { id } = (await generate(org)).body.signingSecret;
    await breakSecret(id, { daysOld: 90 }); // well past the 30-day platform-key window
    const token = await mint(org);
    expect((await view(org.docId, token)).status).toBe(200);
  });

  it('is shown to the administrator, who can revoke it and generate a new one', async () => {
    const org = await newOrg();
    const { id } = (await generate(org)).body.signingSecret;
    await breakSecret(id);

    const info = (await list(org)).body;
    expect(info).toMatchObject({ mode: 'platform', unreadable: 1, platformKeyAcceptedUntil: null });
    expect(info.secrets[0]).toMatchObject({ id, readable: false });

    // A new secret works at once, and the broken one stays flagged until it is revoked.
    const fresh = (await generate(org)).body.signingSecret;
    const after = (await list(org)).body;
    expect(after).toMatchObject({ mode: 'organization', unreadable: 1 });
    const token = await mint(org);
    expect(TokenService.verifyToken(token, org.docId, fresh.secret).valid).toBe(true);
    expect((await view(org.docId, token)).status).toBe(200);

    expect((await call(app, 'DELETE', `/api/v1/signing-secrets/${id}`, { cookie: org.cookie })).status).toBe(200);
    expect((await list(org)).body.unreadable).toBe(0);
    expect((await view(org.docId, await mint(org))).status).toBe(200);
  });
});
