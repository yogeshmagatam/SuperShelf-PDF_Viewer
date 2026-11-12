// Proves the backups can be restored: downloads the newest dump from the backup bucket,
// restores it into a scratch database, and checks that the data is there and the schema is
// at the latest migration. Run weekly; a failure alerts.
//
//   RESTORE_TEST_DATABASE_URL=postgres://.../restore_test BACKUP_ENV=production node scripts/restore-test.js
//
// RESTORE_TEST_DATABASE_URL must be a throwaway database: everything in it is dropped.
// To restore production for real, see "Restoring a backup" in docs/DEPLOYMENT.md.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import { backupConfig, s3Client, run, requireEnv, alert } from './backup-lib.js';

const env = process.env.BACKUP_ENV || 'unknown';
const MAX_AGE_HOURS = Number(process.env.RESTORE_TEST_MAX_AGE_HOURS || 36);
const journalPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'db',
  'migrations',
  'meta',
  '_journal.json'
);

async function newestDump(sdk, client, cfg) {
  let token;
  let newest = null;
  do {
    const out = await client.send(
      new sdk.ListObjectsV2Command({ Bucket: cfg.bucket, Prefix: cfg.prefix, ContinuationToken: token })
    );
    for (const obj of out.Contents || []) {
      if (obj.Key.endsWith('.dump') && (!newest || obj.LastModified > newest.LastModified)) newest = obj;
    }
    token = out.IsTruncated ? out.NextContinuationToken : undefined;
  } while (token);
  return newest;
}

try {
  const target = requireEnv('RESTORE_TEST_DATABASE_URL');
  if (process.env.DATABASE_URL && target === process.env.DATABASE_URL) {
    throw new Error('RESTORE_TEST_DATABASE_URL must not be the live DATABASE_URL.');
  }
  const cfg = backupConfig();
  const { sdk, client } = await s3Client(cfg);

  const latest = await newestDump(sdk, client, cfg);
  if (!latest) throw new Error(`No backups found under s3://${cfg.bucket}/${cfg.prefix}`);
  const ageHours = (Date.now() - latest.LastModified.getTime()) / 3_600_000;
  console.log(`[restore-test:${env}] newest backup ${latest.Key} (${ageHours.toFixed(1)} h old)`);
  if (ageHours > MAX_AGE_HOURS)
    throw new Error(`Newest backup is ${ageHours.toFixed(1)} h old (limit ${MAX_AGE_HOURS} h).`);

  const file = path.join(os.tmpdir(), 'supershelf-restore-test.dump');
  const obj = await client.send(new sdk.GetObjectCommand({ Bucket: cfg.bucket, Key: latest.Key }));
  await fs.promises.writeFile(file, Buffer.from(await obj.Body.transformToByteArray()));

  const started = Date.now();
  await run('pg_restore', [
    '--clean',
    '--if-exists',
    '--no-owner',
    '--no-privileges',
    '--exit-on-error',
    '--dbname',
    target,
    file
  ]);
  fs.rmSync(file, { force: true });
  console.log(`[restore-test:${env}] restored in ${((Date.now() - started) / 1000).toFixed(1)} s`);

  // Sanity checks on the restored copy.
  const db = new pg.Client({ connectionString: target });
  await db.connect();
  try {
    const journal = JSON.parse(fs.readFileSync(journalPath, 'utf-8'));
    const { rows: mig } = await db.query('SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations');
    if (mig[0].n < journal.entries.length - 1) {
      // One behind is fine: a release with a new migration may have shipped since the dump.
      throw new Error(`Restored schema has ${mig[0].n} migrations, code has ${journal.entries.length}.`);
    }
    const counts = {};
    for (const table of ['organizations', 'users', 'documents']) {
      const { rows } = await db.query(`SELECT count(*)::int AS n FROM ${table}`);
      counts[table] = rows[0].n;
    }
    if (counts.organizations < 1 || counts.users < 1) {
      throw new Error(`Restored database looks empty: ${JSON.stringify(counts)}`);
    }
    console.log(`[restore-test:${env}] OK ${JSON.stringify(counts)}`);
  } finally {
    await db.end();
  }
} catch (err) {
  console.error(`[restore-test:${env}] FAILED:`, err);
  await alert(`SuperShelf ${env} backup restore test FAILED: ${err.message}`);
  process.exit(1);
}
