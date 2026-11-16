import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { config } from '../config.js';
import { UPLOADS_DIR } from '../services/paths.js';

const KEY_RE = /^[A-Za-z0-9._-]{1,200}$/;

function assertKey(key) {
  // Keys are flat names we generate; anything else could escape the storage root.
  if (typeof key !== 'string' || !KEY_RE.test(key) || key.startsWith('.')) {
    throw new Error('Invalid storage key');
  }
}

/** Stores files on local disk under DATA_DIR/uploads (development / single server). */
export class LocalStorage {
  constructor(root = UPLOADS_DIR) {
    this.root = root;
    this.name = 'local';
  }

  _path(key) {
    assertKey(key);
    return path.join(this.root, key);
  }

  async put(key, buffer) {
    fs.mkdirSync(this.root, { recursive: true });
    await fs.promises.writeFile(this._path(key), buffer);
  }

  async get(key) {
    return fs.promises.readFile(this._path(key));
  }

  async stream(key) {
    const p = this._path(key);
    const stat = await fs.promises.stat(p).catch(() => null);
    if (!stat) return null;
    return { body: fs.createReadStream(p), size: stat.size };
  }

  async exists(key) {
    return fs.existsSync(this._path(key));
  }

  async delete(key) {
    await fs.promises.rm(this._path(key), { force: true });
  }

  async healthy() {
    fs.mkdirSync(this.root, { recursive: true });
    await fs.promises.access(this.root, fs.constants.W_OK);
    return true;
  }
}

/** Stores files in an S3-compatible bucket (AWS S3, Cloudflare R2, MinIO, Backblaze B2). */
export class S3Storage {
  constructor(opts) {
    this.opts = opts;
    this.name = 's3';
    this._client = null;
  }

  async _s3() {
    if (!this._client) {
      const sdk = await import('@aws-sdk/client-s3');
      this._sdk = sdk;
      this._client = new sdk.S3Client({
        region: this.opts.region,
        ...(this.opts.endpoint ? { endpoint: this.opts.endpoint } : {}),
        forcePathStyle: this.opts.forcePathStyle,
        ...(this.opts.accessKeyId
          ? {
              credentials: { accessKeyId: this.opts.accessKeyId, secretAccessKey: this.opts.secretAccessKey }
            }
          : {})
      });
    }
    return this._client;
  }

  _key(key) {
    assertKey(key);
    return this.opts.prefix + key;
  }

  async put(key, buffer, contentType = 'application/pdf') {
    const s3 = await this._s3();
    await s3.send(
      new this._sdk.PutObjectCommand({
        Bucket: this.opts.bucket,
        Key: this._key(key),
        Body: buffer,
        ContentType: contentType
      })
    );
  }

  async get(key) {
    const s3 = await this._s3();
    const out = await s3.send(new this._sdk.GetObjectCommand({ Bucket: this.opts.bucket, Key: this._key(key) }));
    return Buffer.from(await out.Body.transformToByteArray());
  }

  async stream(key) {
    const s3 = await this._s3();
    try {
      const out = await s3.send(new this._sdk.GetObjectCommand({ Bucket: this.opts.bucket, Key: this._key(key) }));
      const body = out.Body instanceof Readable ? out.Body : Readable.fromWeb(out.Body);
      return { body, size: out.ContentLength };
    } catch (err) {
      if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) return null;
      throw err;
    }
  }

  async exists(key) {
    const s3 = await this._s3();
    try {
      await s3.send(new this._sdk.HeadObjectCommand({ Bucket: this.opts.bucket, Key: this._key(key) }));
      return true;
    } catch (err) {
      if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) return false;
      throw err;
    }
  }

  async delete(key) {
    const s3 = await this._s3();
    await s3.send(new this._sdk.DeleteObjectCommand({ Bucket: this.opts.bucket, Key: this._key(key) }));
  }

  /**
   * Lists at most one object under the prefix. Unlike HeadBucket, this works with keys limited to
   * one bucket on S3-compatible stores (Backblaze B2 needs listBuckets for HeadBucket), and its
   * errors carry a code (InvalidAccessKeyId, SignatureDoesNotMatch, AccessDenied, NoSuchBucket).
   */
  async healthy() {
    const s3 = await this._s3();
    try {
      await s3.send(
        new this._sdk.ListObjectsV2Command({ Bucket: this.opts.bucket, Prefix: this.opts.prefix, MaxKeys: 1 })
      );
    } catch (err) {
      throw new Error(describeS3Error(err));
    }
    return true;
  }
}

/** "AccessDenied (HTTP 403): <message>" instead of the SDK's bare "UnknownError" for body-less replies. */
export function describeS3Error(err) {
  const status = err?.$metadata?.httpStatusCode;
  const code = err?.Code || err?.name || 'Error';
  const message = err?.message && err.message !== code ? `: ${err.message}` : '';
  return `${code}${status ? ` (HTTP ${status})` : ''}${message}`.slice(0, 200);
}

export const storage = config.storage.driver === 's3' ? new S3Storage(config.storage) : new LocalStorage();
