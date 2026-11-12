import { and, count, countDistinct, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { analyticsEvents, documents, leads } from '../db/schema.js';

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

/** Per-document engagement metrics, computed in SQL. Pages with no data report zeros. */
export async function documentMetrics(doc) {
  const docFilter = eq(analyticsEvents.documentId, doc.id);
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
    conversionRate: doc.viewCount > 0 ? ((leadCount / doc.viewCount) * 100).toFixed(1) + '%' : '0.0%',
    totalReaders,
    pageDurations: pages.map(p => {
      const r = byPage.get(p);
      return {
        page: `Page ${p}`,
        pageNumber: p,
        avgSeconds: r && r.views ? Math.round(r.totalDuration / r.views) : 0,
        views: r ? r.views : 0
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
