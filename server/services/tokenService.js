import crypto from 'crypto';
import { config } from '../config.js';

function base64UrlEncode(str) {
  return Buffer.from(str).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) {
    str += '=';
  }
  return Buffer.from(str, 'base64').toString('utf-8');
}

export class TokenService {
  /** Longest viewing-token lifetime we will sign: 30 days. */
  static MAX_TTL_SECONDS = 30 * 24 * 60 * 60;

  /** Token type claim; a viewing token is never accepted as anything else. */
  static TYPE = 'ss.view';

  static getMasterSecret() {
    if (!config.viewerTokenSecret) {
      throw new Error('SUPERSHELF_SECRET_KEY is not configured');
    }
    return config.viewerTokenSecret;
  }

  /**
   * Generates a signed token for viewing a document.
   * @param {Object} options
   * @param {string} options.documentId
   * @param {number} [options.expiresInSeconds=86400] Default 24 hours
   * @param {boolean} [options.allowDownload=false]
   * @param {boolean} [options.allowPrint=false]
   * @param {string} [options.userEmail='']
   * @param {string} [options.watermarkText='']
   * @param {string} [customSecret] Optional override secret
   */
  static generateToken(options, customSecret = null) {
    const {
      documentId,
      expiresInSeconds = 86400,
      allowDownload = false,
      allowPrint = false,
      userEmail = '',
      watermarkText = ''
    } = options;

    if (!documentId) {
      throw new Error('documentId is required for token generation');
    }

    // An invalid lifetime (NaN, negative, absurdly large) must never yield a token
    // without a real expiry — NaN serialises to null, which would never expire.
    const ttl = Number(expiresInSeconds);
    if (!Number.isInteger(ttl) || ttl <= 0 || ttl > TokenService.MAX_TTL_SECONDS) {
      throw new RangeError(`expiresInSeconds must be an integer between 1 and ${TokenService.MAX_TTL_SECONDS}`);
    }

    const issuedAt = Math.floor(Date.now() / 1000);
    const expiresAt = issuedAt + ttl;

    const payload = {
      typ: TokenService.TYPE,
      docId: documentId,
      exp: expiresAt,
      iat: issuedAt,
      dl: Boolean(allowDownload),
      pr: Boolean(allowPrint),
      email: userEmail,
      wm: watermarkText,
      nonce: crypto.randomBytes(6).toString('hex')
    };

    const secret = customSecret || this.getMasterSecret();
    const encodedPayload = base64UrlEncode(JSON.stringify(payload));

    // HMAC-SHA256
    const signature = crypto
      .createHmac('sha256', secret)
      .update(encodedPayload)
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    return `${encodedPayload}.${signature}`;
  }

  /**
   * Verifies a viewing token
   * @param {string} token
   * @param {string} expectedDocumentId
   * @param {string|string[]} [customSecret] Signing secret(s) to accept instead of the platform keys
   * @returns {{ valid: boolean, payload?: any, error?: string }}
   */
  static verifyToken(token, expectedDocumentId = null, customSecret = null) {
    if (!token || typeof token !== 'string') {
      return { valid: false, error: 'Token is missing' };
    }

    const parts = token.split('.');
    if (parts.length !== 2) {
      return { valid: false, error: 'Malformed token structure' };
    }

    const [encodedPayload, signature] = parts;
    // Keys that may have signed this token: the current key, plus earlier keys while a rotation is
    // in progress (SUPERSHELF_SECRET_KEY_PREVIOUS). New tokens are always signed with the current key.
    const secrets = customSecret
      ? [customSecret].flat()
      : [this.getMasterSecret(), ...config.previousViewerTokenSecrets];

    // Verify HMAC signature
    const sigBuf = Buffer.from(signature);
    const signatureValid = secrets.some(secret => {
      const expectedBuf = Buffer.from(
        crypto
          .createHmac('sha256', secret)
          .update(encodedPayload)
          .digest('base64')
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, '')
      );
      // Constant-time comparison
      return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
    });
    if (!signatureValid) {
      return { valid: false, error: 'Invalid token signature' };
    }

    // Decode and parse payload
    let payload;
    try {
      payload = JSON.parse(base64UrlDecode(encodedPayload));
    } catch (err) {
      return { valid: false, error: 'Failed to decode token payload' };
    }

    if (payload.typ !== TokenService.TYPE) {
      return { valid: false, error: 'Not a document viewing token' };
    }

    // Check expiration
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(payload.exp)) {
      return { valid: false, error: 'Token has no valid expiry' };
    }
    if (payload.exp < now) {
      return { valid: false, error: `Token expired ${now - payload.exp} seconds ago` };
    }

    // Check document ID match if expected
    if (expectedDocumentId && payload.docId !== expectedDocumentId) {
      return {
        valid: false,
        error: `Token docId mismatch (expected: ${expectedDocumentId}, received: ${payload.docId})`
      };
    }

    return {
      valid: true,
      payload: {
        documentId: payload.docId,
        expiresAt: new Date(payload.exp * 1000).toISOString(),
        allowDownload: payload.dl,
        allowPrint: payload.pr,
        userEmail: payload.email,
        watermarkText: payload.wm
      }
    };
  }
}
