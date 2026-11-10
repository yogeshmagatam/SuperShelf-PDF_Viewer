import crypto from 'crypto';

/** Prefixed random identifier, e.g. newId('doc') -> "doc_3f9a1c0b7d2e4a51". */
export function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}
