import fs from 'fs';
import { describe, it, expect } from 'vitest';
import app from '../../server/index.js'; // boots the app; the test setup seeds the demo documents
import * as orgsRepo from '../../server/repos/orgs.js';
import { createDocument } from '../../server/repos/documents.js';
import { createLead } from '../../server/repos/leads.js';
import { insertEvents } from '../../server/repos/analytics.js';
import { db } from '../../server/db/client.js';
import * as schema from '../../server/db/schema.js';
import { drain } from '../../server/jobs/queue.js';
import { storage } from '../../server/storage/index.js';
import { eq, inArray } from '../../server/node_modules/drizzle-orm/index.js';

const DEMO_IDS = ['doc_sec_arch_2026', 'doc_pitch_deck', 'doc_sdk_quickstart'];
const migration = fs.readFileSync(
  new URL('../../server/db/migrations/0009_remove_demo_documents.sql', import.meta.url),
  'utf8'
);
const runMigration = async () => {
  for (const statement of migration.split('--> statement-breakpoint')) await db.$client.exec(statement);
};
const storageDeleteJobs = async () =>
  (await db.select().from(schema.jobs)).filter(j => j.type === 'storage.delete' && j.status === 'pending');

describe('removing the demo documents', () => {
  it('removes exactly the demo documents, keeps real data, and queues the PDF files for deletion', async () => {
    expect(app).toBeTruthy();
    const org = await orgsRepo.getDefaultOrg();
    const demo = await db.select().from(schema.documents).where(inArray(schema.documents.id, DEMO_IDS));
    expect(demo).toHaveLength(3); // the test setup seeds them
    const demoKeys = demo.map(d => d.storageKey).sort();
    for (const key of demoKeys) expect(await storage.exists(key)).toBe(true);

    // A document the user uploaded themselves, with its own file, plus real activity on a demo document.
    await storage.put('my-own-upload.pdf', Buffer.from('%PDF-1.4 mine'));
    await createDocument({
      id: 'doc_mine_001',
      orgId: org.id,
      title: 'My own report',
      storageKey: 'my-own-upload.pdf'
    });
    await insertEvents([
      { orgId: org.id, documentId: 'doc_pitch_deck', sessionId: 's1', type: 'page_view', page: 1, duration: 5 },
      { orgId: org.id, documentId: 'doc_mine_001', sessionId: 's2', type: 'page_view', page: 1, duration: 5 }
    ]);
    const lead = await createLead({
      orgId: org.id,
      documentId: 'doc_pitch_deck',
      documentTitle: 'SuperShelf Series A Investor Presentation',
      name: 'Real Visitor',
      email: 'real.visitor@customer.example'
    });

    await runMigration();

    // The demo documents are gone, the user's own document is not.
    expect(await db.select().from(schema.documents).where(inArray(schema.documents.id, DEMO_IDS))).toHaveLength(0);
    const [mine] = await db.select().from(schema.documents).where(eq(schema.documents.id, 'doc_mine_001'));
    expect(mine.title).toBe('My own report');

    // Their analytics go with them; the user's own document's analytics stay.
    const events = await db.select().from(schema.analyticsEvents);
    expect(events.some(e => e.documentId === 'doc_pitch_deck')).toBe(false);
    expect(events.some(e => e.documentId === 'doc_mine_001')).toBe(true);

    // A real lead is kept: it only loses the link to the deleted document.
    const [kept] = await db.select().from(schema.leads).where(eq(schema.leads.id, lead.id));
    expect(kept.email).toBe('real.visitor@customer.example');
    expect(kept.documentId).toBeNull();
    expect(kept.documentTitle).toBe('SuperShelf Series A Investor Presentation');

    // One file-deletion job per demo PDF, and none for the user's file.
    const queued = (await storageDeleteJobs()).map(j => j.payload.key).sort();
    expect(queued).toEqual(demoKeys);

    // The worker then removes the demo files and leaves the user's file alone.
    await drain();
    for (const key of demoKeys) expect(await storage.exists(key)).toBe(false);
    expect(await storage.exists('my-own-upload.pdf')).toBe(true);
  });

  it('does nothing when the demo documents are already gone', async () => {
    const before = (await storageDeleteJobs()).length;
    await runMigration();
    await runMigration();
    expect((await storageDeleteJobs()).length).toBe(before);
    expect((await db.select().from(schema.documents).where(eq(schema.documents.id, 'doc_mine_001'))).length).toBe(1);
  });
});
