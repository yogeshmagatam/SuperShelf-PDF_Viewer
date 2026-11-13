-- Removes fabricated leads that older versions and test runs left in the database: the four sample
-- people the demo seed created, and the "Jordan Belfort" lead from the test suite. (0007 tried the
-- same but matched on the document, which these rows often no longer have because their documents
-- were deleted and re-created, so it removed nothing on such databases.)
--
-- A lead is matched only when its name, email AND company all equal the fixture values, so a real
-- person who happens to share an email address (or a name) is never touched. The document link is
-- deliberately not part of the match.
--
-- The lead counter of any document that held such leads is reduced by that many first, so it keeps
-- matching the leads that really exist.
UPDATE "documents" AS d
SET "lead_count" = GREATEST(
  d."lead_count" - (
    SELECT count(*) FROM "leads" AS l
    WHERE l."document_id" = d."id"
      AND (l."name", l."email", l."company") IN (
        ('Sarah Chen', 'schen@cloudscale-security.io', 'CloudScale Systems'),
        ('Marcus Vance', 'm.vance@fintech-fortress.com', 'Fintech Fortress'),
        ('Elena Rostova', 'elena@vanguard-ventures.vc', 'Vanguard Ventures'),
        ('David Sterling', 'david@apex-capital.com', 'Apex Capital Partners'),
        ('Jordan Belfort', 'jordan@wallstreet.com', 'Stratton Oakmont')
      )
  ),
  0
)
WHERE EXISTS (
  SELECT 1 FROM "leads" AS l
  WHERE l."document_id" = d."id"
    AND (l."name", l."email", l."company") IN (
      ('Sarah Chen', 'schen@cloudscale-security.io', 'CloudScale Systems'),
      ('Marcus Vance', 'm.vance@fintech-fortress.com', 'Fintech Fortress'),
      ('Elena Rostova', 'elena@vanguard-ventures.vc', 'Vanguard Ventures'),
      ('David Sterling', 'david@apex-capital.com', 'Apex Capital Partners'),
      ('Jordan Belfort', 'jordan@wallstreet.com', 'Stratton Oakmont')
    )
);--> statement-breakpoint
DELETE FROM "leads"
WHERE ("name", "email", "company") IN (
  ('Sarah Chen', 'schen@cloudscale-security.io', 'CloudScale Systems'),
  ('Marcus Vance', 'm.vance@fintech-fortress.com', 'Fintech Fortress'),
  ('Elena Rostova', 'elena@vanguard-ventures.vc', 'Vanguard Ventures'),
  ('David Sterling', 'david@apex-capital.com', 'Apex Capital Partners'),
  ('Jordan Belfort', 'jordan@wallstreet.com', 'Stratton Oakmont')
);
