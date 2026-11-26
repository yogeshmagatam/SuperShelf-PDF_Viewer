import { describe, it, expect, beforeAll } from 'vitest';
import app from '../../server/index.js';
import { drain } from '../../server/jobs/queue.js';
import * as orgs from '../../server/repos/orgs.js';
import * as usersRepo from '../../server/repos/users.js';
import { sessions } from '../../server/services/container.js';
import { call, login } from '../helpers/http.js';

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
    for (const a of ['apikey.create', 'member.role_change']) {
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

describe('member passwords', () => {
  const PASSWORD = 'correct-horse-battery-1';

  it('refuses to create a new account without an initial password', async () => {
    const res = await call(app, 'POST', '/api/v1/org/members', {
      token: adminToken,
      body: { email: 'no.password@example.com', role: 'member' }
    });
    expect(res.status).toBe(400);
    expect(await usersRepo.getUserByEmail('no.password@example.com')).toBeNull();
  });

  it('a member without a password cannot sign in until an admin sets one', async () => {
    const legacy = await usersRepo.createUser({ email: 'no.pw.yet@example.com' });
    const added = await call(app, 'POST', '/api/v1/org/members', {
      token: adminToken,
      body: { email: 'no.pw.yet@example.com', role: 'member' }
    });
    expect(added.status).toBe(201);
    const id = added.body.member.id;
    expect(id).toBe(legacy.id);
    const listed = () => call(app, 'GET', '/api/v1/org/members', { token: adminToken });
    expect((await listed()).body.members.find(m => m.id === id).hasPassword).toBe(false);
    expect((await login(app, 'no.pw.yet@example.com', PASSWORD)).res.status).toBe(401);

    const oldSession = (await sessions.create(id, org.id)).token;
    const set = await call(app, 'PUT', `/api/v1/org/members/${id}/password`, {
      token: adminToken,
      body: { password: PASSWORD }
    });
    expect(set.status).toBe(200);
    expect(await sessions.verify(oldSession)).toBeFalsy(); // signed out everywhere

    expect((await login(app, 'no.pw.yet@example.com', PASSWORD)).res.status).toBe(200);
    const members = (await listed()).body.members;
    expect(members.find(m => m.id === id).hasPassword).toBe(true);
    expect(JSON.stringify(members)).not.toMatch(/passwordHash|:[0-9a-f]{64}/);

    const audit = (await call(app, 'GET', '/api/v1/audit?limit=10', { token: adminToken })).body.entries;
    const entry = audit.find(e => e.action === 'member.password_set' && e.targetId === id);
    expect(entry).toBeTruthy();
    expect(JSON.stringify(entry)).not.toContain(PASSWORD);
  });

  it('an admin can set a password when adding someone', async () => {
    const added = await call(app, 'POST', '/api/v1/org/members', {
      token: adminToken,
      body: { email: 'with.password@example.com', role: 'member', password: PASSWORD }
    });
    expect(added.status).toBe(201);
    expect((await login(app, 'with.password@example.com', PASSWORD)).res.status).toBe(200);
  });

  it('refuses members, short passwords, yourself, non-members and people in another organization', async () => {
    const put = (id, token, password = PASSWORD) =>
      call(app, 'PUT', `/api/v1/org/members/${id}/password`, { token, body: { password } });

    expect((await put(admin.id, memberToken)).status).toBe(403);
    expect((await put(member.id, adminToken, 'short')).status).toBe(400);
    expect((await put(admin.id, adminToken)).status).toBe(400);

    const outsider = await usersRepo.createUser({ email: 'outsider@example.com' });
    expect((await put(outsider.id, adminToken)).status).toBe(404);

    // Shared with another organization: an admin here must not be able to take the account over.
    const otherToken = await otherOrgAdmin('Password Other Corp', 'pw.other@example.com');
    const otherOrgId = (await sessions.verify(otherToken)).orgId;
    const shared = await usersRepo.createUser({ email: 'shared.person@example.com' });
    await orgs.setMembership(org.id, shared.id, 'member');
    await orgs.setMembership(otherOrgId, shared.id, 'member');
    expect((await put(shared.id, adminToken)).status).toBe(409);
    expect((await login(app, 'shared.person@example.com', PASSWORD)).res.status).toBe(401);
  });
});

describe('OpenAPI documentation', () => {
  it('serves a public 3.1 spec describing the main endpoints', async () => {
    const res = await call(app, 'GET', '/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const spec = res.body;
    expect(spec.openapi).toBe('3.1.0');
    for (const p of ['/api/v1/documents', '/api/v1/tokens/generate', '/api/v1/audit']) {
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
