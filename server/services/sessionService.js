import crypto from 'crypto';

/**
 * Server-side login sessions.
 *
 * A session token is 32 random bytes handed to the browser in an httpOnly cookie.
 * Only its SHA-256 hash is stored, so a leaked database does not leak live sessions.
 * Because every request looks the session up, logout and revocation take effect
 * immediately, and the user's role is always read fresh from the database.
 */
export class SessionService {
  static PREFIX = 'sss_';

  constructor({ db, ttlSeconds }) {
    if (!db) throw new Error('SessionService requires db');
    if (!Number.isInteger(ttlSeconds) || ttlSeconds <= 0) {
      throw new Error('SessionService requires a positive integer ttlSeconds');
    }
    this._db = db;
    this._ttlSeconds = ttlSeconds;
  }

  static hash(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /** Creates a session for the user and returns the raw token (shown to the client once). */
  create(user, { ttlSeconds = this._ttlSeconds } = {}) {
    const token = SessionService.PREFIX + crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    this._db.saveSession({
      id: SessionService.hash(token),
      userId: user.id,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlSeconds * 1000).toISOString()
    });
    return { token, expiresInSeconds: ttlSeconds };
  }

  /** Returns { session, user } for a live session, or null. */
  verify(token) {
    if (!token || typeof token !== 'string' || !token.startsWith(SessionService.PREFIX)) {
      return null;
    }
    const session = this._db.getSession(SessionService.hash(token));
    if (!session || Date.parse(session.expiresAt) <= Date.now()) {
      return null;
    }
    const user = this._db.getUserById(session.userId);
    if (!user || user.disabled) {
      return null;
    }
    return { session, user };
  }

  revoke(token) {
    if (!token || typeof token !== 'string') return false;
    return this._db.deleteSession(SessionService.hash(token));
  }

  revokeAllForUser(userId) {
    return this._db.deleteSessionsForUser(userId);
  }
}
