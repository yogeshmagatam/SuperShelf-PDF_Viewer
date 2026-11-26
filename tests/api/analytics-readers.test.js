import { describe, it, expect } from 'vitest';
import { eq } from '../../server/node_modules/drizzle-orm/index.js';
import { call } from '../helpers/http.js';

// Set before the app (and its frozen config) loads.
process.env.SELF_SIGNUP_ENABLED = 'true';
process.env.LEGAL_COMPANY_NAME = '';
process.env.GEO_HEADERS = 'vercel';

const { default: app } = await import('../../server/index.js');
const { db } = await import('../../server/db/client.js');
const { analyticsEvents, viewerPresence } = await import('../../server/db/schema.js');
const { createDocument } = await import('../../server/repos/documents.js');
const { insertEvents, purgePresence } = await import('../../server/repos/analytics.js');
const { LIVE_WINDOW_MS } = await import('../../server/services/analyticsOverview.js');
const { locate } = await import('../../server/services/geo.js');

const DAY = 86_400_000;
let counter = 0;

async function newOrg() {
  const n = ++counter;
  const res = await call(app, 'POST', '/api/v1/auth/signup', {
    body: {
      name: 'Owner',
      email: `readers${n}@overview.test`,
      password: 'a-very-long-password',
      organizationName: `Readers Org ${n}`,
      acceptTerms: true
    }
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const org = {
    cookie: res.headers['set-cookie'][0].split(';')[0],
    orgId: res.body.user.orgId,
    doc: `doc_readers_${n}`
  };
  await createDocument({ id: org.doc, orgId: org.orgId, title: `Doc ${n}`, storageKey: 'r.pdf', numPages: 3 });
  return org;
}

const HYDERABAD = { 'x-vercel-ip-country': 'IN', 'x-vercel-ip-city': 'Hyderabad' };
const SAO_PAULO = { 'x-vercel-ip-country': 'BR', 'x-vercel-ip-city': 'S%C3%A3o%20Paulo' };

const send = (events, { headers = {}, timeZone } = {}) =>
  call(app, 'POST', '/api/v1/analytics/event', { body: { events, ...(timeZone ? { timeZone } : {}) }, headers });
const get = async (org, path) => (await call(app, 'GET', `/api/v1/analytics/${path}`, { cookie: org.cookie })).body;
const start = (org, sessionId, device = 'Desktop') => ({
  documentId: org.doc,
  sessionId,
  type: 'session_start',
  device
});
const read = (org, sessionId, page, duration) => ({
  documentId: org.doc,
  sessionId,
  type: 'page_view',
  page,
  duration
});

describe('where a reader is', () => {
  const req = headers => ({ headers });

  it('reads the configured edge and decodes city names the way that edge encodes them', () => {
    expect(locate(req(SAO_PAULO), null, 'vercel')).toEqual({ country: 'BR', city: 'São Paulo' });
    const raw = Buffer.from('São Paulo', 'utf8').toString('latin1'); // how Node presents raw UTF-8 headers
    expect(locate(req({ 'cf-ipcountry': 'BR', 'cf-ipcity': raw }), null, 'cloudflare')).toEqual({
      country: 'BR',
      city: 'São Paulo'
    });
    expect(locate(req({ ...HYDERABAD, 'x-vercel-ip-city': '100%' }), null, 'vercel').city).toBe('100%');
  });

  it('ignores the headers of an edge that is not the configured one', () => {
    expect(locate(req(HYDERABAD), null, 'none')).toEqual({ country: null, city: null });
    expect(locate(req({ 'cf-ipcountry': 'US' }), null, 'vercel')).toEqual({ country: null, city: null });
  });

  it('falls back to the country of the browser’s time zone, under its old or new name', () => {
    for (const zone of ['Asia/Kolkata', 'Asia/Calcutta'])
      expect(locate(req({}), zone, 'none')).toEqual({ country: 'IN', city: null });
    expect(locate(req({}), 'Europe/London', 'none').country).toBe('GB');
    expect(locate(req({}), 'America/New_York', 'none').country).toBe('US');
    expect(locate(req({}), 'Europe/Kyiv', 'none').country).toBe('UA');
    expect(locate(req({ 'x-vercel-ip-country': 'XX' }), 'Asia/Tokyo', 'vercel').country).toBe('JP');
  });

  it('treats unusable values as unknown', () => {
    for (const zone of ['UTC', 'Mars/Olympus', '', null])
      expect(locate(req({}), zone, 'none').country, zone).toBeNull();
    for (const code of ['T1', 'XX', 'INDIA', '<b>'])
      expect(locate(req({ 'x-vercel-ip-country': code }), null, 'vercel').country, code).toBeNull();
    expect(locate(req({ ...HYDERABAD, 'x-vercel-ip-city': 'x'.repeat(200) }), null, 'vercel').city).toBeNull();
  });
});

describe('places in the overview', () => {
  it('counts each session once, where it started, and adds up to the total', async () => {
    const org = await newOrg();
    await send([start(org, 'a'), read(org, 'a', 1, 60)], { headers: HYDERABAD });
    await send([read(org, 'a', 2, 30)], { headers: SAO_PAULO }); // the same reader, now elsewhere
    await send([start(org, 'b'), read(org, 'b', 1, 10)], { headers: HYDERABAD });
    await send([start(org, 'c')], { headers: SAO_PAULO });
    await send([start(org, 'd')], { timeZone: 'Asia/Kolkata' }); // country only
    await send([start(org, 'e')]); // nothing known

    const { overview } = await get(org, 'overview?days=7');
    expect(overview.places).toEqual({
      countries: [
        { country: 'IN', sessions: 3 },
        { country: 'BR', sessions: 1 }
      ],
      cities: [
        { country: 'IN', city: 'Hyderabad', sessions: 2 },
        { country: 'BR', city: 'São Paulo', sessions: 1 }
      ],
      unknownCountry: 1,
      unknownCity: 2
    });
    const placed = overview.places.countries.reduce((n, c) => n + c.sessions, 0);
    expect(placed + overview.places.unknownCountry).toBe(overview.totals.sessions);
    expect(overview.totals).toMatchObject({ sessions: 5, totalSeconds: 100, avgSeconds: 20 });
  });

  it('stores the place but never the reader’s IP address', async () => {
    const org = await newOrg();
    await send([start(org, 'ip')], { headers: { ...HYDERABAD, 'x-forwarded-for': '203.0.113.77' } });
    const rows = await db.select().from(analyticsEvents).where(eq(analyticsEvents.orgId, org.orgId));
    const live = await db.select().from(viewerPresence).where(eq(viewerPresence.orgId, org.orgId));
    expect(rows[0]).toMatchObject({ country: 'IN', city: 'Hyderabad' });
    expect(JSON.stringify([rows, live])).not.toContain('203.0.113');
  });
});

describe('sessions list', () => {
  it('describes each reading session', async () => {
    const org = await newOrg();
    await send([start(org, 's1', 'Mobile'), read(org, 's1', 1, 40), read(org, 's1', 3, 20), read(org, 's1', 1, 5)], {
      headers: HYDERABAD
    });
    const { sessions, nextCursor } = await get(org, 'sessions?days=7');
    expect(nextCursor).toBeNull();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      sessionId: 's1',
      documentId: org.doc,
      title: expect.stringMatching(/^Doc /),
      numPages: 3,
      seconds: 65,
      pagesRead: 2,
      completed: true,
      device: 'Mobile',
      country: 'IN',
      city: 'Hyderabad'
    });
    expect(Number.isNaN(Date.parse(sessions[0].startedAt))).toBe(false);
  });

  it('pages through every session exactly once, newest first, even when they share a timestamp', async () => {
    const org = await newOrg();
    const at = Date.now() - 2 * 3_600_000;
    await insertEvents(
      Array.from({ length: 60 }, (_, i) => ({
        orgId: org.orgId,
        documentId: org.doc,
        sessionId: `p${i}`,
        type: 'session_start',
        createdAt: new Date(at + Math.floor(i / 20) * 1000).toISOString()
      }))
    );
    const seen = [];
    let cursor = null;
    let pages = 0;
    do {
      const body = await get(org, `sessions?days=7${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...body.sessions);
      cursor = body.nextCursor;
      pages++;
      if (pages === 1) await send([start(org, 'arrived-meanwhile')]); // must not shift later pages
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(new Set(seen.map(s => s.sessionId)).size).toBe(60);
    expect(seen).toHaveLength(60);
    const times = seen.map(s => Date.parse(s.startedAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it('filters by period and document, rejects bad input, and keeps organizations apart', async () => {
    const mine = await newOrg();
    const other = await newOrg();
    await insertEvents([
      {
        orgId: mine.orgId,
        documentId: mine.doc,
        sessionId: 'old',
        type: 'session_start',
        createdAt: new Date(Date.now() - 20 * DAY).toISOString()
      }
    ]);
    await send([start(mine, 'new')]);
    expect((await get(mine, 'sessions?days=7')).sessions.map(s => s.sessionId)).toEqual(['new']);
    expect((await get(mine, 'sessions?days=30')).sessions).toHaveLength(2);
    expect((await get(mine, `sessions?documentId=${mine.doc}`)).sessions).toHaveLength(2);
    expect((await get(mine, `sessions?documentId=${other.doc}`)).sessions).toEqual([]);
    expect((await get(other, `sessions?documentId=${mine.doc}`)).sessions).toEqual([]);

    for (const bad of ['days=8', 'cursor=abc', 'cursor=1_2;drop']) {
      const res = await call(app, 'GET', `/api/v1/analytics/sessions?${bad}`, { cookie: mine.cookie });
      expect(res.status, bad).toBe(400);
    }
    expect((await call(app, 'GET', '/api/v1/analytics/sessions')).status).toBe(401);
  });
});

describe('live visitors', () => {
  const presence = (org, sessionId) =>
    db
      .select()
      .from(viewerPresence)
      .where(eq(viewerPresence.orgId, org.orgId))
      .then(rows => rows.find(r => r.sessionId === sessionId));

  it('shows a reader from opening to closing, with the page they are on', async () => {
    const org = await newOrg();
    await send([start(org, 'v1', 'Mobile')], { headers: HYDERABAD });
    await send([{ documentId: org.doc, sessionId: 'v1', type: 'heartbeat', page: 2 }]); // no place: keeps the known one
    let { visitors } = await get(org, 'live');
    expect(visitors).toHaveLength(1);
    expect(visitors[0]).toMatchObject({
      sessionId: 'v1',
      documentId: org.doc,
      page: 2,
      numPages: 3,
      device: 'Mobile',
      country: 'IN',
      city: 'Hyderabad'
    });
    expect(visitors[0].readingSeconds).toBeGreaterThanOrEqual(0);

    await send([{ documentId: org.doc, sessionId: 'v1', type: 'session_end' }]);
    ({ visitors } = await get(org, 'live'));
    expect(visitors).toEqual([]);
  });

  it('does not record heartbeats as reading events', async () => {
    const org = await newOrg();
    const res = await send([
      start(org, 'h'),
      { documentId: org.doc, sessionId: 'h', type: 'heartbeat', page: 1 },
      { documentId: org.doc, sessionId: 'h', type: 'heartbeat', page: 1 }
    ]);
    expect(res.body.accepted).toBe(3);
    const rows = await db.select().from(analyticsEvents).where(eq(analyticsEvents.orgId, org.orgId));
    expect(rows.map(r => r.type)).toEqual(['session_start']);
  });

  it('drops a reader who stopped sending heartbeats, and purges the row later', async () => {
    const org = await newOrg();
    await send([start(org, 'gone')]);
    await db
      .update(viewerPresence)
      .set({ lastSeenAt: new Date(Date.now() - LIVE_WINDOW_MS - 5000) })
      .where(eq(viewerPresence.sessionId, 'gone'));
    expect((await get(org, 'live')).visitors).toEqual([]);
    await purgePresence(new Date(Date.now() - LIVE_WINDOW_MS));
    expect(await presence(org, 'gone')).toBeUndefined();
  });

  it('ends a visit that opened and closed in the same batch', async () => {
    const org = await newOrg();
    await send([start(org, 'quick'), { documentId: org.doc, sessionId: 'quick', type: 'session_end' }]);
    expect((await get(org, 'live')).visitors).toEqual([]);
  });

  it('is private to the organization and to administrators', async () => {
    const mine = await newOrg();
    const other = await newOrg();
    await send([start(mine, 'secret')]);
    expect((await get(other, 'live')).visitors).toEqual([]);
    expect((await call(app, 'GET', '/api/v1/analytics/live')).status).toBe(401);
  });
});
