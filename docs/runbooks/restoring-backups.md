# Restoring backups

How data is protected, and how to get it back. The setup (what runs, where backups go) is in
[DEPLOYMENT.md](../DEPLOYMENT.md#database-backups).

## What exists

| Layer | Covers | Granularity | Kept | Use it for |
| --- | --- | --- | --- | --- |
| Render Postgres snapshots and point-in-time recovery | the database | down to the minute (paid plans) | per plan | "undo the last hour" |
| Daily `pg_dump` to `supershelf-backups` (03:15 UTC) | the database | one file per day | 35 days (lifecycle rule) | Render unavailable, older data, copying rows out |
| Weekly restore test | proves the dumps restore | Mondays 06:00 UTC | n/a | confidence, and the restore-time number |
| R2 Bucket Lock, or S3 versioning | uploaded PDFs | per object | the retention window | deleted or overwritten files |

**Recovery point (how much you can lose):** with Render recovery, minutes. From a dump, up to 24 hours of data.
**Recovery time (how long it takes):** the weekly restore test logs the restore duration, so read the latest run. Plan
for that, plus 20 minutes to switch over and verify.

Uploaded files are not in the database dump, and the dump is not enough to recover them. Files are only ever written
under a new key, so a restored database always points at files that still exist, unless they were deleted
(see [Documents deleted](#d-uploaded-files-were-deleted-or-overwritten)).

## Decide what you need

| Situation | Go to |
| --- | --- |
| A bad deploy or bad change in the last few hours, everything else is fine | [A. Point-in-time recovery](#a-point-in-time-recovery-render) |
| Some rows or one table were deleted or changed by mistake | [B. Recover rows](#b-recover-specific-rows) |
| The database is gone, corrupted, or Render is unavailable | [C. Full restore from a dump](#c-full-restore-from-a-dump) |
| PDF files are missing | [D. Uploaded files](#d-uploaded-files-were-deleted-or-overwritten) |

In every case, **first stop further damage**: scale the web service to 0 instances, or set `RUN_WORKER=false` and deploy if
only background jobs are doing the damage. Do not repair data in place before keeping a copy of the damaged state.

## A. Point-in-time recovery (Render)

1. Render, the database, Recovery. Choose the time just before the incident (check it in UTC against the Sentry or Loki timeline).
2. Render restores into a **new** database instance. Leave the old one untouched.
3. Point the service at the new database (update `DATABASE_URL`, or the database reference in `render.production.yaml`), keeping the web
   service scaled to 0.
4. [Bring the application back](#bring-the-application-back).

## B. Recover specific rows

Restore into a scratch database and copy only what you need, so you do not lose the good data written since the backup.

1. Restore the dump (or a Render recovery) into a **scratch** database. Do not use the live one:

   ```bash
   pg_restore --no-owner --no-privileges --exit-on-error --dbname "$SCRATCH_DATABASE_URL" supershelf-<stamp>.dump
   ```

2. Check the rows you need: `psql "$SCRATCH_DATABASE_URL" -c "SELECT ... FROM documents WHERE ..."`.
3. Copy them across, in a transaction on the live database, after a look at `COUNT(*)` before and after. For a table:

   ```bash
   psql "$SCRATCH_DATABASE_URL" -c "\copy (SELECT * FROM leads WHERE created_at > '2026-11-10') TO 'leads.csv' CSV HEADER"
   psql "$LIVE_DATABASE_URL"    -c "\copy leads FROM 'leads.csv' CSV HEADER"
   ```

   Watch for primary-key conflicts and for foreign keys: restore parents (organizations, users, documents) before children
   (leads, analytics events).
4. Drop the scratch database when done.

## C. Full restore from a dump

1. **Find the backup.** Backups are in the `supershelf-backups` bucket under `postgres/<env>/YYYY/MM/DD/`:

   ```bash
   export AWS_ACCESS_KEY_ID=...      # the backup bucket token, from the password manager
   export AWS_SECRET_ACCESS_KEY=...
   aws s3 ls s3://supershelf-backups/postgres/production/ --recursive \
     --endpoint-url https://<account-id>.r2.cloudflarestorage.com | tail -5
   aws s3 cp s3://supershelf-backups/postgres/production/2026/11/12/supershelf-<stamp>.dump . \
     --endpoint-url https://<account-id>.r2.cloudflarestorage.com
   ```

   Take the newest dump from before the incident. The file name has the UTC time it was taken.
2. **Stop the application** (scale the web service to 0, and suspend the cron jobs that touch the database).
3. **Create a new database**, the same Postgres major version (17), in Render. Never restore on top of the damaged one,
   so you can go back and inspect it. Keep the old database until you are sure.
4. **Restore:**

   ```bash
   pg_restore --no-owner --no-privileges --exit-on-error --dbname "$NEW_DATABASE_URL" supershelf-<stamp>.dump
   ```

   Use a `pg_restore` of version 17 or newer (the application image has one: `docker run --rm supershelf pg_restore --version`).
5. **Check it** before pointing anything at it:

   ```sql
   SELECT count(*) FROM organizations;  SELECT count(*) FROM users;  SELECT count(*) FROM documents;
   SELECT max(created_at) FROM leads;   -- how recent is the data?
   SELECT count(*) FROM drizzle.__drizzle_migrations;
   ```

6. [Bring the application back](#bring-the-application-back).

## Bring the application back

1. Pause background work so nothing is replayed before you have checked: set `RUN_WORKER=false`.
   The restored `jobs` table can contain webhook deliveries that already happened, and re-running them would send customers
   duplicates (each delivery carries a signed timestamp, and receivers should ignore repeats, but not all do).
2. Set `DATABASE_URL` to the new database. If the dump is older than the current code, run the migrations as the release
   step, as a one-off job in the new image:

   ```bash
   node scripts/migrate.js
   ```

   The application refuses to start on a database that is behind, so this is not optional.
3. Scale the web service back up. Check `/api/health` (database `ok`, the right `release`), sign in, and open a few documents.
4. Look at the `jobs` table. Remove deliveries you know were already sent:

   ```sql
   SELECT type, status, count(*) FROM jobs GROUP BY 1, 2;
   DELETE FROM jobs WHERE status IN ('pending', 'running') AND type = 'webhook.deliver';  -- if they are stale
   ```

   Then set `RUN_WORKER=true` again.
5. Sessions come back as they were at the backup time. If the backup is older than a password change or a security
   response, sign everyone out (`DELETE FROM sessions;`) and re-check admins and API keys, because that data is restored too.
6. Tell customers what window of data was lost (for example, "leads captured between 03:15 and 09:40 UTC").
7. Re-enable the backup jobs, run the backup job once against the new database, and confirm the next restore test passes.
   Delete the damaged database after a few days, once nobody needs it.

## D. Uploaded files were deleted or overwritten

Files live in the `supershelf-<env>` bucket, one object per document (`<documentId>_<name>`), never overwritten.

- **S3 with versioning**: restore the previous version of each object (`aws s3api list-object-versions`, then copy the version
  you want back over the current key, or delete the delete marker).
- **R2**: there is no object versioning. If **Bucket Lock** was on, objects inside the retention window cannot have been
  deleted, so the cause is elsewhere (a wrong bucket or key in the environment). Otherwise restore from the off-site copy:
  `rclone copy backup-remote:supershelf-production r2:supershelf-production --immutable`.
- The database still lists the document. Open it: a missing file produces a 404 for that document, and `/api/health` stays
  green, because it checks the bucket and not each file. To find all affected documents, list the keys with
  `SELECT storage_key FROM documents` and compare with the bucket listing.

## Practice

A backup you have never restored is a guess. The weekly job restores the newest production dump automatically. In
addition, every quarter someone who is **not** the usual operator should do scenario C from this page into a throwaway
database, with a timer running, and fix whatever step was unclear. Record the date and the restore time in the table below.

| Date | Who | Scenario | Restore time | Problems found and fixed |
| --- | --- | --- | --- | --- |
| | | | | |
