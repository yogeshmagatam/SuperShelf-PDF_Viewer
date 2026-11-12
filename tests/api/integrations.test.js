import http from 'http';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import app from '../../server/index.js';
import { drain } from '../../server/jobs/queue.js';
import * as orgs from '../../server/repos/orgs.js';
import * as usersRepo from '../../server/repos/users.js';
import * as hooksRepo from '../../server/repos/webhooks.js';
import { sessions } from '../../server/services/container.js';
import { isPrivateAddress } from '../../server/services/netGuard.js';
import { sign } from '../../server/services/webhookService.js';
import { call } from '../helpers/http.js';

const SEC_DOC = 'doc_sec_arch_2026';
let org, admin, adminToken, member, memberToken;

/** Builds a second organization with its own admin and returns that admin's session token. */
async function otherOrgAdmin(name, email) {
  const other = await orgs.createOrg(name);
  const otherAdmin = await usersRepo.createUser({ email });
  await orgs.setMembership(other.id, otherAdmin.id, 'admin');
  return (await sessions.create(otherAdmin.id, other.id)).token;
}

beforeAll(async () => {
  org = await orgs.getDefaultOrg();
  admin = await usersRepo.getUserByEmail(process.env.ADMIN_EMAIL);
  adminToken = (await sessions.create(admin.id, org.id)).token;
  member = await usersRepo.createUser({ email: 'p3.member@example.com', name: 'P3 Member' });
  await orgs.setMembership(org.id, member.id, 'member');
  memberToken = (await sessions.create(member.id, org.id)).token;
  await drain(); // process the seeded documents
});

describe('webhooks', () => {
  const received = [];
  let receiverStatus = 200;
  let receiver, receiverUrl, hook;

  beforeAll(async () => {
    receiver = http.createServer((req, res) => {
      let data = '';
      req.on('data', c => {
        data += c;
      });
      req.on('end', () => {
        received.push({ headers: req.headers, body: data });
        res.writeHead(receiverStatus);
        res.end('ok');
      });
    });
    await new Promise(r => receiver.listen(0, '127.0.0.1', r));
    receiverUrl = `http://127.0.0.1:${receiver.address().port}/hook`;
  });

  afterAll(() => new Promise(r => receiver.close(r)));

  it('returns the secret once and never lists it again; members cannot manage them', async () => {
    const res = await call(app, 'POST', '/api/v1/webhooks', {
      token: adminToken,
      body: { url: receiverUrl, events: ['lead.captured', 'document.ready'] }
    });
    expect(res.status).toBe(201);
    hook = res.body.webhook;
    expect(hook.secret.startsWith('whsec_')).toBe(true);
    const listed = (await call(app, 'GET', '/api/v1/webhooks', { token: adminToken })).body;
    expect(listed.webhooks).toHaveLength(1);
    expect(listed.webhooks[0].secret).toBeUndefined();
    expect((await call(app, 'GET', '/api/v1/webhooks', { token: memberToken })).status).toBe(403);
  });

  it('rejects invalid URLs and event names', async () => {
    for (const body of [
      { url: 'not a url' },
      { url: 'ftp://example.com/x' },
      { url: receiverUrl, events: ['made.up'] }
    ]) {
      expect((await call(app, 'POST', '/api/v1/webhooks', { token: adminToken, body })).status).toBe(400);
    }
  });

  it('delivers a captured lead, signed', async () => {
    const lead = await call(app, 'POST', '/api/v1/leads', {
      body: { documentId: SEC_DOC, email: 'hook.lead@example.com', name: 'Hook Lead', company: 'Acme', consent: true }
    });
    expect(lead.status).toBe(201);
    await drain();
    expect(received).toHaveLength(1);
    const { headers, body } = received[0];
    const [t, v1] = headers['x-supershelf-signature'].split(',').map(p => p.split('=')[1]);
    expect(v1).toBe(sign(hook.secret, t, body));
    expect(Math.abs(Date.now() / 1000 - Number(t))).toBeLessThan(30);
    const payload = JSON.parse(body);
    expect(payload.event).toBe('lead.captured');
    expect(payload.data.email).toBe('hook.lead@example.com');
    expect(headers['x-supershelf-event']).toBe('lead.captured');
    const deliveries = (await call(app, 'GET', `/api/v1/webhooks/${hook.id}/deliveries`, { token: adminToken })).body;
    expect(deliveries.deliveries[0].status).toBe('delivered');
  });

  it('records failures and schedules a retry', async () => {
    receiverStatus = 500;
    received.length = 0;
    await call(app, 'POST', '/api/v1/leads', {
      body: { documentId: SEC_DOC, email: 'hook.lead2@example.com', consent: true }
    });
    await drain();
    expect(received).toHaveLength(1);
    const latest = (await call(app, 'GET', `/api/v1/webhooks/${hook.id}/deliveries`, { token: adminToken })).body
      .deliveries[0];
    expect(latest).toMatchObject({ status: 'retrying', responseStatus: 500 });
    expect(latest.lastError).toMatch(/HTTP 500/);
    receiverStatus = 200;
  });

  it('sends test events, and disabled webhooks receive nothing', async () => {
    received.length = 0;
    expect((await call(app, 'POST', `/api/v1/webhooks/${hook.id}/test`, { token: adminToken })).status).toBe(202);
    await drain();
    expect(received.some(r => JSON.parse(r.body).event === 'webhook.test')).toBe(true);

    await call(app, 'PATCH', `/api/v1/webhooks/${hook.id}`, { token: adminToken, body: { active: false } });
    received.length = 0;
    await call(app, 'POST', '/api/v1/leads', {
      body: { documentId: SEC_DOC, email: 'hook.lead3@example.com', consent: true }
    });
    await drain();
    expect(received).toHaveLength(0);
  });

  it('keeps webhooks private to their organization', async () => {
    const otherToken = await otherOrgAdmin('Webhook Other Corp', 'wh.other@example.com');
    expect((await call(app, 'GET', '/api/v1/webhooks', { token: otherToken })).body.webhooks).toEqual([]);
    expect((await call(app, 'DELETE', `/api/v1/webhooks/${hook.id}`, { token: otherToken })).status).toBe(404);
  });

  it('recognises private and internal addresses (SSRF guard)', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '192.168.0.9',
      '172.16.0.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      'not-an-ip'
    ]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700:4700::1111']) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it('cancels pending deliveries when a webhook is deleted', async () => {
    await call(app, 'PATCH', `/api/v1/webhooks/${hook.id}`, { token: adminToken, body: { active: true } });
    await call(app, 'POST', '/api/v1/leads', {
      body: { documentId: SEC_DOC, email: 'hook.lead4@example.com', consent: true }
    });
    expect((await call(app, 'DELETE', `/api/v1/webhooks/${hook.id}`, { token: adminToken })).status).toBe(200);
    received.length = 0;
    await drain();
    expect(received).toHaveLength(0);
    expect(await hooksRepo.listWebhooks(org.id)).toHaveLength(0);
  });
});

describe('API key scopes', () => {
  const newKey = async (name, scopes) =>
    (await call(app, 'POST', '/api/v1/apikeys', { token: adminToken, body: scopes ? { name, scopes } : { name } })).body
      .apiKey;

  it('a tokens:create key can mint tokens but not read documents', async () => {
    const created = await newKey('Tokens only', ['tokens:create']);
    expect(created.scopes).toEqual(['tokens:create']);
    const headers = { 'X-API-Key': created.key };
    const list = await call(app, 'GET', '/api/v1/documents', { headers });
    expect(list.status).toBe(403);
    expect(list.body.code).toBe('INSUFFICIENT_SCOPE');
    expect((await call(app, 'GET', `/api/v1/documents/${SEC_DOC}`, { headers })).status).toBe(403);
    expect(
      (await call(app, 'POST', '/api/v1/tokens/generate', { headers, body: { documentId: SEC_DOC } })).status
    ).toBe(200);
  });

  it('a read-only key cannot mint tokens; default keys have both scopes; bad scopes are rejected', async () => {
    const headers = { 'X-API-Key': (await newKey('Read only', ['documents:read'])).key };
    expect((await call(app, 'GET', '/api/v1/documents', { headers })).status).toBe(200);
    expect(
      (await call(app, 'POST', '/api/v1/tokens/generate', { headers, body: { documentId: SEC_DOC } })).status
    ).toBe(403);
    expect((await newKey('Default scopes')).scopes).toEqual(['documents:read', 'tokens:create']);
    expect(
      (
        await call(app, 'POST', '/api/v1/apikeys', {
          token: adminToken,
          body: { name: 'x', scopes: ['admin:everything'] }
        })
      ).status
    ).toBe(400);
    expect(
      (await call(app, 'POST', '/api/v1/apikeys', { token: adminToken, body: { name: 'x', scopes: [] } })).status
    ).toBe(400);
  });
});

describe('team management and audit log', () => {
  it('changes roles immediately and keeps at least one administrator', async () => {
    expect(
      (await call(app, 'PATCH', `/api/v1/org/members/${member.id}`, { token: adminToken, body: { role: 'admin' } }))
        .status
    ).toBe(200);
    expect((await sessions.verify(memberToken)).role).toBe('admin');
    expect(
      (await call(app, 'PATCH', `/api/v1/org/members/${member.id}`, { token: adminToken, body: { role: 'member' } }))
        .status
    ).toBe(200);
    expect((await orgs.listMembers(org.id)).filter(m => m.role === 'admin')).toHaveLength(1);
    expect(
      (await call(app, 'PATCH', `/api/v1/org/members/${admin.id}`, { token: adminToken, body: { role: 'member' } }))
        .status
    ).toBe(400);
    expect(
      (await call(app, 'PATCH', `/api/v1/org/members/${member.id}`, { token: memberToken, body: { role: 'admin' } }))
        .status
    ).toBe(403);
  });

  it('records sensitive actions with the actor, admins only, newest first, no secrets', async () => {
    const res = await call(app, 'GET', '/api/v1/audit?limit=100', { token: adminToken });
    expect(res.status).toBe(200);
    const { entries } = res.body;
    const actions = new Set(entries.map(e => e.action));
    for (const a of ['apikey.create', 'webhook.create', 'webhook.update', 'webhook.delete', 'member.role_change']) {
      expect(actions.has(a), a).toBe(true);
    }
    const created = entries.find(e => e.action === 'apikey.create');
    expect(created.actorLabel).toBe(process.env.ADMIN_EMAIL);
    expect(created.meta.scopes).toBeTruthy();
    expect(JSON.stringify(entries)).not.toContain('ss_live_');
    expect(entries.every((e, i) => i === 0 || e.id < entries[i - 1].id)).toBe(true);
    expect((await call(app, 'GET', '/api/v1/audit', { token: memberToken })).status).toBe(403);
  });

  it('pages the log and isolates organizations', async () => {
    const page1 = (await call(app, 'GET', '/api/v1/audit?limit=2', { token: adminToken })).body;
    expect(page1.entries).toHaveLength(2);
    expect(page1.next).toBeTruthy();
    const page2 = (await call(app, 'GET', `/api/v1/audit?limit=2&before=${page1.next}`, { token: adminToken })).body;
    expect(page2.entries.every(e => e.id < page1.next)).toBe(true);
    const otherToken = await otherOrgAdmin('Audit Other Corp', 'audit.other@example.com');
    expect((await call(app, 'GET', '/api/v1/audit', { token: otherToken })).body.entries).toEqual([]);
  });
});

describe('OpenAPI documentation', () => {
  it('serves a public 3.1 spec describing the main endpoints', async () => {
    const res = await call(app, 'GET', '/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const spec = res.body;
    expect(spec.openapi).toBe('3.1.0');
    for (const p of ['/api/v1/documents', '/api/v1/tokens/generate', '/api/v1/webhooks', '/api/v1/audit']) {
      expect(spec.paths[p], p).toBeTruthy();
    }
    expect(Object.keys(spec.paths).some(p => p.startsWith('/api/v1/chat'))).toBe(false);
    for (const [p, item] of Object.entries(spec.paths)) {
      for (const [m, op] of Object.entries(item)) {
        if (['get', 'post', 'patch', 'delete'].includes(m)) {
          expect(op.responses && op.summary, `${m} ${p}`).toBeTruthy();
        }
      }
    }
    expect((await call(app, 'GET', '/api/docs')).headers['content-type']).toContain('text/html');
  });
});
