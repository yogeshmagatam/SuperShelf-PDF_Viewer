import { Readable } from 'stream';
import { ZipArchive } from 'archiver';
import { and, asc, eq, gt } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  organizations,
  memberships,
  users,
  documents,
  leads,
  analyticsEvents,
  webhooks,
  apiKeys,
  auditLog
} from '../db/schema.js';
import { storage } from '../storage/index.js';
import { CsvSanitizer } from './csvSanitizer.js';
import { getPlan } from '../billing/plans.js';

const PAGE = 5000;

const json = value => JSON.stringify(value, null, 2);

/** Yields a CSV file page by page, so even millions of rows never sit in memory at once. */
async function* csvRows(headers, fetchPage) {
  yield headers.map(h => `"${h}"`).join(',') + '\n';
  let cursor = null;
  for (;;) {
    const rows = await fetchPage(cursor);
    if (!rows.length) return;
    for (const r of rows) yield CsvSanitizer.toCsvRow(r.values) + '\n';
    cursor = rows[rows.length - 1].cursor;
    if (rows.length < PAGE) return;
  }
}

const iso = d => (d ? new Date(d).toISOString() : '');

const README = (org, generatedAt) => `SuperShelf data export
======================

Organization : ${org.name} (${org.id})
Generated    : ${generatedAt}

This archive holds the data SuperShelf stores for your organization.

  organization.json      the organization and its plan
  members.json           people with access (no password hashes)
  documents.json         document records and their settings
  documents/             the PDF files you uploaded
  leads.csv, leads.json  contacts captured by lead gates
  analytics_events.csv   viewer events (page views, time on page, searches)
  webhooks.json          webhook endpoints (signing secrets are not exported)
  api_keys.json          API key names, prefixes and scopes (key values are never stored)
  audit_log.csv          who did what in the organization

CSV files are safe to open in a spreadsheet: values that could be read as
formulas are prefixed with an apostrophe.

Backups: copies of this data may remain in encrypted backups for up to 35
days after you delete it. See the Privacy Policy for details.
`;

/**
 * Streams a ZIP of everything stored for an organization into `res`.
 * Constant memory: tables are paged and PDFs are piped one at a time.
 *
 * @param {string} orgId
 * @param {import('http').ServerResponse} res
 * @param {{ log: import('pino').Logger }} ctx
 * @returns {Promise<{ documents: number, leads: number }>} counts, for the audit log
 */
export async function streamOrgExport(orgId, res, { log }) {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
  if (!org) throw Object.assign(new Error('Organization not found'), { status: 404 });

  const generatedAt = new Date().toISOString();
  const date = generatedAt.slice(0, 10);
  const slug =
    org.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'organization';
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="supershelf-export-${slug}-${date}.zip"`);
  res.setHeader('Cache-Control', 'no-store');

  const zip = new ZipArchive({ zlib: { level: 6 } });
  const done = new Promise((resolve, reject) => {
    zip.on('error', reject);
    zip.on('warning', err => log.warn({ err }, 'export warning'));
    res.on('close', () => (res.writableFinished ? resolve() : reject(new Error('Download was interrupted'))));
  });
  zip.pipe(res);

  const members = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: memberships.role,
      disabled: users.disabled,
      joinedAt: memberships.createdAt
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.orgId, orgId));
  const docs = await db.select().from(documents).where(eq(documents.orgId, orgId)).orderBy(asc(documents.createdAt));
  const hooks = await db.select().from(webhooks).where(eq(webhooks.orgId, orgId));
  const keys = await db.select().from(apiKeys).where(eq(apiKeys.orgId, orgId));
  const leadRows = await db.select().from(leads).where(eq(leads.orgId, orgId)).orderBy(asc(leads.createdAt));

  zip.append(README(org, generatedAt), { name: 'README.txt' });
  zip.append(
    json({
      id: org.id,
      name: org.name,
      createdAt: org.createdAt,
      plan: getPlan(org.plan).key,
      billingStatus: org.billingStatus,
      billingPeriodEnd: org.billingPeriodEnd,
      termsVersion: org.termsVersion,
      termsAcceptedAt: org.termsAcceptedAt
    }),
    { name: 'organization.json' }
  );
  zip.append(json(members), { name: 'members.json' });
  zip.append(json(docs), { name: 'documents.json' });
  zip.append(json(leadRows), { name: 'leads.json' });
  zip.append(json(hooks.map(({ secret: _secret, ...h }) => h)), { name: 'webhooks.json' });
  zip.append(json(keys.map(({ keyHash: _hash, ...k }) => k)), { name: 'api_keys.json' });

  zip.append(
    Readable.from(
      (async function* () {
        yield '"ID","Document ID","Document Title","Name","Email","Company","Role","Page","Consent At","Consent Version","Created At"\n';
        for (const l of leadRows) {
          yield CsvSanitizer.toCsvRow([
            l.id,
            l.documentId,
            l.documentTitle,
            l.name,
            l.email,
            l.company,
            l.role,
            l.capturedAtPage,
            iso(l.consentAt),
            l.consentVersion,
            iso(l.createdAt)
          ]) + '\n';
        }
      })()
    ),
    { name: 'leads.csv' }
  );

  zip.append(
    Readable.from(
      csvRows(
        [
          'ID',
          'Document ID',
          'Session',
          'Type',
          'Page',
          'Seconds',
          'Search',
          'Device',
          'Location',
          'Country',
          'City',
          'Created At'
        ],
        async cursor => {
          const rows = await db
            .select()
            .from(analyticsEvents)
            .where(and(eq(analyticsEvents.orgId, orgId), gt(analyticsEvents.id, cursor ?? 0)))
            .orderBy(asc(analyticsEvents.id))
            .limit(PAGE);
          return rows.map(e => ({
            cursor: e.id,
            values: [
              e.id,
              e.documentId,
              e.sessionId,
              e.type,
              e.page,
              e.duration,
              e.query,
              e.device,
              e.location,
              e.country,
              e.city,
              iso(e.createdAt)
            ]
          }));
        }
      )
    ),
    { name: 'analytics_events.csv' }
  );

  zip.append(
    Readable.from(
      csvRows(['ID', 'Time', 'Actor', 'Action', 'Target type', 'Target', 'IP'], async cursor => {
        const rows = await db
          .select()
          .from(auditLog)
          .where(and(eq(auditLog.orgId, orgId), gt(auditLog.id, cursor ?? 0)))
          .orderBy(asc(auditLog.id))
          .limit(PAGE);
        return rows.map(a => ({
          cursor: a.id,
          values: [a.id, iso(a.createdAt), a.actorLabel, a.action, a.targetType, a.targetId, a.ip]
        }));
      })
    ),
    { name: 'audit_log.csv' }
  );

  // PDFs last, each opened only when the archive reaches it (a generator starts on first read).
  for (const doc of docs) {
    zip.append(
      Readable.from(
        (async function* () {
          const file = await storage.stream(doc.storageKey);
          if (!file) {
            log.warn({ documentId: doc.id }, 'file missing from storage; skipped in export');
            return;
          }
          for await (const chunk of file.body) yield chunk;
        })()
      ),
      { name: `documents/${doc.storageKey}` }
    );
  }

  await zip.finalize();
  await done;
  return { documents: docs.length, leads: leadRows.length };
}
