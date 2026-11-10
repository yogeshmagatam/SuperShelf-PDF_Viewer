import { registerJob, enqueue } from './queue.js';
import { storage } from '../storage/index.js';
import { PdfService } from '../services/pdfService.js';
import { assistant } from '../services/aiService.js';
import * as documents from '../repos/documents.js';
import { purgeExpiredSessions } from '../repos/sessions.js';
import { deliver, emit } from '../services/webhookService.js';

/** Extracts text after upload, builds the search index for chat, then marks the document ready. */
registerJob('document.process', async ({ documentId }, { log }) => {
  const doc = await documents.getDocumentById(documentId);
  if (!doc) {
    log.info({ documentId }, 'document deleted before processing; skipping');
    return;
  }
  const buffer = await storage.get(doc.storageKey);
  const parsed = await PdfService.inspectPdf(buffer);
  await documents.saveDocumentText(doc.id, { text: parsed.text, pages: parsed.pages });
  const chunks = await assistant.indexDocument(doc, parsed.pages);
  const ready = await documents.updateDocument(doc.orgId, doc.id, {
    numPages: parsed.numPages || doc.numPages,
    status: 'ready'
  });
  if (parsed.error) log.warn({ documentId, error: parsed.error }, 'text extraction failed; page count only');
  log.debug({ documentId, chunks }, 'document indexed');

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

export { enqueue };
