import * as repo from '../repos/analytics.js';

const DAY = 86_400_000;

/** The periods the dashboard offers. */
export const PERIODS = Object.freeze([7, 30, 90]);

/** Don't call something a pattern from a handful of readers. */
const MIN_SESSIONS_FOR_INSIGHT = 10;
const MIN_SESSIONS_FOR_GATE_INSIGHT = 20;

/**
 * The last `days` UTC days including today, and the equally long period before it, so the two can be
 * compared. Boundaries are whole UTC days, so the daily chart and the totals always agree.
 */
export function periodFor(days, now = Date.now()) {
  const startOfToday = now - (now % DAY);
  const start = startOfToday - (days - 1) * DAY;
  return { days, start, end: startOfToday + DAY, prevStart: start - days * DAY };
}

const round1 = n => Math.round(n * 10) / 10;
/** A percentage with one decimal, or null when there is nothing to divide by. */
const rate = (part, whole) => (whole > 0 ? round1((part / whole) * 100) : null);
/** Percentage change from `previous` to `current`, or null when there was nothing before to compare to. */
const change = (current, previous) => (previous > 0 ? round1(((current - previous) / previous) * 100) : null);
/** Difference of two percentages in percentage points, or null if either is unknown. */
const points = (current, previous) => (current == null || previous == null ? null : round1(current - previous));

const sum = (rows, key) => rows.reduce((n, r) => n + (r[key] || 0), 0);

/**
 * Everything the Analytics overview shows, for all of an organization's documents over one period.
 * Reader identity is never collected: a "session" is one load of the viewer.
 */
export async function orgOverview(orgId, days, now = Date.now()) {
  const p = periodFor(days, now);
  const [docs, sessionRows, leadRows, devices, searches, pages] = await Promise.all([
    repo.orgDocuments(orgId),
    repo.sessionAggregates(orgId, p),
    repo.leadAggregates(orgId, p),
    repo.deviceCounts(orgId, p),
    repo.searchTerms(orgId, p),
    repo.pageReaders(orgId, p)
  ]);

  const cur = sessionRows.filter(r => r.current);
  const prev = sessionRows.filter(r => !r.current);
  const curLeads = leadRows.filter(r => r.current);
  const prevLeads = leadRows.filter(r => !r.current);

  const totalsOf = (sessionPart, leadPart) => {
    const sessions = sum(sessionPart, 'sessions');
    const leads = sum(leadPart, 'leads');
    return {
      sessions,
      leads,
      avgSeconds: sessions > 0 ? Math.round(sum(sessionPart, 'seconds') / sessions) : null,
      completionRate: rate(sum(sessionPart, 'completed'), sessions),
      conversionRate: rate(leads, sessions)
    };
  };
  const totals = totalsOf(cur, curLeads);
  const previous = totalsOf(prev, prevLeads);

  // Daily trend with every day present, so quiet days show as zero rather than disappearing.
  const sessionsByDay = new Map();
  for (const r of cur) sessionsByDay.set(r.day, (sessionsByDay.get(r.day) || 0) + r.sessions);
  const leadsByDay = new Map();
  for (const r of curLeads) leadsByDay.set(r.day, (leadsByDay.get(r.day) || 0) + r.leads);
  const daily = Array.from({ length: days }, (_, i) => {
    const date = new Date(p.start + i * DAY).toISOString().slice(0, 10);
    return { date, sessions: sessionsByDay.get(date) || 0, leads: leadsByDay.get(date) || 0 };
  });

  // One row per document.
  const documents = docs
    .map(d => {
      const mine = cur.filter(r => r.documentId === d.id);
      const t = totalsOf(
        mine,
        curLeads.filter(r => r.documentId === d.id)
      );
      return {
        id: d.id,
        title: d.title,
        isPublic: d.isPublic,
        numPages: d.numPages,
        hasLeadGate: Boolean(d.settings?.leadGate?.enabled),
        ...t,
        previousSessions: sum(
          prev.filter(r => r.documentId === d.id),
          'sessions'
        ),
        gateShown: sum(mine, 'gateShown')
      };
    })
    .sort((a, b) => b.sessions - a.sessions || a.title.localeCompare(b.title));

  // Lead form funnel: readers shown the form, and leads captured on documents that have one.
  const gateShown = sum(cur, 'gateShown');
  const gateLeads = documents.filter(d => d.hasLeadGate).reduce((n, d) => n + d.leads, 0);
  // Leads can outnumber recorded form impressions (older readers were never counted as shown), so cap at 100%.
  const gateRate = gateShown > 0 ? Math.min(100, rate(gateLeads, gateShown)) : null;
  const leadGate = gateShown > 0 || gateLeads > 0 ? { shown: gateShown, captured: gateLeads, rate: gateRate } : null;

  return {
    range: {
      days,
      from: new Date(p.start).toISOString().slice(0, 10),
      to: new Date(p.end - DAY).toISOString().slice(0, 10)
    },
    totals,
    previous,
    changes: {
      sessions: change(totals.sessions, previous.sessions),
      leads: change(totals.leads, previous.leads),
      avgSeconds:
        totals.avgSeconds != null && previous.avgSeconds != null
          ? change(totals.avgSeconds, previous.avgSeconds)
          : null,
      completionPoints: points(totals.completionRate, previous.completionRate),
      conversionPoints: points(totals.conversionRate, previous.conversionRate)
    },
    daily,
    documents,
    devices: ['Desktop', 'Mobile', 'Tablet'].map(name => ({
      device: name,
      sessions: devices.find(r => r.device === name)?.sessions || 0
    })),
    topSearches: searches,
    leadGate,
    insights: buildInsights({ documents, pages, docs, days, startMs: p.start })
  };
}

/**
 * Plain, rule-based observations worth acting on. Each needs enough readers to mean something, so a
 * document with three sessions never produces a "pattern".
 */
export function buildInsights({ documents, pages, docs, days, startMs }) {
  const out = [];
  const titleOf = Object.fromEntries(docs.map(d => [d.id, d.title]));

  for (const d of documents) {
    if (d.sessions >= MIN_SESSIONS_FOR_INSIGHT && d.completionRate != null && d.completionRate < 25) {
      out.push({
        type: 'low_completion',
        severity: 'warn',
        documentId: d.id,
        weight: d.sessions,
        message: `Only ${d.completionRate}% of readers reach the last page of “${d.title}”.`
      });
    }
    if (d.hasLeadGate && d.sessions >= MIN_SESSIONS_FOR_GATE_INSIGHT && d.leads === 0) {
      out.push({
        type: 'gate_no_leads',
        severity: 'warn',
        documentId: d.id,
        weight: d.sessions,
        message: `“${d.title}” has a lead form and ${d.sessions} readers, but captured no leads.`
      });
    }
  }

  // The biggest page-to-page drop in each document that has enough readers.
  const byDoc = new Map();
  for (const r of pages) {
    if (!byDoc.has(r.documentId)) byDoc.set(r.documentId, new Map());
    byDoc.get(r.documentId).set(r.page, r.readers);
  }
  for (const [documentId, perPage] of byDoc) {
    let worst = null;
    const lastPage = docs.find(d => d.id === documentId)?.numPages || Infinity;
    for (const [page, readers] of perPage) {
      // The last page has no next page to drop off to, so everyone "leaves" it by definition.
      if (page >= lastPage) continue;
      const next = perPage.get(page + 1) || 0;
      if (readers < MIN_SESSIONS_FOR_INSIGHT) continue;
      const drop = Math.round(((readers - next) / readers) * 100);
      if (drop >= 50 && (!worst || drop > worst.drop)) worst = { page, drop, readers };
    }
    if (worst) {
      out.push({
        type: 'drop_off',
        severity: 'info',
        documentId,
        weight: worst.readers,
        message: `${worst.drop}% of readers who reach page ${worst.page} of “${titleOf[documentId]}” don’t go on to page ${worst.page + 1}.`
      });
    }
  }

  const unused = documents.filter(d => d.sessions === 0 && docs.find(x => x.id === d.id).createdAt.getTime() < startMs);
  if (unused.length > 0) {
    const names = unused
      .slice(0, 3)
      .map(d => `“${d.title}”`)
      .join(', ');
    out.push({
      type: 'unused',
      severity: 'info',
      documentId: unused.length === 1 ? unused[0].id : null,
      weight: 0,
      message:
        unused.length === 1
          ? `${names} had no readers in the last ${days} days.`
          : `${unused.length} documents had no readers in the last ${days} days, including ${names}.`
    });
  }

  const order = { warn: 0, info: 1 };
  return out
    .sort((a, b) => order[a.severity] - order[b.severity] || b.weight - a.weight)
    .slice(0, 6)
    .map(({ weight: _weight, ...rest }) => rest);
}
