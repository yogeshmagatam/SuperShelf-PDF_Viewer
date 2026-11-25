import { and, count, countDistinct, desc, eq, gte, lt, or, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { analyticsEvents, documents, leads, viewerPresence } from '../db/schema.js';

/** Bulk insert; events must already be validated and carry orgId. */
export async function insertEvents(events) {
  if (!events.length) return 0;
  await db.insert(analyticsEvents).values(
    events.map(e => ({
      ...e,
      ...(e.createdAt ? { createdAt: new Date(e.createdAt) } : {})
    }))
  );
  return events.length;
}

export async function orgSummary(orgId) {
  const [docAgg] = await db
    .select({
      totalDocuments: count(),
      totalViews: sql`coalesce(sum(${documents.viewCount}), 0)`.mapWith(Number)
    })
    .from(documents)
    .where(eq(documents.orgId, orgId));

  const [leadAgg] = await db.select({ totalLeads: count() }).from(leads).where(eq(leads.orgId, orgId));

  const [evtAgg] = await db
    .select({
      uniqueSessions: countDistinct(analyticsEvents.sessionId),
      totalSeconds: sql`coalesce(sum(${analyticsEvents.duration}), 0)`.mapWith(Number)
    })
    .from(analyticsEvents)
    .where(eq(analyticsEvents.orgId, orgId));

  const totalViews = docAgg.totalViews;
  const totalLeads = leadAgg.totalLeads;
  return {
    totalDocuments: docAgg.totalDocuments,
    totalViews,
    uniqueSessions: evtAgg.uniqueSessions,
    totalLeads,
    totalReadTimeMinutes: Math.round(evtAgg.totalSeconds / 60),
    conversionRate: totalViews > 0 ? ((totalLeads / totalViews) * 100).toFixed(1) + '%' : '0.0%'
  };
}

function deviceBucket(device) {
  const d = String(device || '');
  if (d.includes('Mobile')) return 'Mobile';
  if (d.includes('Tablet')) return 'Tablet';
  return 'Desktop';
}

/**
 * Per-document engagement metrics, computed in SQL. Pages with no data report zeros.
 * Pass `since` (a Date) to look at one period instead of all time.
 */
export async function documentMetrics(doc, { since = null } = {}) {
  const docFilter = since
    ? and(eq(analyticsEvents.documentId, doc.id), gte(analyticsEvents.createdAt, since))
    : eq(analyticsEvents.documentId, doc.id);
  const pageViews = and(docFilter, eq(analyticsEvents.type, 'page_view'));

  const perPage = await db
    .select({
      page: analyticsEvents.page,
      views: count(),
      totalDuration: sql`coalesce(sum(${analyticsEvents.duration}), 0)`.mapWith(Number),
      readers: countDistinct(analyticsEvents.sessionId)
    })
    .from(analyticsEvents)
    .where(pageViews)
    .groupBy(analyticsEvents.page);

  const [{ readers: totalReaders }] = await db
    .select({ readers: countDistinct(analyticsEvents.sessionId) })
    .from(analyticsEvents)
    .where(pageViews);

  const searches = await db
    .select({ query: analyticsEvents.query, count: count() })
    .from(analyticsEvents)
    .where(and(docFilter, eq(analyticsEvents.type, 'search')))
    .groupBy(analyticsEvents.query)
    .orderBy(desc(count()))
    .limit(10);

  const deviceRows = await db
    .select({ device: analyticsEvents.device, n: count() })
    .from(analyticsEvents)
    .where(docFilter)
    .groupBy(analyticsEvents.device);

  const recentEvents = await db
    .select()
    .from(analyticsEvents)
    .where(docFilter)
    .orderBy(desc(analyticsEvents.createdAt), desc(analyticsEvents.id))
    .limit(30);

  const [{ leadCount }] = await db.select({ leadCount: count() }).from(leads).where(eq(leads.documentId, doc.id));
  const [{ leadsInPeriod }] = await db
    .select({ leadsInPeriod: count() })
    .from(leads)
    .where(since ? and(eq(leads.documentId, doc.id), gte(leads.createdAt, since)) : eq(leads.documentId, doc.id));

  // Sessions (one per viewer load), their reading time and how many reached the last page.
  const sinceSql = since ? sql`AND created_at >= ${since.toISOString()}::timestamptz` : sql``;
  const lastPage = doc.numPages || 1;
  const sessionResult = await db.execute(sql`
    WITH s AS (
      SELECT session_id,
             coalesce(sum(duration) FILTER (WHERE type = 'page_view'), 0) AS seconds,
             coalesce(max(page) FILTER (WHERE type = 'page_view'), 0) AS max_page
      FROM analytics_events
      WHERE document_id = ${doc.id} ${sinceSql}
      GROUP BY session_id)
    SELECT count(*)::int AS sessions,
           coalesce(sum(seconds), 0)::int AS seconds,
           (count(*) FILTER (WHERE max_page >= ${lastPage}))::int AS completed
    FROM s`);
  const sess = sessionResult.rows[0];

  const byPage = new Map(perPage.filter(r => r.page).map(r => [r.page, r]));
  const pages = Array.from({ length: Math.max(doc.numPages || 1, ...byPage.keys()) }, (_, i) => i + 1);

  const devices = { Desktop: 0, Mobile: 0, Tablet: 0 };
  for (const r of deviceRows) devices[deviceBucket(r.device)] += r.n;

  return {
    documentId: doc.id,
    title: doc.title,
    numPages: doc.numPages,
    viewCount: doc.viewCount || 0,
    leadCount,
    leadsInPeriod,
    sessions: sess?.sessions || 0,
    avgSecondsPerSession: sess?.sessions ? Math.round(sess.seconds / sess.sessions) : 0,
    completionRate: sess?.sessions ? Math.round((sess.completed / sess.sessions) * 1000) / 10 : null,
    conversionRate: doc.viewCount > 0 ? ((leadCount / doc.viewCount) * 100).toFixed(1) + '%' : '0.0%',
    totalReaders,
    pageDurations: pages.map(p => {
      const r = byPage.get(p);
      return {
        page: `Page ${p}`,
        pageNumber: p,
        avgSeconds: r && r.readers ? Math.round(r.totalDuration / r.readers) : 0,
        views: r ? r.readers : 0
      };
    }),
    dropOffFunnel: pages.map(p => {
      const readers = byPage.get(p)?.readers || 0;
      return {
        page: `Page ${p}`,
        readers,
        retentionPct: totalReaders > 0 ? Math.round((readers / totalReaders) * 100) : 0
      };
    }),
    topSearches: searches.filter(s => s.query).map(s => ({ query: s.query, count: s.count })),
    devices,
    recentEvents: recentEvents.map(e => ({ ...e, timestamp: e.createdAt }))
  };
}

const iso = ms => new Date(ms).toISOString();

/**
 * One row per (document, period, day) with the reading sessions that started that day: how many, their
 * total reading seconds, how many reached the last page, and how many were shown the lead form.
 * "current" is true for the requested period and false for the period just before it.
 * A session is one viewer load: its events share a session id.
 */
export async function sessionAggregates(orgId, { prevStart, start, end }) {
  const { rows } = await db.execute(sql`
    WITH s AS (
      SELECT e.document_id, e.session_id,
             min(e.created_at) AS first_at,
             coalesce(sum(e.duration) FILTER (WHERE e.type = 'page_view'), 0) AS seconds,
             coalesce(max(e.page) FILTER (WHERE e.type = 'page_view'), 0) AS max_page,
             bool_or(e.type = 'lead_gate_shown') AS gate_shown
      FROM analytics_events e
      WHERE e.org_id = ${orgId}
        AND e.created_at >= ${iso(prevStart)}::timestamptz AND e.created_at < ${iso(end)}::timestamptz
      GROUP BY e.document_id, e.session_id)
    SELECT s.document_id AS "documentId",
           (s.first_at >= ${iso(start)}::timestamptz) AS "current",
           to_char(s.first_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
           count(*)::int AS sessions,
           coalesce(sum(s.seconds), 0)::int AS seconds,
           (count(*) FILTER (WHERE d.num_pages > 0 AND s.max_page >= d.num_pages))::int AS completed,
           (count(*) FILTER (WHERE s.gate_shown))::int AS "gateShown"
    FROM s JOIN documents d ON d.id = s.document_id
    GROUP BY 1, 2, 3`);
  return rows;
}

/** Leads per (document, period, day). Leads whose document was deleted have a null documentId. */
export async function leadAggregates(orgId, { prevStart, start, end }) {
  const { rows } = await db.execute(sql`
    SELECT document_id AS "documentId",
           (created_at >= ${iso(start)}::timestamptz) AS "current",
           to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
           count(*)::int AS leads
    FROM leads
    WHERE org_id = ${orgId}
      AND created_at >= ${iso(prevStart)}::timestamptz AND created_at < ${iso(end)}::timestamptz
    GROUP BY 1, 2, 3`);
  return rows;
}

/** Reading sessions by device, for the period. */
export async function deviceCounts(orgId, { start, end }) {
  const { rows } = await db.execute(sql`
    SELECT CASE WHEN device ILIKE '%mobile%' THEN 'Mobile' WHEN device ILIKE '%tablet%' THEN 'Tablet' ELSE 'Desktop' END AS device,
           count(DISTINCT session_id)::int AS sessions
    FROM analytics_events
    WHERE org_id = ${orgId} AND type = 'session_start'
      AND created_at >= ${iso(start)}::timestamptz AND created_at < ${iso(end)}::timestamptz
    GROUP BY 1`);
  return rows;
}

/** The most searched terms across all documents, for the period. */
export async function searchTerms(orgId, { start, end }, limit = 8) {
  const { rows } = await db.execute(sql`
    SELECT lower(trim(query)) AS query, count(*)::int AS searches, count(DISTINCT document_id)::int AS documents
    FROM analytics_events
    WHERE org_id = ${orgId} AND type = 'search' AND coalesce(trim(query), '') <> ''
      AND created_at >= ${iso(start)}::timestamptz AND created_at < ${iso(end)}::timestamptz
    GROUP BY 1 ORDER BY searches DESC, query LIMIT ${limit}`);
  return rows;
}

/** For each document and page, how many different sessions viewed it in the period. */
export async function pageReaders(orgId, { start, end }) {
  const { rows } = await db.execute(sql`
    SELECT document_id AS "documentId", page, count(DISTINCT session_id)::int AS readers
    FROM analytics_events
    WHERE org_id = ${orgId} AND type = 'page_view' AND page IS NOT NULL
      AND created_at >= ${iso(start)}::timestamptz AND created_at < ${iso(end)}::timestamptz
    GROUP BY 1, 2`);
  return rows;
}

/** A session's place is the first one seen, so a session that roams is still counted in one place. */
const firstSeen = column => sql`(array_agg(${sql.raw(column)} ORDER BY id) FILTER (WHERE country IS NOT NULL))[1]`;

/**
 * Reading sessions per (country, city) for the period. Sessions are picked exactly as in
 * sessionAggregates, so the places add up to the period's total.
 */
export async function sessionsByPlace(orgId, { prevStart, start, end }) {
  const { rows } = await db.execute(sql`
    WITH s AS (
      SELECT document_id, session_id, min(created_at) AS first_at,
             ${firstSeen('country')} AS country, ${firstSeen('city')} AS city
      FROM analytics_events
      WHERE org_id = ${orgId}
        AND created_at >= ${iso(prevStart)}::timestamptz AND created_at < ${iso(end)}::timestamptz
      GROUP BY document_id, session_id)
    SELECT country, city, count(*)::int AS sessions
    FROM s
    WHERE first_at >= ${iso(start)}::timestamptz
    GROUP BY 1, 2`);
  return rows;
}

/**
 * One page of the period's reading sessions, newest first. `cursor` is the { us, id } of the last row of
 * the page before (start time in microseconds, then first event id), so sessions arriving meanwhile
 * cannot make a row repeat or go missing.
 */
export async function listSessions(orgId, { prevStart, start, end }, { documentId = null, cursor = null, limit }) {
  const { rows } = await db.execute(sql`
    WITH s AS (
      SELECT document_id, session_id,
             (extract(epoch FROM min(created_at)) * 1000000)::bigint AS us,
             min(id) AS first_id,
             min(created_at) AS started_at,
             coalesce(sum(duration) FILTER (WHERE type = 'page_view'), 0)::int AS seconds,
             (count(DISTINCT page) FILTER (WHERE type = 'page_view'))::int AS pages_read,
             coalesce(max(page) FILTER (WHERE type = 'page_view'), 0) AS max_page,
             max(device) FILTER (WHERE type = 'session_start') AS device,
             ${firstSeen('country')} AS country, ${firstSeen('city')} AS city
      FROM analytics_events
      WHERE org_id = ${orgId} ${documentId ? sql`AND document_id = ${documentId}` : sql``}
        AND created_at >= ${iso(prevStart)}::timestamptz AND created_at < ${iso(end)}::timestamptz
      GROUP BY document_id, session_id)
    SELECT s.session_id AS "sessionId", s.document_id AS "documentId", d.title, d.num_pages AS "numPages",
           s.started_at AS "startedAt", s.seconds, s.pages_read AS "pagesRead",
           (d.num_pages > 0 AND s.max_page >= d.num_pages) AS completed,
           s.device, s.country, s.city, s.us::text AS us, s.first_id::text AS "firstId"
    FROM s JOIN documents d ON d.id = s.document_id
    WHERE s.started_at >= ${iso(start)}::timestamptz
      ${cursor ? sql`AND (s.us, s.first_id) < (${cursor.us}::bigint, ${cursor.id}::bigint)` : sql``}
    ORDER BY s.us DESC, s.first_id DESC
    LIMIT ${limit}`);
  return rows;
}

/** Records that these viewers are open right now. Fields that are not known keep their last value. */
export async function touchPresence(viewers) {
  if (!viewers.length) return;
  const keep = column => sql.raw(`coalesce(excluded.${column}, viewer_presence.${column})`);
  await db
    .insert(viewerPresence)
    .values(viewers)
    .onConflictDoUpdate({
      target: [viewerPresence.documentId, viewerPresence.sessionId],
      set: {
        page: keep('page'),
        device: keep('device'),
        country: keep('country'),
        city: keep('city'),
        lastSeenAt: sql`now()`
      }
    });
}

export async function removePresence(viewers) {
  if (!viewers.length) return;
  await db
    .delete(viewerPresence)
    .where(
      or(
        ...viewers.map(v => and(eq(viewerPresence.documentId, v.documentId), eq(viewerPresence.sessionId, v.sessionId)))
      )
    );
}

/** Viewers heard from since `since`, the one reading longest first. */
export async function livePresence(orgId, since, limit = 100) {
  return db
    .select({
      sessionId: viewerPresence.sessionId,
      documentId: viewerPresence.documentId,
      title: documents.title,
      numPages: documents.numPages,
      page: viewerPresence.page,
      device: viewerPresence.device,
      country: viewerPresence.country,
      city: viewerPresence.city,
      startedAt: viewerPresence.startedAt,
      lastSeenAt: viewerPresence.lastSeenAt
    })
    .from(viewerPresence)
    .innerJoin(documents, eq(documents.id, viewerPresence.documentId))
    .where(and(eq(viewerPresence.orgId, orgId), gte(viewerPresence.lastSeenAt, since)))
    .orderBy(viewerPresence.startedAt)
    .limit(limit);
}

export async function purgePresence(before) {
  const rows = await db
    .delete(viewerPresence)
    .where(lt(viewerPresence.lastSeenAt, before))
    .returning({ id: viewerPresence.sessionId });
  return rows.length;
}

export async function orgDocuments(orgId) {
  return db
    .select({
      id: documents.id,
      title: documents.title,
      isPublic: documents.isPublic,
      numPages: documents.numPages,
      settings: documents.settings,
      createdAt: documents.createdAt
    })
    .from(documents)
    .where(eq(documents.orgId, orgId));
}
