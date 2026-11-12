import crypto from 'crypto';
import * as sessionRepo from '../repos/sessions.js';

/**
 * Server-side login sessions.
 *
 * A session token is 32 random bytes handed to the browser in an httpOnly cookie.
 * Only its SHA-256 hash is stored, so a leaked database does not leak live sessions.
 * Every request looks the session up, so logout and revocation are immediate, and the
 * user's role is always read fresh from their membership in the session's organization.
 */
export class SessionService {
  static PREFIX = 'sss_';

  /**
   * @param {object} deps
   * @param {number} deps.ttlSeconds
   * @param {object} [deps.store] Session persistence (defaults to the Postgres repository).
   */
  constructor({ ttlSeconds, store = sessionRepo }) {
    if (!Number.isInteger(ttlSeconds) || ttlSeconds <= 0) {
      throw new Error('SessionService requires a positive integer ttlSeconds');
    }
    this._ttlSeconds = ttlSeconds;
    this._store = store;
  }

  static hash(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /** Creates a session for the user in an organization; returns the raw token (shown to the client once). */
  async create(userId, orgId, { ttlSeconds = this._ttlSeconds } = {}) {
    const token = SessionService.PREFIX + crypto.randomBytes(32).toString('base64url');
    await this._store.insertSession({
      id: SessionService.hash(token),
      userId,
      orgId,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000)
    });
    return { token, expiresInSeconds: ttlSeconds };
  }

  /** Returns the signed-in principal for a live session, or null. */
  async verify(token) {
    if (!token || typeof token !== 'string' || !token.startsWith(SessionService.PREFIX) || token.length > 200) {
      return null;
    }
    const row = await this._store.findLiveSession(SessionService.hash(token));
    if (!row) return null;
    return {
      id: row.userId,
      email: row.email,
      name: row.name,
      avatar: row.avatar || null,
      role: row.role === 'admin' ? 'admin' : 'member',
      orgId: row.orgId
    };
  }

  async revoke(token) {
    if (!token || typeof token !== 'string') return;
    await this._store.deleteSession(SessionService.hash(token));
  }

  async revokeAllForUser(userId) {
    await this._store.deleteSessionsForUser(userId);
  }
}
