export class Email {
  static SUPER_ADMIN_EMAIL = 'admin@supershelf.io';
  static EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  constructor(rawEmail) {
    if (!rawEmail || typeof rawEmail !== 'string') {
      throw new Error('Invalid email format: email must be a non-empty string');
    }

    const trimmed = rawEmail.trim().toLowerCase();
    if (!Email.EMAIL_REGEX.test(trimmed)) {
      throw new Error(`Invalid email format: ${rawEmail}`);
    }

    this._value = trimmed;
    Object.freeze(this);
  }

  get value() {
    return this._value;
  }

  isAdmin() {
    return this._value === Email.SUPER_ADMIN_EMAIL;
  }

  resolveRole() {
    return this.isAdmin() ? 'admin' : 'user';
  }

  toString() {
    return this._value;
  }

  equals(other) {
    if (!other || !(other instanceof Email)) {
      return false;
    }
    return this._value === other.value;
  }
}

