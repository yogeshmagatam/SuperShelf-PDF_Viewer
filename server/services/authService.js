import crypto from 'crypto';
import { Email } from '../domain/email.js';
import { PasswordHasher } from './passwordHasher.js';

export class AuthService {
  constructor({ db, tokenManager, googleAuthVerifier }) {
    if (!db) throw new Error('AuthService requires db');
    if (!tokenManager) throw new Error('AuthService requires tokenManager');
    if (!googleAuthVerifier) throw new Error('AuthService requires googleAuthVerifier');

    this._db = db;
    this._tokenManager = tokenManager;
    this._googleAuthVerifier = googleAuthVerifier;
  }

  async loginWithPassword(rawEmail, password) {
    if (!rawEmail || !password) {
      throw new Error('Please enter both email and password.');
    }

    const email = new Email(rawEmail);
    const user = this._db.getUserByEmail(email.value);

    // Fail fast if user does not exist - do not leak user existence or auto-register
    if (!user) {
      throw new Error('Invalid email or password.');
    }

    // If account was created via OAuth and has no password hash set
    if (!user.passwordHash) {
      throw new Error('This account was registered via Google Sign-In. Please sign in with Google.');
    }

    // Transparently upgrade legacy plain text passwords if found
    let isValid = false;
    if (user.passwordHash.includes(':')) {
      isValid = await PasswordHasher.verify(password, user.passwordHash);
    } else if (user.passwordHash === password) {
      isValid = true;
      user.passwordHash = await PasswordHasher.hash(password);
    }

    if (!isValid) {
      throw new Error('Invalid email or password.');
    }

    // Ensure role matches authoritative email policy
    user.role = email.resolveRole();
    this._db.saveUser(user);

    const token = this._tokenManager.createToken(user);
    return {
      success: true,
      token,
      user: this._sanitizeUser(user)
    };
  }

  async loginWithGoogle({ credential }) {
    if (!credential) {
      throw new Error('Google ID token is required');
    }

    const verified = await this._googleAuthVerifier.verifyIdToken(credential);
    const email = new Email(verified.email);
    const role = email.resolveRole();

    let user = this._db.getUserByEmail(email.value);
    if (!user) {
      user = {
        id: 'usr_g_' + (verified.googleId ? String(verified.googleId).slice(0, 10) : crypto.randomBytes(4).toString('hex')),
        name: verified.name,
        email: email.value,
        avatar: verified.avatar,
        role,
        provider: 'google',
        createdAt: new Date().toISOString()
      };
    } else {
      user.role = role;
      user.provider = user.provider || 'google';
      if (verified.avatar && !user.avatar) user.avatar = verified.avatar;
      if (verified.name && !user.name) user.name = verified.name;
    }

    this._db.saveUser(user);

    const token = this._tokenManager.createToken(user);
    return {
      success: true,
      token,
      user: this._sanitizeUser(user)
    };
  }

  _sanitizeUser(user) {
    const { passwordHash, ...sanitized } = user;
    return sanitized;
  }
}
