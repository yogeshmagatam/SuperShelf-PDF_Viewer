/**
 * Normalised, validated email address.
 * Roles are NOT derived from the email: they are stored on the user record.
 */
export class Email {
  static EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  static MAX_LENGTH = 254;

  constructor(rawEmail) {
    if (!rawEmail || typeof rawEmail !== 'string') {
      throw new Error('Invalid email format: email must be a non-empty string');
    }

    const trimmed = rawEmail.trim().toLowerCase();
    if (trimmed.length > Email.MAX_LENGTH || !Email.EMAIL_REGEX.test(trimmed)) {
      throw new Error('Invalid email format');
    }

    this._value = trimmed;
    Object.freeze(this);
  }

  get value() {
    return this._value;
  }

  get domain() {
    return this._value.slice(this._value.lastIndexOf('@') + 1);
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
