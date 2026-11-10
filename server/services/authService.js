import crypto from 'crypto';
import { Email } from '../domain/email.js';
import { PasswordHasher } from './passwordHasher.js';

export const ROLES = Object.freeze(['admin', 'user']);

const INVALID_CREDENTIALS = 'Invalid email or password.';

export class AuthService {
  /**
   * @param {object} deps
   * @param {object} deps.db
   * @param {import('./sessionService.js').SessionService} deps.sessions
   * @param {object} deps.googleAuthVerifier
   * @param {string[]} [deps.allowedSignupDomains] Google users from these domains may self-register.
   */
  constructor({ db, sessions, googleAuthVerifier, allowedSignupDomains = [] }) {
    if (!db) throw new Error('AuthService requires db');
    if (!sessions) throw new Error('AuthService requires sessions');
    if (!googleAuthVerifier) throw new Error('AuthService requires googleAuthVerifier');

    this._db = db;
    this._sessions = sessions;
    this._googleAuthVerifier = googleAuthVerifier;
    this._allowedSignupDomains = allowedSignupDomains.map(d => d.toLowerCase());
  }

  async loginWithPassword(rawEmail, password, { remember = true } = {}) {
    if (!rawEmail || !password || typeof password !== 'string') {
      throw new Error('Please enter both email and password.');
    }

    let email;
    try {
      email = new Email(rawEmail);
    } catch {
      throw new Error(INVALID_CREDENTIALS);
    }

    const user = this._db.getUserByEmail(email.value);
    if (!user || user.disabled || !user.passwordHash || !user.passwordHash.includes(':')) {
      // Spend the same time as a real check so response time does not reveal which emails exist.
      await PasswordHasher.verify(password, DUMMY_HASH);
      throw new Error(INVALID_CREDENTIALS);
    }

    const isValid = await PasswordHasher.verify(password, user.passwordHash);
    if (!isValid) {
      throw new Error(INVALID_CREDENTIALS);
    }

    return this._startSession(user, remember);
  }

  async loginWithGoogle({ credential, remember = true }) {
    if (!credential) {
      throw new Error('Google ID token is required');
    }

    const verified = await this._googleAuthVerifier.verifyIdToken(credential);
    const email = new Email(verified.email);

    let user = this._db.getUserByEmail(email.value);
    if (!user) {
      if (!this._allowedSignupDomains.includes(email.domain)) {
        throw new Error('No SuperShelf account exists for this Google account. Ask an administrator for access.');
      }
      user = {
        id: 'usr_' + crypto.randomBytes(8).toString('hex'),
        name: verified.name,
        email: email.value,
        avatar: verified.avatar,
        role: 'user',
        provider: 'google',
        createdAt: new Date().toISOString()
      };
    } else {
      if (user.disabled) {
        throw new Error('This account has been disabled.');
      }
      user.provider = user.provider || 'google';
      if (verified.avatar && !user.avatar) user.avatar = verified.avatar;
      if (verified.name && !user.name) user.name = verified.name;
    }

    this._db.saveUser(user);
    return this._startSession(user, remember);
  }

  logout(token) {
    this._sessions.revoke(token);
  }

  _startSession(user, remember) {
    // Without "remember me" the session is short-lived (12 hours) and the cookie is browser-session only.
    const ttlSeconds = remember ? undefined : 12 * 3600;
    const { token, expiresInSeconds } = this._sessions.create(user, ttlSeconds ? { ttlSeconds } : undefined);
    return {
      token,
      expiresInSeconds,
      persistent: Boolean(remember),
      user: AuthService.sanitizeUser(user)
    };
  }

  static sanitizeUser(user) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: ROLES.includes(user.role) ? user.role : 'user',
      avatar: user.avatar || null
    };
  }
}

// A valid salt:hash pair of a random value, used only to equalise timing for unknown users.
const DUMMY_HASH = `${'0'.repeat(32)}:${'0'.repeat(128)}`;
