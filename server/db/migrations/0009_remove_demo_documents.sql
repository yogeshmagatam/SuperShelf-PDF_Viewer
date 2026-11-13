-- Removes the three sample documents that older versions seeded into every new database
-- (doc_sec_arch_2026, doc_pitch_deck, doc_sdk_quickstart). It matches those exact ids only, so
-- documents you uploaded yourself are never touched, and it does nothing where they do not exist.
--
-- Deleting a document also removes its extracted text and analytics (ON DELETE CASCADE). A lead
-- that a real visitor submitted on one of them is kept: it only loses the link to the document
-- (ON DELETE SET NULL) and keeps the document title it was captured under.
--
-- The PDF files are removed by the normal job worker: one 'storage.delete' job is queued per
-- file, the same job the dashboard queues when a document is deleted. Queue first, then delete,
-- because the file names are read from the rows that are about to go.
INSERT INTO "jobs" ("type", "payload")
SELECT 'storage.delete', jsonb_build_object('key', "storage_key")
FROM "documents"
WHERE "id" IN ('doc_sec_arch_2026', 'doc_pitch_deck', 'doc_sdk_quickstart');--> statement-breakpoint
DELETE FROM "documents"
WHERE "id" IN ('doc_sec_arch_2026', 'doc_pitch_deck', 'doc_sdk_quickstart');
