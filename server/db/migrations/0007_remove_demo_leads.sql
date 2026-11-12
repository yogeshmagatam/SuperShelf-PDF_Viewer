-- Removes the fabricated sample leads that older versions seeded with the demo documents, and the
-- made-up lead counters on those documents. It matches the four seeded leads exactly (document id AND
-- email), so real leads are never touched, and it does nothing on databases that never had them.
DELETE FROM "leads"
WHERE ("document_id", "email") IN (
  ('doc_sec_arch_2026', 'schen@cloudscale-security.io'),
  ('doc_sec_arch_2026', 'm.vance@fintech-fortress.com'),
  ('doc_pitch_deck', 'elena@vanguard-ventures.vc'),
  ('doc_pitch_deck', 'david@apex-capital.com')
);--> statement-breakpoint
-- The seed set the counters by hand (48, 92 and 14). Recount them from the leads that really exist.
UPDATE "documents" AS d
SET "lead_count" = (SELECT count(*) FROM "leads" AS l WHERE l."document_id" = d."id")
WHERE d."id" IN ('doc_sec_arch_2026', 'doc_pitch_deck', 'doc_sdk_quickstart');
