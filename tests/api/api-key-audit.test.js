import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { call } from '../helpers/http.js';

// Sign-up is needed to create several organizations. Set before the app (and its frozen config) loads.
process.env.SELF_SIGNUP_ENABLED = 'true';
process.env.LEGAL_COMPANY_NAME = '';

const { default: app } = await import('../../server/index.js');
const apiKeys = await import('../../server/repos/apiKeys.js');
const { db } = await import('../../server/db/client.js');
const schema = await import('../../server/db/schema.js');
const { purgeExpiredData } = await import('../../server/services/retention.js');
const { lt, eq } = await import('../../server/node_modules/drizzle-orm/index.js');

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
/** A new organization: an admin session and one private document. */
async function newOrg() {
  const n = ++counter;
  const res = await call(app, 'POST', '/api/v1/auth/signup', {
    body: {
      name: 'Owner',
      email: `keyaudit${n}@audit.test`,
      password: 'a-very-long-password',
      organizationName: `Audit Org ${n}`,
      acceptTerms: true
    }
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const cookie = res.headers['set-cookie'][0].split(';')[0];
  const up = await request(app)
    .post('/api/v1/documents')
    .set('Cookie', cookie)
    .field('title', `Doc ${n}`)
    .field('isPublic', 'false')
    .attach('file', tinyPdf(), { filename: 'a.pdf', contentType: 'application/pdf' });
  expect(up.status, JSON.stringify(up.body)).toBe(201);
  return { cookie, orgId: res.body.user.orgId, docId: up.body.document.id };
}

const createKey = (org, name, scopes) =>
  call(app, 'POST', '/api/v1/apikeys', { cookie: org.cookie, body: scopes ? { name, scopes } : { name } });
const audit = org => call(app, 'GET', '/api/v1/apikeys/audit', { cookie: org.cookie });

/** Calls the API as a client: its own key, its own address and software. */
const asClient = (key, { ip, ua = 'client-app/1.0' }) => ({
  headers: { 'x-api-key': key, 'x-forwarded-for': ip, 'user-agent': ua }
});

/** The access log is written just after the response, so wait for it to appear. */
async function until(check, tries = 40) {
  let last;
  for (let i = 0; i < tries; i++) {
    last = await check();
    if (last.ok) return last.value;
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error('timed out waiting for the access log: ' + JSON.stringify(last?.value));
}

describe('access audit: which clients are connected to which key', () => {
  it('shows, per key, its permissions, whether the client is connected, and where it connects from', async () => {
    const org = await newOrg();
    const lms = (await createKey(org, 'University LMS', ['documents:read', 'tokens:create'])).body.apiKey;
    const reader = (await createKey(org, 'Reporting tool', ['documents:read'])).body.apiKey;
    await createKey(org, 'Partner (not live yet)', ['tokens:create']);

    // The LMS connects from two servers; the reporting tool from one.
    const one = asClient(lms.key, { ip: '203.0.113.10', ua: 'lms-node/2' });
    const two = asClient(lms.key, { ip: '203.0.113.11', ua: 'lms-node/2' });
    await call(app, 'GET', '/api/v1/documents', one);
    await call(app, 'POST', '/api/v1/tokens/generate', { ...one, body: { documentId: org.docId } });
    await call(app, 'GET', '/api/v1/documents', two);
    await call(app, 'GET', '/api/v1/documents', asClient(reader.key, { ip: '198.51.100.7', ua: 'reports/9' }));
    // The reporting tool tries something it was not given permission for.
    const refused = await call(app, 'POST', '/api/v1/tokens/generate', {
      ...asClient(reader.key, { ip: '198.51.100.7', ua: 'reports/9' }),
      body: { documentId: org.docId }
    });
    expect(refused.status).toBe(403);

    const res = await until(async () => {
      const r = await audit(org);
      const lmsRow = r.body.keys?.find(k => k.id === lms.id);
      return { ok: lmsRow?.requests30d === 3 && r.body.summary.denied30d === 1, value: r.body };
    });

    expect(res.summary).toMatchObject({ keys: 3, clientsConnected: 2, idleKeys: 0, neverUsedKeys: 1, denied30d: 1 });
    const row = id => res.keys.find(k => k.id === id);
    expect(row(lms.id)).toMatchObject({
      name: 'University LMS',
      scopes: ['documents:read', 'tokens:create'],
      status: 'active',
      requests30d: 3,
      sources30d: 2,
      denied30d: 0
    });
    expect(row(reader.id)).toMatchObject({
      scopes: ['documents:read'],
      status: 'active',
      requests30d: 2,
      sources30d: 1,
      denied30d: 1,
      lastIp: '198.51.100.7',
      lastUserAgent: 'reports/9'
    });
    const idle = res.keys.find(k => k.name === 'Partner (not live yet)');
    expect(idle).toMatchObject({ status: 'never_used', requests30d: 0, sources30d: 0, lastSeenAt: null });
    expect(JSON.stringify(res)).not.toContain(lms.key); // previews only, never the key
  });

  it('lists a key’s sources and recent requests, without query strings', async () => {
    const org = await newOrg();
    const key = (await createKey(org, 'Client A')).body.apiKey;
    const c = asClient(key.key, { ip: '192.0.2.44', ua: 'a-client' });
    await call(app, 'GET', `/api/v1/documents/${org.docId}?token=super-secret-token`, c);
    await call(app, 'GET', '/api/v1/documents', c);

    const res = await until(async () => {
      const r = await call(app, 'GET', `/api/v1/apikeys/${key.id}/activity`, { cookie: org.cookie });
      return { ok: r.body.requests?.length === 2, value: r.body };
    });
    expect(res.sources).toHaveLength(1);
    expect(res.sources[0]).toMatchObject({ ip: '192.0.2.44', userAgent: 'a-client', requests: 2, denied: 0 });
    expect(res.requests[0]).toMatchObject({ method: 'GET', path: '/api/v1/documents', status: 200, ip: '192.0.2.44' });
    expect(JSON.stringify(res.requests)).not.toContain('super-secret-token');
    expect(res.requests.map(r => r.path)).toContain(`/api/v1/documents/${org.docId}`);
  });

  it('keeps each organization’s audit to itself, and only for administrators', async () => {
    const a = await newOrg();
    const b = await newOrg();
    const keyA = (await createKey(a, 'Only in A')).body.apiKey;
    await call(app, 'GET', '/api/v1/documents', asClient(keyA.key, { ip: '192.0.2.1' }));

    expect(JSON.stringify((await audit(b)).body)).not.toContain('Only in A');
    expect((await call(app, 'GET', `/api/v1/apikeys/${keyA.id}/activity`, { cookie: b.cookie })).status).toBe(404);
    expect((await call(app, 'GET', '/api/v1/apikeys/audit')).status).toBe(401);
    // A client with a key cannot read the audit about itself or anyone else.
    expect((await call(app, 'GET', '/api/v1/apikeys/audit', { headers: { 'x-api-key': keyA.key } })).status).toBe(401);
  });
});

describe('permissions are changed by SuperShelf administrators, never by the client', () => {
  it('an administrator can change what a key may do, and it applies on the next request', async () => {
    const org = await newOrg();
    const key = (await createKey(org, 'Read-only client', ['documents:read'])).body.apiKey;
    const client = asClient(key.key, { ip: '192.0.2.50' });
    const mint = () => call(app, 'POST', '/api/v1/tokens/generate', { ...client, body: { documentId: org.docId } });

    expect((await mint()).status).toBe(403);

    const patched = await call(app, 'PATCH', `/api/v1/apikeys/${key.id}`, {
      cookie: org.cookie,
      body: { scopes: ['documents:read', 'tokens:create'] }
    });
    expect(patched.status).toBe(200);
    expect(patched.body.apiKey.scopes).toEqual(['documents:read', 'tokens:create']);
    expect((await mint()).status).toBe(200);

    // And back down again: the client loses the permission at once.
    await call(app, 'PATCH', `/api/v1/apikeys/${key.id}`, { cookie: org.cookie, body: { scopes: ['documents:read'] } });
    expect((await mint()).status).toBe(403);

    const log = await call(app, 'GET', '/api/v1/audit', { cookie: org.cookie });
    const updates = log.body.entries.filter(e => e.action === 'apikey.update');
    expect(updates).toHaveLength(2);
    expect(updates[1].meta.previousScopes).toEqual(['documents:read']);
    expect(updates[1].meta.scopes).toEqual(['documents:read', 'tokens:create']);
  });

  it('can rename a key', async () => {
    const org = await newOrg();
    const key = (await createKey(org, 'Old name')).body.apiKey;
    const res = await call(app, 'PATCH', `/api/v1/apikeys/${key.id}`, {
      cookie: org.cookie,
      body: { name: 'New name' }
    });
    expect(res.body.apiKey).toMatchObject({ name: 'New name', scopes: key.scopes });
  });

  it('refuses a client trying to change its own permissions', async () => {
    const org = await newOrg();
    const key = (await createKey(org, 'Sneaky client', ['documents:read'])).body.apiKey;
    const tries = [
      call(app, 'PATCH', `/api/v1/apikeys/${key.id}`, {
        headers: { 'x-api-key': key.key },
        body: { scopes: ['documents:read', 'tokens:create'] }
      }),
      call(app, 'PATCH', `/api/v1/apikeys/${key.id}`, { token: key.key, body: { scopes: ['tokens:create'] } }),
      call(app, 'POST', '/api/v1/apikeys', { headers: { 'x-api-key': key.key }, body: { name: 'Mine' } }),
      call(app, 'DELETE', `/api/v1/apikeys/${key.id}`, { headers: { 'x-api-key': key.key } })
    ];
    for (const r of await Promise.all(tries)) expect(r.status).toBe(401);
    expect((await apiKeys.getApiKey(org.orgId, key.id)).scopes).toEqual(['documents:read']);
  });

  it('rejects unknown scopes, empty changes and other organizations’ keys', async () => {
    const a = await newOrg();
    const b = await newOrg();
    const key = (await createKey(a, 'Key A')).body.apiKey;
    const patch = (org, body, id = key.id) => call(app, 'PATCH', `/api/v1/apikeys/${id}`, { cookie: org.cookie, body });

    expect((await patch(a, { scopes: ['everything'] })).status).toBe(400);
    expect((await patch(a, { scopes: [] })).status).toBe(400);
    expect((await patch(a, {})).status).toBe(400);
    expect((await patch(b, { name: 'Taken over' })).status).toBe(404);
    expect((await apiKeys.getApiKey(a.orgId, key.id)).name).toBe('Key A');
  });

  it('lists the available permissions with a description of each', async () => {
    const org = await newOrg();
    const res = await call(app, 'GET', '/api/v1/apikeys', { cookie: org.cookie });
    expect(res.body.availableScopes.map(s => s.id)).toEqual(apiKeys.API_KEY_SCOPES);
    for (const s of res.body.availableScopes) expect(s.description.length).toBeGreaterThan(10);
  });
});

describe('retention of the access log', () => {
  it('deletes entries older than the retention period and keeps recent ones', async () => {
    const org = await newOrg();
    const key = (await createKey(org, 'Retention client')).body.apiKey;
    const old = new Date(Date.now() - 400 * 86_400_000);
    await db.insert(schema.apiKeyRequests).values([
      { keyId: key.id, orgId: org.orgId, at: old, method: 'GET', path: '/old', status: 200 },
      { keyId: key.id, orgId: org.orgId, method: 'GET', path: '/recent', status: 200 }
    ]);
    const removed = await purgeExpiredData();
    expect(removed.apiKeyRequests).toBeGreaterThanOrEqual(1);
    const left = await db.select().from(schema.apiKeyRequests).where(eq(schema.apiKeyRequests.keyId, key.id));
    expect(left.map(r => r.path)).toEqual(['/recent']);
    expect(await db.select().from(schema.apiKeyRequests).where(lt(schema.apiKeyRequests.at, old))).toHaveLength(0);
  });
});
