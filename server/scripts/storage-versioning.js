// Turns on object versioning for the documents bucket (S3_* settings) and adds a lifecycle
// rule that keeps overwritten / deleted versions for NONCURRENT_DAYS (default 30), so a bad
// delete or overwrite can be undone. Safe to run more than once.
//
//   node scripts/storage-versioning.js            # apply
//   node scripts/storage-versioning.js --check    # report only; exits 1 if not enabled
//
// Cloudflare R2 does not support S3 object versioning; on R2 this reports so and exits 2.
// See "Storage bucket protection" in docs/DEPLOYMENT.md for the R2 alternative.
import { config } from '../config.js';

const check = process.argv.includes('--check');
const days = Number(process.env.NONCURRENT_DAYS || 30);
const s = config.storage;

if (s.driver !== 's3' || !s.bucket) {
  console.error('Set STORAGE_DRIVER=s3 and the S3_* variables first.');
  process.exit(1);
}

const sdk = await import('@aws-sdk/client-s3');
const client = new sdk.S3Client({
  region: s.region,
  endpoint: s.endpoint || undefined,
  forcePathStyle: s.forcePathStyle,
  credentials: s.accessKeyId ? { accessKeyId: s.accessKeyId, secretAccessKey: s.secretAccessKey } : undefined
});

const unsupported = err =>
  ['NotImplemented', 'NotImplementedError'].includes(err.name) || err.$metadata?.httpStatusCode === 501;

try {
  if (!check) {
    await client.send(
      new sdk.PutBucketVersioningCommand({ Bucket: s.bucket, VersioningConfiguration: { Status: 'Enabled' } })
    );
    await client.send(
      new sdk.PutBucketLifecycleConfigurationCommand({
        Bucket: s.bucket,
        LifecycleConfiguration: {
          Rules: [
            {
              ID: 'expire-noncurrent-versions',
              Status: 'Enabled',
              Filter: { Prefix: '' },
              NoncurrentVersionExpiration: { NoncurrentDays: days },
              AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 }
            }
          ]
        }
      })
    );
  }
  const out = await client.send(new sdk.GetBucketVersioningCommand({ Bucket: s.bucket }));
  console.log(`Bucket ${s.bucket}: versioning ${out.Status || 'not enabled'}`);
  process.exit(out.Status === 'Enabled' ? 0 : 1);
} catch (err) {
  if (unsupported(err)) {
    console.error(`Bucket ${s.bucket}: this provider does not support object versioning (Cloudflare R2?).`);
    process.exit(2);
  }
  throw err;
}
