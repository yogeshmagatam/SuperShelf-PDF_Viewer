import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { apiKeyRequests as t } from '../db/schema.js';

const HOUR = 3_600_000;
const iso = ms => new Date(ms).toISOString();

/** Statuses that mean "this client was refused": bad credentials or a missing permission. */
const DENIED = sql`(401, 403)`;

export async function record({ keyId, orgId, method, path, status, ip, userAgent }) {
  await db.insert(t).values({ keyId, orgId, method, path, status, ip: ip || '', userAgent: userAgent || '' });
}

/**
 * What each key did over the last 30 days: request counts, refusals and how many distinct sources
 * (IP address plus user agent) used it. Returns Map(keyId -> stats).
 */
export async function usageByKey(orgId, now = Date.now()) {
  const since30 = iso(now - 30 * 24 * HOUR);
  const since24 = iso(now - 24 * HOUR);
  const where = and(eq(t.orgId, orgId), gte(t.at, sql`${since30}::timestamptz`));

  const rows = await db
    .select({
      keyId: t.keyId,
      requests24h: sql`count(*) filter (where ${t.at} >= ${since24}::timestamptz)`.mapWith(Number),
      requests30d: sql`count(*)`.mapWith(Number),
      denied30d: sql`count(*) filter (where ${t.status} in ${DENIED})`.mapWith(Number),
      sources30d: sql`count(distinct (${t.ip} || '|' || ${t.userAgent}))`.mapWith(Number),
      lastAt: sql`max(${t.at})`.mapWith(v => (v ? new Date(v) : null))
    })
    .from(t)
    .where(where)
    .groupBy(t.keyId);

  const latest = await db
    .selectDistinctOn([t.keyId], { keyId: t.keyId, ip: t.ip, userAgent: t.userAgent })
    .from(t)
    .where(where)
    .orderBy(t.keyId, desc(t.at));
  const latestByKey = new Map(latest.map(r => [r.keyId, r]));

  return new Map(
    rows.map(r => [
      r.keyId,
      { ...r, lastIp: latestByKey.get(r.keyId)?.ip || '', lastUserAgent: latestByKey.get(r.keyId)?.userAgent || '' }
    ])
  );
}

/** Distinct sources that used one key in the last 30 days, most recent first. */
export async function sourcesForKey(orgId, keyId, now = Date.now()) {
  return db
    .select({
      ip: t.ip,
      userAgent: t.userAgent,
      firstSeen: sql`min(${t.at})`.mapWith(v => new Date(v)),
      lastSeen: sql`max(${t.at})`.mapWith(v => new Date(v)),
      requests: sql`count(*)`.mapWith(Number),
      denied: sql`count(*) filter (where ${t.status} in ${DENIED})`.mapWith(Number)
    })
    .from(t)
    .where(and(eq(t.orgId, orgId), eq(t.keyId, keyId), gte(t.at, sql`${iso(now - 30 * 24 * HOUR)}::timestamptz`)))
    .groupBy(t.ip, t.userAgent)
    .orderBy(desc(sql`max(${t.at})`))
    .limit(50);
}

export async function recentRequests(orgId, keyId, limit = 50) {
  return db
    .select({ at: t.at, method: t.method, path: t.path, status: t.status, ip: t.ip, userAgent: t.userAgent })
    .from(t)
    .where(and(eq(t.orgId, orgId), eq(t.keyId, keyId)))
    .orderBy(desc(t.id))
    .limit(Math.min(Math.max(Number(limit) || 50, 1), 200));
}
