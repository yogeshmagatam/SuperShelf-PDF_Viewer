import { registerJob, enqueue } from './queue.js';
import { storage } from '../storage/index.js';
import { PdfService } from '../services/pdfService.js';
import * as documents from '../repos/documents.js';
import { purgeExpiredSessions } from '../repos/sessions.js';

/** Extracts text (whole document and per page) after upload, then marks the document ready. */
registerJob('document.process', async ({ documentId }, { log }) => {
  const doc = await documents.getDocumentById(documentId);
  if (!doc) {
    log.info({ documentId }, 'document deleted before processing; skipping');
    return;
  }
  const buffer = await storage.get(doc.storageKey);
  const parsed = await PdfService.inspectPdf(buffer);
  await documents.saveDocumentText(doc.id, { text: parsed.text, pages: parsed.pages });
  await documents.updateDocument(doc.orgId, doc.id, {
    numPages: parsed.numPages || doc.numPages,
    status: 'ready'
  });
  if (parsed.error) log.warn({ documentId, error: parsed.error }, 'text extraction failed; page count only');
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
