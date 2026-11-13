import crypto from 'crypto';
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import request from 'supertest';
import { call } from '../helpers/http.js';

// Billing and sign-up are configured before the app (and its frozen config) is loaded.
process.env.SELF_SIGNUP_ENABLED = 'true';
process.env.BILLING_PROVIDER = 'stripe';
process.env.STRIPE_SECRET_KEY = 'sk_test_123';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
process.env.STRIPE_PRICE_STARTER = 'price_starter';
process.env.STRIPE_PRICE_PRO = 'price_pro';
process.env.LEGAL_COMPANY_NAME = '';

const { default: app } = await import('../../server/index.js');
const orgsRepo = await import('../../server/repos/orgs.js');
const usersRepo = await import('../../server/repos/users.js');
const leadsRepo = await import('../../server/repos/leads.js');
const { db } = await import('../../server/db/client.js');
const schema = await import('../../server/db/schema.js');
const { drain } = await import('../../server/jobs/queue.js');
const { storage } = await import('../../server/storage/index.js');
const { applyBillingEvent } = await import('../../server/billing/service.js');
const stripeProvider = await import('../../server/billing/providers/stripe.js');
const razorpayProvider = await import('../../server/billing/providers/razorpay.js');
const { purgeExpiredData } = await import('../../server/services/retention.js');
const { PLANS } = await import('../../server/billing/plans.js');
const { eq } = await import('../../server/node_modules/drizzle-orm/index.js');

/** A tiny but valid one-page PDF. */
function tinyPdf(text = 'hello') {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length + 30} >>\nstream\nBT /F1 12 Tf 20 100 Td (${text}) Tj ET\nendstream`,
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
/** Signs up a new organization and returns its admin cookie and ids. */
async function newOrg(name = `Org ${++counter}`) {
  const email = `owner${++counter}@launch.test`;
  const res = await call(app, 'POST', '/api/v1/auth/signup', {
    body: { name: 'Owner', email, password: 'a-very-long-password', organizationName: name, acceptTerms: true }
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const cookie = res.headers['set-cookie'][0].split(';')[0];
  return { cookie, orgId: res.body.user.orgId, name, email, userId: res.body.user.id };
}

const upload = (org, title = 'Doc') =>
  request(app)
    .post('/api/v1/documents')
    .set('Cookie', org.cookie)
    .field('title', title)
    .attach('file', tinyPdf(title), { filename: `${title}.pdf`, contentType: 'application/pdf' });

describe('self-service sign-up and legal acceptance', () => {
  it('creates an organization on the free plan and records the terms version', async () => {
    const org = await newOrg('Acme Signup');
    const row = await orgsRepo.getOrg(org.orgId);
    expect(row.plan).toBe('free');
    expect(row.termsVersion).toBeTruthy();
    expect(row.termsAcceptedAt).toBeTruthy();
    const me = await call(app, 'GET', '/api/v1/org', { cookie: org.cookie });
    expect(me.body.role).toBe('admin');
    expect(me.body.organization.plan).toBe('free');
  });

  it('refuses sign-up without accepting the terms, and with a weak password or a taken email', async () => {
    const base = { name: 'X', email: 'x1@launch.test', password: 'a-very-long-password', organizationName: 'Xorg' };
    expect((await call(app, 'POST', '/api/v1/auth/signup', { body: { ...base, acceptTerms: false } })).status).toBe(
      400
    );
    expect(
      (await call(app, 'POST', '/api/v1/auth/signup', { body: { ...base, password: 'short', acceptTerms: true } }))
        .status
    ).toBe(400);
    const org = await newOrg();
    expect(
      (await call(app, 'POST', '/api/v1/auth/signup', { body: { ...base, email: org.email, acceptTerms: true } }))
        .status
    ).toBe(409);
  });
});

describe('plan limits', () => {
  it('stops uploads at the free plan document limit with a 402 and the limit that was hit', async () => {
    const org = await newOrg();
    for (let i = 0; i < PLANS.free.limits.documents; i++) {
      const ok = await upload(org, `Doc${i}`);
      expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    }
    const blocked = await upload(org, 'One too many');
    expect(blocked.status).toBe(402);
    expect(blocked.body).toMatchObject({
      code: 'PLAN_LIMIT',
      resource: 'documents',
      plan: 'free',
      limit: 3,
      current: 3
    });
    expect(blocked.body.error).toMatch(/Upgrade/);
  });

  it('counts team members against the plan', async () => {
    const org = await newOrg(); // free plan: 1 member (the owner)
    const res = await call(app, 'POST', '/api/v1/org/members', {
      cookie: org.cookie,
      body: { email: 'second@launch.test', role: 'member' }
    });
    expect(res.status).toBe(402);
    expect(res.body.resource).toBe('members');
    await orgsRepo.updateOrg(org.orgId, { plan: 'starter' });
    const ok = await call(app, 'POST', '/api/v1/org/members', {
      cookie: org.cookie,
      body: { email: 'second@launch.test', role: 'member' }
    });
    expect(ok.status).toBe(201);
  });

  it('enforces the storage limit and never limits the internal plan', async () => {
    const org = await newOrg();
    await db.insert(schema.documents).values({
      id: `doc_big_${crypto.randomBytes(3).toString('hex')}`,
      orgId: org.orgId,
      title: 'Big',
      storageKey: 'big.pdf',
      fileSize: 99 * 1024 * 1024
    });
    const over = await upload(org, 'Tips over 100 MB'); // tiny file, but 99 MB are already used... plus this one
    expect(over.status).toBe(201); // 99 MB + a few hundred bytes is still under 100 MB
    await db.insert(schema.documents).values({
      id: `doc_big_${crypto.randomBytes(3).toString('hex')}`,
      orgId: org.orgId,
      title: 'Big 2',
      storageKey: 'big2.pdf',
      fileSize: 2 * 1024 * 1024
    });
    const blocked = await upload(org, 'Nope');
    expect(blocked.status).toBe(402);
    expect(['storageBytes', 'documents']).toContain(blocked.body.resource);

    await orgsRepo.updateOrg(org.orgId, { plan: 'internal' });
    expect((await upload(org, 'Fine now')).status).toBe(201);
  });

  it('shows plan, usage and plans in GET /billing', async () => {
    const org = await newOrg();
    await upload(org, 'One');
    const res = await call(app, 'GET', '/api/v1/billing', { cookie: org.cookie });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ billingEnabled: true, provider: 'stripe', manage: 'portal' });
    expect(res.body.current.plan.key).toBe('free');
    expect(res.body.usage.documents).toBe(1);
    expect(res.body.plans.map(p => p.key)).toEqual(['free', 'starter', 'pro', 'business']);
  });
});

describe('payment webhooks', () => {
  const secret = 'whsec_test_secret';
  const sign = (body, t = Math.floor(Date.now() / 1000)) =>
    `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;

  it('verifies Stripe signatures, rejects tampering and old timestamps', () => {
    const body = JSON.stringify({ id: 'evt_1', type: 'x' });
    const ok = stripeProvider.verifyWebhook(Buffer.from(body), { 'stripe-signature': sign(body) }, secret);
    expect(ok.id).toBe('evt_1');
    expect(() =>
      stripeProvider.verifyWebhook(Buffer.from(body + ' '), { 'stripe-signature': sign(body) }, secret)
    ).toThrow(/Invalid/);
    const old = Math.floor(Date.now() / 1000) - 3600;
    expect(() =>
      stripeProvider.verifyWebhook(Buffer.from(body), { 'stripe-signature': sign(body, old) }, secret)
    ).toThrow(/tolerance/);
    expect(() => stripeProvider.verifyWebhook(Buffer.from(body), {}, secret)).toThrow(/Missing/);
  });

  it('verifies Razorpay signatures', () => {
    const body = JSON.stringify({ event: 'subscription.activated', payload: {} });
    const sig = crypto.createHmac('sha256', 'rzp_secret').update(body).digest('hex');
    const ev = razorpayProvider.verifyWebhook(
      Buffer.from(body),
      { 'x-razorpay-signature': sig, 'x-razorpay-event-id': 'evt_rzp_1' },
      'rzp_secret'
    );
    expect(ev.id).toBe('evt_rzp_1');
    expect(() =>
      razorpayProvider.verifyWebhook(Buffer.from(body), { 'x-razorpay-signature': 'bad' }, 'rzp_secret')
    ).toThrow();
  });

  it('upgrades the plan from a checkout event, ignores a replay, and downgrades on cancellation', async () => {
    const org = await newOrg();
    const checkout = {
      id: 'evt_checkout_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          mode: 'subscription',
          client_reference_id: org.orgId,
          customer: 'cus_1',
          subscription: 'sub_1',
          metadata: { plan: 'pro' }
        }
      }
    };
    const raw = JSON.stringify(checkout);
    const res = await request(app)
      .post('/api/v1/billing/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', sign(raw))
      .send(raw);
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('applied');
    expect(await orgsRepo.getOrg(org.orgId)).toMatchObject({
      plan: 'pro',
      billingStatus: 'active',
      billingSubscriptionId: 'sub_1'
    });

    const replay = await request(app)
      .post('/api/v1/billing/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', sign(raw))
      .send(raw);
    expect(replay.body.result).toBe('duplicate');

    // Limits follow the plan at once.
    for (let i = 0; i < 4; i++) expect((await upload(org, `Pro${i}`)).status).toBe(201);

    const cancelled = JSON.stringify({
      id: 'evt_cancel_1',
      type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled', metadata: { orgId: org.orgId } } }
    });
    await request(app)
      .post('/api/v1/billing/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', sign(cancelled))
      .send(cancelled);
    expect(await orgsRepo.getOrg(org.orgId)).toMatchObject({
      plan: 'free',
      billingStatus: 'canceled',
      billingSubscriptionId: null
    });
    // Over the free limit now: existing documents stay, new ones are refused.
    expect((await upload(org, 'After downgrade')).status).toBe(402);
    expect((await call(app, 'GET', '/api/v1/documents', { cookie: org.cookie })).body.documents.length).toBe(4);
  });

  it('rejects unsigned or wrongly signed webhooks and unknown providers', async () => {
    const raw = JSON.stringify({ id: 'evt_x', type: 'customer.subscription.updated', data: { object: {} } });
    const unsigned = await request(app)
      .post('/api/v1/billing/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .send(raw);
    expect(unsigned.status).toBe(400);
    const forged = await request(app)
      .post('/api/v1/billing/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', 't=1,v1=00')
      .send(raw);
    expect(forged.status).toBe(400);
    expect((await request(app).post('/api/v1/billing/webhooks/paypal').send('{}')).status).toBe(404);
  });

  it('never lets a payment event change an internal-plan organization', async () => {
    const org = await orgsRepo.createOrg('Operator', undefined, { plan: 'internal' });
    const parsed = stripeProvider.parseEvent({
      id: 'evt_internal',
      type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_i', customer: 'cus_i', status: 'canceled', metadata: { orgId: org.id } } }
    });
    expect(await applyBillingEvent('stripe', parsed, 'customer.subscription.deleted')).toBe('ignored');
    expect((await orgsRepo.getOrg(org.id)).plan).toBe('internal');
  });
});

describe('leads: consent and erasure', () => {
  it('requires consent and records when and under which notice version', async () => {
    const org = await newOrg();
    const doc = (await upload(org, 'Gated')).body.document;
    const no = await call(app, 'POST', '/api/v1/leads', { body: { documentId: doc.id, email: 'reader@x.test' } });
    expect(no.status).toBe(400);
    const yes = await call(app, 'POST', '/api/v1/leads', {
      body: { documentId: doc.id, email: 'reader@x.test', consent: true }
    });
    expect(yes.status).toBe(201);
    const [lead] = await leadsRepo.listLeads(org.orgId);
    expect(lead.consentAt).toBeTruthy();
    expect(lead.consentVersion).toBeTruthy();
  });

  it('erases everything one person submitted, keeps others, fixes counters and audits without the email', async () => {
    const org = await newOrg();
    const doc = (await upload(org, 'Erase')).body.document;
    for (const email of ['gone@x.test', 'gone@x.test', 'stay@x.test']) {
      await call(app, 'POST', '/api/v1/leads', { body: { documentId: doc.id, email, consent: true } });
    }
    const res = await call(app, 'DELETE', '/api/v1/leads?email=Gone@X.test', { cookie: org.cookie });
    expect(res.body).toMatchObject({ success: true, removed: 2 });
    expect((await leadsRepo.listLeads(org.orgId)).map(l => l.email)).toEqual(['stay@x.test']);
    expect(
      (await call(app, 'GET', `/api/v1/documents/${doc.id}`, { cookie: org.cookie })).body.document.leadCount
    ).toBe(1);

    const audit = (await call(app, 'GET', '/api/v1/audit', { cookie: org.cookie })).body;
    const entry = JSON.stringify(audit);
    expect(entry).toContain('lead.erase');
    expect(entry.toLowerCase()).not.toContain('gone@x.test');
    expect((await call(app, 'DELETE', '/api/v1/leads', { cookie: org.cookie })).status).toBe(400);
  });

  it("does not let one organization erase another one's leads", async () => {
    const a = await newOrg();
    const b = await newOrg();
    const doc = (await upload(a, 'Mine')).body.document;
    await call(app, 'POST', '/api/v1/leads', { body: { documentId: doc.id, email: 'victim@x.test', consent: true } });
    const res = await call(app, 'DELETE', '/api/v1/leads?email=victim@x.test', { cookie: b.cookie });
    expect(res.body.removed).toBe(0);
    expect(await leadsRepo.listLeads(a.orgId)).toHaveLength(1);
  });
});

describe('organization data export', () => {
  it('returns a ZIP with the data, the PDFs and no secrets, and audits it', async () => {
    const org = await newOrg('Export Co');
    const doc = (await upload(org, 'Exported')).body.document;
    await call(app, 'POST', '/api/v1/leads', {
      body: { documentId: doc.id, email: 'lead@x.test', name: '=HYPERLINK("evil")', consent: true }
    });
    await call(app, 'POST', '/api/v1/analytics/event', { body: { documentId: doc.id, type: 'page_view', page: 1 } });
    await call(app, 'POST', '/api/v1/webhooks', {
      cookie: org.cookie,
      body: { url: 'https://example.com/hook', events: ['lead.captured'] }
    });
    await call(app, 'POST', '/api/v1/apikeys', { cookie: org.cookie, body: { name: 'k' } });

    const res = await request(app)
      .get('/api/v1/org/export')
      .set('Cookie', org.cookie)
      .buffer(true)
      .parse((r, cb) => {
        const chunks = [];
        r.on('data', c => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/zip');
    expect(res.headers['content-disposition']).toMatch(/supershelf-export-export-co-\d{4}-\d{2}-\d{2}\.zip/);

    const files = unzipSync(new Uint8Array(res.body));
    const names = Object.keys(files);
    expect(names).toEqual(
      expect.arrayContaining([
        'README.txt',
        'organization.json',
        'members.json',
        'documents.json',
        'leads.csv',
        'leads.json',
        'analytics_events.csv',
        'webhooks.json',
        'api_keys.json',
        'audit_log.csv'
      ])
    );
    const pdf = names.find(n => n.startsWith('documents/') && n.endsWith('.pdf'));
    expect(strFromU8(files[pdf]).startsWith('%PDF')).toBe(true);

    const leadsCsv = strFromU8(files['leads.csv']);
    expect(leadsCsv).toContain('lead@x.test');
    expect(leadsCsv).toContain(`'=HYPERLINK`); // formula neutralised
    expect(strFromU8(files['analytics_events.csv'])).toContain('page_view');

    const everything = names.map(n => (n.endsWith('.pdf') ? '' : strFromU8(files[n]))).join('\n');
    expect(everything).not.toMatch(/password_?hash|passwordHash/i);
    expect(everything).not.toMatch(/"secret"/);
    expect(everything).not.toMatch(/keyHash|key_hash/);

    expect(JSON.stringify((await call(app, 'GET', '/api/v1/audit', { cookie: org.cookie })).body)).toContain(
      'org.export'
    );
  });

  it("is admin only and scoped to the caller's organization", async () => {
    expect((await call(app, 'GET', '/api/v1/org/export')).status).toBe(401);
    const a = await newOrg('Org A');
    const b = await newOrg('Org B');
    await upload(a, 'Secret A');
    const res = await request(app)
      .get('/api/v1/org/export')
      .set('Cookie', b.cookie)
      .buffer(true)
      .parse((r, cb) => {
        const c = [];
        r.on('data', d => c.push(d));
        r.on('end', () => cb(null, Buffer.concat(c)));
      });
    const files = unzipSync(new Uint8Array(res.body));
    expect(Object.keys(files).some(n => n.startsWith('documents/'))).toBe(false);
    expect(strFromU8(files['documents.json'])).not.toContain('Secret A');
  });
});

describe('organization deletion', () => {
  it('needs the exact organization name to confirm', async () => {
    const org = await newOrg('Delete Me');
    const res = await call(app, 'POST', '/api/v1/org/deletion', { cookie: org.cookie, body: { confirm: 'delete me' } });
    expect(res.status).toBe(400);
    expect((await orgsRepo.getOrg(org.orgId)).deletionRequestedAt).toBeNull();
  });

  it('schedules deletion with a grace period, which can be cancelled and which the purge respects', async () => {
    const org = await newOrg('Grace Co');
    const res = await call(app, 'POST', '/api/v1/org/deletion', { cookie: org.cookie, body: { confirm: 'Grace Co' } });
    expect(res.status).toBe(202);
    const row = await orgsRepo.getOrg(org.orgId);
    expect(row.deletionScheduledFor.getTime()).toBeGreaterThan(Date.now() + 13 * 86_400_000);

    const { sweepScheduledDeletions, purgeOrg } = await import('../../server/services/orgDeletion.js');
    expect(await purgeOrg(org.orgId)).toBeNull(); // too early
    expect(await orgsRepo.getOrg(org.orgId)).toBeTruthy();

    const cancel = await call(app, 'DELETE', '/api/v1/org/deletion', { cookie: org.cookie });
    expect(cancel.status).toBe(200);
    expect((await orgsRepo.getOrg(org.orgId)).deletionScheduledFor).toBeNull();

    // Due organizations are found by the hourly sweep.
    await call(app, 'POST', '/api/v1/org/deletion', { cookie: org.cookie, body: { confirm: 'Grace Co' } });
    await orgsRepo.updateOrg(org.orgId, { deletionScheduledFor: new Date(Date.now() - 1000) });
    expect(await sweepScheduledDeletions()).toBeGreaterThanOrEqual(1);
    await drain();
    expect(await orgsRepo.getOrg(org.orgId)).toBeNull();
  });

  it('erases every trace: rows, files, orphaned accounts and sessions, but not another organization', async () => {
    const doomed = await newOrg('Doomed');
    const keeper = await newOrg('Keeper');
    const doc = (await upload(doomed, 'Doomed doc')).body.document;
    await call(app, 'POST', '/api/v1/leads', {
      body: { documentId: doc.id, email: 'lead@doomed.test', consent: true }
    });
    await call(app, 'POST', '/api/v1/analytics/event', { body: { documentId: doc.id, type: 'page_view', page: 1 } });
    const keepDoc = (await upload(keeper, 'Keeper doc')).body.document;

    // A person who belongs to both organizations survives; one who belongs only to Doomed does not.
    const shared = await usersRepo.createUser({ email: 'shared@launch.test', name: 'Shared' });
    await orgsRepo.setMembership(doomed.orgId, shared.id, 'member');
    await orgsRepo.setMembership(keeper.orgId, shared.id, 'member');

    const storageKey = (await db.select().from(schema.documents).where(eq(schema.documents.id, doc.id)))[0].storageKey;
    expect(await storage.exists(storageKey)).toBe(true);

    const res = await call(app, 'POST', '/api/v1/org/deletion', {
      cookie: doomed.cookie,
      body: { confirm: 'Doomed', immediate: true }
    });
    expect(res.status).toBe(202);
    await drain();

    expect(await orgsRepo.getOrg(doomed.orgId)).toBeNull();
    for (const table of [
      schema.documents,
      schema.leads,
      schema.analyticsEvents,
      schema.memberships,
      schema.sessions,
      schema.auditLog,
      schema.apiKeys,
      schema.webhooks
    ]) {
      expect(await db.select().from(table).where(eq(table.orgId, doomed.orgId)), table).toHaveLength(0);
    }
    expect(await storage.exists(storageKey)).toBe(false);
    expect(await usersRepo.getUserByEmail(doomed.email)).toBeFalsy();
    expect(await usersRepo.getUserByEmail('shared@launch.test')).toBeTruthy();

    const [log] = await db.select().from(schema.erasureLog).where(eq(schema.erasureLog.orgId, doomed.orgId));
    expect(log.details).toMatchObject({ documents: 1, leads: 1, accountsRemoved: 1 });
    expect(JSON.stringify(log)).not.toContain('Doomed doc');

    // The old session no longer works, and the other organization is untouched.
    expect((await call(app, 'GET', '/api/v1/org', { cookie: doomed.cookie })).status).toBe(401);
    expect((await call(app, 'GET', `/api/v1/documents/${keepDoc.id}`, { cookie: keeper.cookie })).status).toBe(200);
  });
});

describe('retention', () => {
  it('deletes analytics and audit entries past their retention period and keeps recent ones', async () => {
    const org = await newOrg();
    const doc = (await upload(org, 'Ret')).body.document;
    const old = new Date(Date.now() - 800 * 86_400_000);
    await db.insert(schema.analyticsEvents).values([
      { orgId: org.orgId, documentId: doc.id, sessionId: 's1', type: 'page_view', createdAt: old },
      { orgId: org.orgId, documentId: doc.id, sessionId: 's2', type: 'page_view' }
    ]);
    await db.insert(schema.auditLog).values({ orgId: org.orgId, action: 'old.action', createdAt: old });

    const removed = await purgeExpiredData();
    expect(removed.analyticsEvents).toBeGreaterThanOrEqual(1);
    const left = await db.select().from(schema.analyticsEvents).where(eq(schema.analyticsEvents.orgId, org.orgId));
    expect(left.map(e => e.sessionId)).toEqual(['s2']);
    expect((await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, 'old.action'))).length).toBe(0);
  });
});

describe('legal pages', () => {
  it('serves the policies, fills in placeholders, and marks unset ones and unreviewed drafts', async () => {
    const index = await call(app, 'GET', '/legal');
    expect(index.status).toBe(200);
    for (const slug of ['privacy', 'terms', 'dpa', 'subprocessors']) {
      const res = await call(app, 'GET', `/legal/${slug}`);
      expect(res.status, slug).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).not.toMatch(/\{\{\w+\}\}/); // every placeholder was filled or marked
    }
    const privacy = (await call(app, 'GET', '/legal/privacy')).text;
    expect(privacy).toContain('Privacy Policy');
    expect(privacy).toContain('[SET LEGAL_COMPANY_NAME]');
    expect(privacy).toContain('Draft.');
    expect(privacy).toContain('Grievance Officer');
    expect((await call(app, 'GET', '/legal/dpa')).text).toContain('Standard Contractual Clauses');
  });

  it('escapes configured values so they cannot inject markup', async () => {
    const { fillTemplate } = await import('../../server/routes/legal.js');
    expect(fillTemplate('Hello {{x}} {{y}}', { x: '<script>alert(1)</script>' })).toBe(
      'Hello &lt;script&gt;alert(1)&lt;/script&gt; {{y}}'
    );
  });
});

describe('demo data', () => {
  it('a fresh database has no leads and no made-up lead counters', async () => {
    const { listLeads } = await import('../../server/repos/leads.js');
    const defaultOrg = await orgsRepo.getDefaultOrg();
    const seeded = await db.select().from(schema.documents).where(eq(schema.documents.orgId, defaultOrg.id));
    expect(seeded.length).toBeGreaterThanOrEqual(3);
    for (const d of seeded.filter(
      x => x.id.startsWith('doc_') && ['doc_sec_arch_2026', 'doc_pitch_deck', 'doc_sdk_quickstart'].includes(x.id)
    )) {
      expect(d.leadCount, d.id).toBe(0);
    }
    const names = (await listLeads(defaultOrg.id)).map(l => l.email);
    for (const e of [
      'schen@cloudscale-security.io',
      'm.vance@fintech-fortress.com',
      'elena@vanguard-ventures.vc',
      'david@apex-capital.com'
    ]) {
      expect(names).not.toContain(e);
    }
  });

  it('the cleanup migration removes the sample and test leads wherever they are, and leaves real leads alone', async () => {
    const fs = await import('fs');
    const sqlText = fs.readFileSync(
      new URL('../../server/db/migrations/0010_remove_dummy_leads.sql', import.meta.url),
      'utf8'
    );
    const defaultOrg = await orgsRepo.getDefaultOrg();
    const { createLead, listLeads } = await import('../../server/repos/leads.js');
    const { createDocument } = await import('../../server/repos/documents.js');

    // What a developer's old database looked like: the user's own document holding two test leads and
    // two real ones (counter 4), plus a sample lead whose document no longer exists (no document link).
    await createDocument({
      id: 'doc_cleanup_mine',
      orgId: defaultOrg.id,
      title: 'Mine',
      storageKey: 'mine.pdf',
      leadCount: 4
    });
    const base = { orgId: defaultOrg.id, documentTitle: 'Mine' };
    const fixture = { name: 'Jordan Belfort', email: 'jordan@wallstreet.com', company: 'Stratton Oakmont' };
    await createLead({ ...base, documentId: 'doc_cleanup_mine', ...fixture });
    await createLead({ ...base, documentId: 'doc_cleanup_mine', ...fixture });
    await createLead({
      ...base,
      documentId: null,
      name: 'Sarah Chen',
      email: 'schen@cloudscale-security.io',
      company: 'CloudScale Systems'
    });
    // Real people who only resemble a fixture: same email but another name, same name but another email.
    await createLead({
      ...base,
      documentId: 'doc_cleanup_mine',
      name: 'David Lee',
      email: 'david@apex-capital.com',
      company: 'Apex Capital Partners'
    });
    await createLead({
      ...base,
      documentId: 'doc_cleanup_mine',
      name: 'Sarah Chen',
      email: 'sarah.chen@university.example',
      company: 'University'
    });

    for (const statement of sqlText.split('--> statement-breakpoint')) await db.$client.exec(statement);

    const emails = (await listLeads(defaultOrg.id)).map(l => l.email);
    expect(emails).not.toContain('jordan@wallstreet.com');
    expect(emails).not.toContain('schen@cloudscale-security.io');
    expect(emails).toContain('david@apex-capital.com');
    expect(emails).toContain('sarah.chen@university.example');
    const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, 'doc_cleanup_mine'));
    expect(doc.leadCount).toBe(2); // 4 minus the two test leads that were attached to it
  });
});
