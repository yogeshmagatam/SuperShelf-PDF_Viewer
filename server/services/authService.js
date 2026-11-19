import { Email } from '../domain/email.js';
import { PasswordHasher } from './passwordHasher.js';
import * as usersRepo from '../repos/users.js';
import * as orgsRepo from '../repos/orgs.js';

const INVALID_CREDENTIALS = 'Invalid email or password.';

// A valid salt:hash pair of nothing, used only to equalise timing for unknown users.
const DUMMY_HASH = `${'0'.repeat(32)}:${'0'.repeat(128)}`;

export class AuthService {
  /**
   * @param {object} deps
   * @param {import('./sessionService.js').SessionService} deps.sessions
   * @param {object} [deps.users] User persistence (defaults to the Postgres repository).
   * @param {object} [deps.orgs] Organization persistence (defaults to the Postgres repository).
   */
  constructor({ sessions, users = usersRepo, orgs = orgsRepo }) {
    if (!sessions) throw new Error('AuthService requires sessions');
    this._sessions = sessions;
    this._users = users;
    this._orgs = orgs;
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

    const user = await this._users.getUserByEmail(email.value);
    if (!user || user.disabled || !user.passwordHash || !user.passwordHash.includes(':')) {
      // Spend the same time as a real check so response time does not reveal which emails exist.
      await PasswordHasher.verify(password, DUMMY_HASH);
      throw new Error(INVALID_CREDENTIALS);
    }

    if (!(await PasswordHasher.verify(password, user.passwordHash))) {
      throw new Error(INVALID_CREDENTIALS);
    }

    return this._startSession(user, remember);
  }

  async logout(token) {
    await this._sessions.revoke(token);
  }

  async _startSession(user, remember) {
    const [membership] = await this._orgs.listMembershipsForUser(user.id);
    if (!membership) {
      throw new Error('Your account is not a member of any organization. Ask an administrator for access.');
    }
    // Without "remember me" the session is short-lived (12 hours) and the cookie is browser-session only.
    const opts = remember ? undefined : { ttlSeconds: 12 * 3600 };
    const { token, expiresInSeconds } = await this._sessions.create(user.id, membership.orgId, opts);
    return {
      token,
      expiresInSeconds,
      persistent: Boolean(remember),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        avatar: user.avatar || null,
        role: membership.role === 'admin' ? 'admin' : 'member',
        orgId: membership.orgId,
        orgName: membership.orgName
      }
    };
  }
}
