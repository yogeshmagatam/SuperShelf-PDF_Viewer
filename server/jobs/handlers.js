import { registerJob, enqueue } from './queue.js';
import { storage } from '../storage/index.js';
import { PdfService } from '../services/pdfService.js';
import * as documents from '../repos/documents.js';
import { purgeExpiredSessions } from '../repos/sessions.js';
import { deliver, emit } from '../services/webhookService.js';
import { purgeOrg, sweepScheduledDeletions } from '../services/orgDeletion.js';
import { purgeExpiredData } from '../services/retention.js';

/** Extracts text after upload, then marks the document ready. */
registerJob('document.process', async ({ documentId }, { log }) => {
  const doc = await documents.getDocumentById(documentId);
  if (!doc) {
    log.info({ documentId }, 'document deleted before processing; skipping');
    return;
  }
  const buffer = await storage.get(doc.storageKey);
  const parsed = await PdfService.inspectPdf(buffer);
  await documents.saveDocumentText(doc.id, { text: parsed.text, pages: parsed.pages });
  const ready = await documents.updateDocument(doc.orgId, doc.id, {
    numPages: parsed.numPages || doc.numPages,
    status: 'ready'
  });
  if (parsed.error) log.warn({ documentId, error: parsed.error }, 'text extraction failed; page count only');
  log.debug({ documentId }, 'document processed');

  await emit(doc.orgId, 'document.ready', {
    documentId: doc.id,
    title: ready?.title ?? doc.title,
    numPages: ready?.numPages ?? doc.numPages
  });
});

/** Sends one webhook delivery; failures are retried with backoff by the queue. */
registerJob('webhook.deliver', async ({ deliveryId }, ctx) => {
  await deliver(deliveryId, ctx);
});

/** Deletes expired login sessions. */
registerJob('sessions.purge', async () => {
  await purgeExpiredSessions();
});

/** Removes a stored file after its document was deleted (retried if storage is briefly unavailable). */
registerJob('storage.delete', async ({ key }) => {
  await storage.delete(key);
});

/** Erases one organization whose deletion grace period has ended. */
registerJob('org.purge', async ({ orgId }) => {
  await purgeOrg(orgId);
});

/** Finds organizations due for deletion and queues their purge. */
registerJob('orgs.sweep', async () => {
  await sweepScheduledDeletions();
});

/** Deletes analytics, audit and other data past its retention period. */
registerJob('retention.purge', async () => {
  await purgeExpiredData();
});

export { enqueue };
