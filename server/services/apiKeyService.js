import crypto from 'crypto';

export class ApiKeyService {
  constructor(db) {
    if (!db) throw new Error('ApiKeyService requires db');
    this._db = db;
  }

  listKeys() {
    return this._db.getApiKeys().map(k => {
      const { secret, ...safe } = k;
      return {
        ...safe,
        secretPreview: secret ? `${secret.substring(0, 10)}...` : undefined
      };
    });
  }

  createKey(name = 'Production Secret Key') {
    const id = 'key_' + crypto.randomBytes(6).toString('hex');
    const key = 'ss_live_' + crypto.randomBytes(16).toString('hex');
    const secret = 'ss_sec_' + crypto.randomBytes(32).toString('hex');

    const newKey = {
      id,
      name,
      key,
      secret,
      createdAt: new Date().toISOString(),
      lastUsedAt: new Date().toISOString()
    };

    this._db.saveApiKey(newKey);
    return newKey;
  }

  revokeKey(id) {
    return this._db.deleteApiKey(id);
  }

  validateKey(key) {
    if (!key || typeof key !== 'string') return false;
    const all = this._db.getApiKeys();
    return all.some(k => k.key === key);
  }
}

