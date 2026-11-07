import crypto from 'crypto';
import { Email } from '../domain/email.js';

export class AuthTokenManager {
  static DEFAULT_LIFETIME_SECONDS = 7 * 86400; // 7 days

  constructor(secretKey) {
    if (!secretKey || typeof secretKey !== 'string' || secretKey.length < 16) {
      throw new Error('AuthTokenManager requires a strong secretKey (minimum 16 characters)');
    }
    this._secretKey = secretKey;
    Object.freeze(this);
  }

  createToken(user, expiresInSeconds = AuthTokenManager.DEFAULT_LIFETIME_SECONDS) {
    const emailObj = new Email(user.email);
    const effectiveRole = emailObj.resolveRole();
    const now = Math.floor(Date.now() / 1000);

    const payload = Buffer.from(JSON.stringify({
      userId: user.id,
      email: emailObj.value,
      name: user.name,
      role: effectiveRole,
      iat: now,
      exp: now + expiresInSeconds
    })).toString('base64url');

    const signature = this._computeHmac(payload);
    return `${payload}.${signature}`;
  }

  verifyToken(token) {
    if (!token || typeof token !== 'string') {
      return null;
    }

    const parts = token.split('.');
    if (parts.length !== 2) {
      return null;
    }

    const [payloadB64, signature] = parts;
    const expectedSig = this._computeHmac(payloadB64);

    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSig);

    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    try {
      const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
      const now = Math.floor(Date.now() / 1000);
      if (payload.exp && payload.exp < now) {
        return null;
      }

      const emailObj = new Email(payload.email);
      payload.role = emailObj.resolveRole();
      return payload;
    } catch {
      return null;
    }
  }

  _computeHmac(data) {
    return crypto.createHmac('sha256', this._secretKey).update(data).digest('base64url');
  }
}

