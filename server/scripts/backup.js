// Daily logical backup: pg_dump (custom format) of DATABASE_URL, uploaded to the backup
// bucket as <prefix>YYYY/MM/DD/supershelf-<timestamp>.dump. Retention is a lifecycle rule
// on the bucket (see docs/DEPLOYMENT.md), not this script.
//
//   DATABASE_URL=... BACKUP_ENV=production BACKUP_S3_BUCKET=... node scripts/backup.js
import fs from 'fs';
import os from 'os';
import path from 'path';
import { backupConfig, s3Client, run, requireEnv, alert } from './backup-lib.js';

const env = process.env.BACKUP_ENV || 'unknown';

try {
  const databaseUrl = requireEnv('DATABASE_URL');
  const cfg = backupConfig();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const day = stamp.slice(0, 10).replace(/-/g, '/');
  const file = path.join(os.tmpdir(), `supershelf-${stamp}.dump`);

  console.log(`[backup:${env}] dumping database...`);
  await run('pg_dump', [
    '--format=custom',
    '--no-owner',
    '--no-privileges',
    '--compress=6',
    '--file',
    file,
    databaseUrl
  ]);
  const size = fs.statSync(file).size;
  if (size < 1024) throw new Error(`Dump is suspiciously small (${size} bytes).`);

  const key = `${cfg.prefix}${day}/supershelf-${stamp}.dump`;
  const { sdk, client } = await s3Client(cfg);
  await client.send(
    new sdk.PutObjectCommand({
      Bucket: cfg.bucket,
      Key: key,
      Body: fs.createReadStream(file),
      ContentLength: size,
      ContentType: 'application/octet-stream',
      Metadata: { env, release: process.env.RELEASE || 'unknown' }
    })
  );
  fs.rmSync(file, { force: true });
  console.log(`[backup:${env}] uploaded s3://${cfg.bucket}/${key} (${(size / 1048576).toFixed(1)} MB)`);
} catch (err) {
  console.error(`[backup:${env}] FAILED:`, err);
  await alert(`SuperShelf ${env} database backup FAILED: ${err.message}`);
  process.exit(1);
}
