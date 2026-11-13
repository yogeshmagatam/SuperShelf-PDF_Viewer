import fs from 'fs';
import path from 'path';
import { db } from '../db/client.js';
import { organizations, users, memberships, apiKeys, documents, leads, analyticsEvents } from '../db/schema.js';
import { newId, sha256 } from '../db/ids.js';
import { storage } from '../storage/index.js';
import { enqueue } from '../jobs/queue.js';
import { PasswordHasher } from './passwordHasher.js';
import { UPLOADS_DIR } from './paths.js';

// Credentials that were published in the repository and must never be imported.
const COMPROMISED_API_KEY_IDS = new Set(['key_live_default_demo_supershelf']);
const COMPROMISED_PASSWORDS = ['supershelf2026'];

const toDate = v => (v ? new Date(v) : new Date());

async function safePasswordHash(hash) {
  if (!hash || !hash.includes(':')) return null; // plaintext or missing
  for (const pw of COMPROMISED_PASSWORDS) {
    if (await PasswordHasher.verify(pw, hash)) return null;
  }
  return hash;
}

/**
 * Imports a Phase 1 JSON database (server/data/db.json) into Postgres, into one organization.
 * Safe to re-run: existing rows (same ids/emails) are left alone.
 * @returns {Promise<object>} counts of imported rows
 */
export async function importLegacyJson(
  jsonPath,
  { orgName = 'Default organization', orgId = null, log = console } = {}
) {
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
  const counts = { users: 0, apiKeys: 0, documents: 0, filesCopied: 0, leads: 0, events: 0, skippedCredentials: 0 };

  // Organization
  let targetOrg = orgId;
  if (!targetOrg) {
    const [existing] = await db.select().from(organizations).limit(1);
    targetOrg = existing?.id;
  }
  if (!targetOrg) {
    targetOrg = newId('org');
    await db.insert(organizations).values({ id: targetOrg, name: orgName });
  }

  // Users and memberships (role was stored per user in Phase 1)
  for (const u of data.users || []) {
    if (!u.email) continue;
    const email = String(u.email).trim().toLowerCase();
    const passwordHash = await safePasswordHash(u.passwordHash);
    if (u.passwordHash && !passwordHash) counts.skippedCredentials++;
    const id = u.id || newId('usr');
    const inserted = await db
      .insert(users)
      .values({
        id,
        email,
        name: u.name || '',
        avatar: u.avatar || null,
        passwordHash,
        provider: u.provider || (passwordHash ? 'password' : 'google'),
        createdAt: toDate(u.createdAt)
      })
      .onConflictDoNothing()
      .returning({ id: users.id });
    const [row] = inserted.length ? inserted : await db.select({ id: users.id }).from(users).where(eqEmail(email));
    if (inserted.length) counts.users++;
    await db
      .insert(memberships)
      .values({
        orgId: targetOrg,
        userId: row.id,
        role: u.role === 'admin' ? 'admin' : 'member'
      })
      .onConflictDoNothing();
  }

  // API keys: only a hash is stored, so existing integrations (e.g. the LMS) keep working.
  for (const k of data.apiKeys || []) {
    if (!k.key || COMPROMISED_API_KEY_IDS.has(k.id)) {
      counts.skippedCredentials++;
      continue;
    }
    const inserted = await db
      .insert(apiKeys)
      .values({
        id: k.id || newId('key'),
        orgId: targetOrg,
        name: k.name || 'Imported key',
        keyPrefix: k.key.slice(0, 16),
        keyHash: sha256(k.key),
        createdAt: toDate(k.createdAt)
      })
      .onConflictDoNothing()
      .returning({ id: apiKeys.id });
    counts.apiKeys += inserted.length;
  }

  // Documents and their files
  const docIds = new Set();
  for (const d of data.documents || []) {
    if (!d.id || !d.filename) continue;
    const inserted = await db
      .insert(documents)
      .values({
        id: d.id,
        orgId: targetOrg,
        title: d.title || 'Untitled document',
        storageKey: d.filename,
        fileSize: d.fileSize || 0,
        numPages: d.numPages || 1,
        isPublic: Boolean(d.isPublic),
        theme: d.theme || 'dark',
        accentColor: d.accentColor || '#01b3ef',
        settings: d.settings || {},
        status: 'processing',
        viewCount: d.viewCount || 0,
        leadCount: d.leadCount || 0,
        createdAt: toDate(d.createdAt),
        updatedAt: toDate(d.updatedAt || d.createdAt)
      })
      .onConflictDoNothing()
      .returning({ id: documents.id });
    docIds.add(d.id);
    if (!inserted.length) continue;
    counts.documents++;

    if (!(await storage.exists(d.filename))) {
      const legacyFile = path.join(UPLOADS_DIR, d.filename);
      if (fs.existsSync(legacyFile)) {
        await storage.put(d.filename, fs.readFileSync(legacyFile), 'application/pdf');
        counts.filesCopied++;
      } else {
        log.warn(`[import] File for document ${d.id} is missing: ${d.filename}`);
      }
    }
    await enqueue('document.process', { documentId: d.id });
  }

  // Leads
  for (const l of data.leads || []) {
    if (!l.email) continue;
    const inserted = await db
      .insert(leads)
      .values({
        id: l.id || newId('lead'),
        orgId: targetOrg,
        documentId: docIds.has(l.documentId) ? l.documentId : null,
        documentTitle: l.documentTitle || '',
        name: l.name || '',
        email: l.email,
        company: l.company || '',
        role: l.role || '',
        capturedAtPage: l.capturedAtPage || 1,
        createdAt: toDate(l.createdAt)
      })
      .onConflictDoNothing()
      .returning({ id: leads.id });
    counts.leads += inserted.length;
  }

  // Analytics events (in batches)
  const events = (data.analyticsEvents || [])
    .filter(e => docIds.has(e.documentId))
    .map(e => ({
      orgId: targetOrg,
      documentId: e.documentId,
      sessionId: e.sessionId || 'imported',
      type: e.type || 'page_view',
      page: Number.isInteger(e.page) ? e.page : null,
      duration: Number.isInteger(e.duration) ? e.duration : 0,
      query: e.query || null,
      url: e.url || null,
      device: e.device || null,
      location: e.location || null,
      createdAt: toDate(e.timestamp)
    }));
  for (let i = 0; i < events.length; i += 500) {
    await db.insert(analyticsEvents).values(events.slice(i, i + 500));
  }
  counts.events = events.length;

  return { orgId: targetOrg, ...counts };
}

// Small helper kept local to avoid importing drizzle operators at the top for one use.
import { eq } from 'drizzle-orm';
function eqEmail(email) {
  return eq(users.email, email);
}
