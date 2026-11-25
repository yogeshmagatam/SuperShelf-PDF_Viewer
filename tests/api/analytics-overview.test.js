import { describe, it, expect } from 'vitest';
import { call } from '../helpers/http.js';

// Sign-up is needed to create several organizations. Set before the app (and its frozen config) loads.
process.env.SELF_SIGNUP_ENABLED = 'true';
process.env.LEGAL_COMPANY_NAME = '';

const { default: app } = await import('../../server/index.js');
const { createDocument } = await import('../../server/repos/documents.js');
const { createLead } = await import('../../server/repos/leads.js');
const { insertEvents } = await import('../../server/repos/analytics.js');
const { periodFor, buildInsights } = await import('../../server/services/analyticsOverview.js');

const DAY = 86_400_000;
const HOUR = 3_600_000;
let counter = 0;

async function newOrg() {
  const n = ++counter;
  const res = await call(app, 'POST', '/api/v1/auth/signup', {
    body: {
      name: 'Owner',
      email: `analytics${n}@overview.test`,
      password: 'a-very-long-password',
      organizationName: `Analytics Org ${n}`,
      acceptTerms: true
    }
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return { cookie: res.headers['set-cookie'][0].split(';')[0], orgId: res.body.user.orgId, n };
}

const overview = (org, days = '') =>
  call(app, 'GET', `/api/v1/analytics/overview${days ? `?days=${days}` : ''}`, { cookie: org.cookie });

/** A reading session: the events one viewer load produces. */
function session(org, documentId, id, at, { device = 'Desktop', pages = [], query = null, gate = false } = {}) {
  const base = { orgId: org.orgId, documentId, sessionId: id };
  const events = [{ ...base, type: 'session_start', device, createdAt: new Date(at).toISOString() }];
  if (gate) events.push({ ...base, type: 'lead_gate_shown', page: 1, createdAt: new Date(at + 1000).toISOString() });
  pages.forEach(([page, seconds], i) =>
    events.push({
      ...base,
      type: 'page_view',
      page,
      duration: seconds,
      createdAt: new Date(at + 2000 + i * 1000).toISOString()
    })
  );
  if (query) events.push({ ...base, type: 'search', query, createdAt: new Date(at + 9000).toISOString() });
  return events;
}

/** Builds the organization used by most tests below. All numbers in the expectations come from this. */
async function seededOrg() {
  const org = await newOrg();
  const p = periodFor(30);
  const at = d => p.start + d * DAY + 3 * HOUR; // day d of the period, 03:00 UTC
  const prevAt = d => p.prevStart + d * DAY + 3 * HOUR;

  await createDocument({
    id: `doc_alpha_${org.n}`,
    orgId: org.orgId,
    title: 'Alpha',
    storageKey: 'a.pdf',
    numPages: 3,
    settings: { leadGate: { enabled: true } }
  });
  await createDocument({ id: `doc_beta_${org.n}`, orgId: org.orgId, title: 'Beta', storageKey: 'b.pdf', numPages: 2 });
  await createDocument({
    id: `doc_gamma_${org.n}`,
    orgId: org.orgId,
    title: 'Gamma',
    storageKey: 'g.pdf',
    numPages: 5,
    createdAt: new Date(p.start - 60 * DAY).toISOString()
  });
  const A = `doc_alpha_${org.n}`;
  const B = `doc_beta_${org.n}`;

  const events = [
    // Alpha (3 pages): one reader finishes it and is shown the lead form, one reads one page, one two pages.
    ...session(org, A, 's1', at(1), {
      pages: [
        [1, 10],
        [2, 20],
        [3, 30]
      ],
      gate: true
    }),
    ...session(org, A, 's2', at(2), { device: 'Mobile', pages: [[1, 5]], query: 'pricing' }),
    ...session(org, A, 's3', at(2) + HOUR, {
      pages: [
        [1, 15],
        [2, 15]
      ]
    }),
    // Beta (2 pages): one reader finishes, twelve leave after the first page.
    ...session(org, B, 's4', at(3), {
      pages: [
        [1, 20],
        [2, 20]
      ],
      query: 'PRICING '
    }),
    // The period before: a single short session on Alpha.
    ...session(org, A, 's5', prevAt(2), { pages: [[1, 10]] })
  ];
  for (let i = 0; i < 12; i++) events.push(...session(org, B, `bounce${i}`, at(5 + (i % 3)), { pages: [[1, 5]] }));
  await insertEvents(events);

  const lead = (documentId, when, who) =>
    createLead({
      orgId: org.orgId,
      documentId,
      documentTitle: 'x',
      name: who,
      email: `${who}@leads.test`,
      createdAt: new Date(when).toISOString()
    });
  await lead(A, at(1), 'ann');
  await lead(A, at(4), 'bob');
  await lead(null, at(6), 'cy'); // its document was deleted
  return { org, p, A, B, at };
}

describe('organization-wide analytics overview', () => {
  it('adds up every document: sessions, reading time, completion, leads and conversion', async () => {
    const { org } = await seededOrg();
    const res = await overview(org);
    expect(res.status).toBe(200);
    const o = res.body.overview;

    expect(o.range.days).toBe(30);
    expect(o.totals).toEqual({
      sessions: 16,
      leads: 3,
      totalSeconds: 195,
      avgSeconds: 12, // 195 s over 16 sessions
      completionRate: 12.5, // 2 of 16 reached the last page
      conversionRate: 18.8 // 3 leads over 16 sessions
    });
  });

  it('compares with the period before and says nothing when there is nothing to compare to', async () => {
    const { org } = await seededOrg();
    const o = (await overview(org)).body.overview;
    expect(o.previous).toMatchObject({ sessions: 1, leads: 0, avgSeconds: 10, completionRate: 0, conversionRate: 0 });
    expect(o.changes).toEqual({
      sessions: 1500, // 1 -> 16
      leads: null, // no leads before, so no percentage
      totalSeconds: 1850, // 10 s -> 195 s
      avgSeconds: 20, // 10 -> 12
      completionPoints: 12.5,
      conversionPoints: 18.8
    });
  });

  it('gives a daily trend with every day present, and the days add up to the totals', async () => {
    const { org, p } = await seededOrg();
    const o = (await overview(org)).body.overview;
    expect(o.daily).toHaveLength(30);
    expect(o.daily[0].date).toBe(new Date(p.start).toISOString().slice(0, 10));
    expect(o.daily.at(-1).date).toBe(new Date(p.end - DAY).toISOString().slice(0, 10));
    expect(o.daily.reduce((n, d) => n + d.sessions, 0)).toBe(16);
    expect(o.daily.reduce((n, d) => n + d.leads, 0)).toBe(3);
    expect(o.daily[1]).toMatchObject({ sessions: 1, leads: 1 }); // day 1: reader s1 and lead "ann"
    expect(o.daily[0]).toMatchObject({ sessions: 0, leads: 0 }); // a quiet day is zero, not missing
  });

  it('ranks the documents and reports each one’s own numbers', async () => {
    const { org, A, B } = await seededOrg();
    const o = (await overview(org)).body.overview;
    expect(o.documents.map(d => d.title)).toEqual(['Beta', 'Alpha', 'Gamma']);

    const beta = o.documents[0];
    expect(beta).toMatchObject({ id: B, sessions: 13, previousSessions: 0, leads: 0, completionRate: 7.7 });
    const alpha = o.documents[1];
    expect(alpha).toMatchObject({
      id: A,
      sessions: 3,
      previousSessions: 1,
      avgSeconds: 32,
      completionRate: 33.3,
      leads: 2,
      conversionRate: 66.7,
      hasLeadGate: true,
      gateShown: 1
    });
    expect(o.documents[2]).toMatchObject({ sessions: 0, avgSeconds: null, completionRate: null, conversionRate: null });
  });

  it('measures the lead form, devices and searches across all documents', async () => {
    const { org } = await seededOrg();
    const o = (await overview(org)).body.overview;
    expect(o.leadGate).toEqual({ shown: 1, captured: 2, rate: 100 }); // capped: leads can outnumber recorded impressions
    expect(o.devices).toEqual([
      { device: 'Desktop', sessions: 15 },
      { device: 'Mobile', sessions: 1 },
      { device: 'Tablet', sessions: 0 }
    ]);
    // "pricing" and "PRICING " are the same term, searched on two documents.
    expect(o.topSearches).toEqual([{ query: 'pricing', searches: 2, documents: 2 }]);
  });

  it('points out what is worth acting on, only when there are enough readers', async () => {
    const { org } = await seededOrg();
    const o = (await overview(org)).body.overview;
    expect(o.insights.map(i => i.type)).toEqual(['low_completion', 'drop_off', 'unused']);
    expect(o.insights[0].message).toBe('Only 7.7% of readers reach the last page of “Beta”.');
    expect(o.insights[1].message).toContain('page 1 of “Beta” don’t go on to page 2');
    expect(o.insights[2].message).toBe('“Gamma” had no readers in the last 30 days.');
    // Alpha has only three readers, so it produces no insight however it looks.
    expect(JSON.stringify(o.insights)).not.toContain('Alpha');
  });

  it('flags a lead form that captures nothing, once enough readers have seen the document', () => {
    const docs = [{ id: 'd', title: 'Gated', createdAt: new Date() }];
    const documents = [{ id: 'd', title: 'Gated', sessions: 25, completionRate: 80, leads: 0, hasLeadGate: true }];
    const insights = buildInsights({ documents, pages: [], docs, days: 30, startMs: 0 });
    expect(insights).toEqual([
      {
        type: 'gate_no_leads',
        severity: 'warn',
        documentId: 'd',
        message: '“Gated” has a lead form and 25 readers, but captured no leads.'
      }
    ]);
  });

  it('shows an organization with no activity as zeros and nulls, never as NaN or invented numbers', async () => {
    const org = await newOrg();
    const o = (await overview(org)).body.overview;
    expect(o.totals).toEqual({
      sessions: 0,
      leads: 0,
      totalSeconds: 0,
      avgSeconds: null,
      completionRate: null,
      conversionRate: null
    });
    expect(o.places).toEqual({ countries: [], cities: [], unknownCountry: 0, unknownCity: 0 });
    expect(o.changes).toEqual({
      sessions: null,
      leads: null,
      totalSeconds: null,
      avgSeconds: null,
      completionPoints: null,
      conversionPoints: null
    });
    expect(o.daily).toHaveLength(30);
    expect(o.daily.every(d => d.sessions === 0 && d.leads === 0)).toBe(true);
    expect(o.documents).toEqual([]);
    expect(o.leadGate).toBeNull();
    expect(o.insights).toEqual([]);
    expect(JSON.stringify(o)).not.toMatch(/NaN|Infinity/);
  });

  it('supports 7, 30, 90 and 365 days and refuses anything else', async () => {
    const { org } = await seededOrg();
    expect((await overview(org, 7)).body.overview.daily).toHaveLength(7);
    expect((await overview(org, 90)).body.overview.daily).toHaveLength(90);
    expect((await overview(org, 365)).body.overview.daily).toHaveLength(365);
    for (const bad of ['45', '0', 'abc', '-7']) expect((await overview(org, bad)).status, bad).toBe(400);
    // Seven days: only the readers from the last week are in the totals.
    const week = (await overview(org, 7)).body.overview;
    expect(week.totals.sessions).toBeLessThan(16);
  });

  it('keeps organizations apart and is for administrators only', async () => {
    const mine = await seededOrg();
    const other = await newOrg();
    expect((await overview(other)).body.overview.totals.sessions).toBe(0);
    expect(JSON.stringify((await overview(other)).body)).not.toContain('Alpha');
    expect((await overview(mine.org)).body.overview.totals.sessions).toBe(16);
    expect((await call(app, 'GET', '/api/v1/analytics/overview')).status).toBe(401);
  });
});

describe('one document, for a period', () => {
  it('reports its sessions, reading time, completion and leads for the chosen period', async () => {
    const { org, A } = await seededOrg();
    const doc = await call(app, 'GET', `/api/v1/analytics/documents/${A}?days=30`, { cookie: org.cookie });
    expect(doc.status).toBe(200);
    expect(doc.body.analytics).toMatchObject({
      sessions: 3,
      avgSecondsPerSession: 32,
      completionRate: 33.3,
      leadsInPeriod: 2
    });
    // Page times are per reader of that page: pages 1 and 2 were read by 3 and 2 readers.
    expect(doc.body.analytics.pageDurations.map(p => p.avgSeconds)).toEqual([10, 18, 30]);
    expect(doc.body.analytics.dropOffFunnel.map(p => p.retentionPct)).toEqual([100, 67, 33]);
  });

  it('still works without a period (all time) and rejects an unsupported one', async () => {
    const { org, A } = await seededOrg();
    const all = await call(app, 'GET', `/api/v1/analytics/documents/${A}`, { cookie: org.cookie });
    expect(all.status).toBe(200);
    expect(all.body.analytics.sessions).toBe(4); // includes the earlier period's session
    const bad = await call(app, 'GET', `/api/v1/analytics/documents/${A}?days=12`, { cookie: org.cookie });
    expect(bad.status).toBe(400);
  });
});

describe('insights are not fooled by the structure of a document', () => {
  const docs = [{ id: 'd', title: 'Guide', numPages: 4, createdAt: new Date() }];
  const documents = [{ id: 'd', title: 'Guide', sessions: 40, completionRate: 60, leads: 0, hasLeadGate: false }];

  it('never reports the last page as a drop-off: nobody has a next page to go to', () => {
    const pages = [1, 2, 3, 4].map(page => ({ documentId: 'd', page, readers: 40 - (page - 1) * 3 }));
    expect(buildInsights({ documents, pages, docs, days: 30, startMs: 0 })).toEqual([]);
  });

  it('reports the real drop between two pages', () => {
    const pages = [
      { documentId: 'd', page: 1, readers: 40 },
      { documentId: 'd', page: 2, readers: 36 },
      { documentId: 'd', page: 3, readers: 12 },
      { documentId: 'd', page: 4, readers: 10 }
    ];
    const [insight] = buildInsights({ documents, pages, docs, days: 30, startMs: 0 });
    expect(insight.type).toBe('drop_off');
    expect(insight.message).toBe('67% of readers who reach page 2 of “Guide” don’t go on to page 3.');
  });
});
