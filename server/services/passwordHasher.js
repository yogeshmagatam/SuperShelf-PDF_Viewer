import crypto from 'crypto';

export class PasswordHasher {
  static KEY_LENGTH = 64;
  static SALT_LENGTH = 16;

  static async hash(plainPassword) {
    if (!plainPassword || typeof plainPassword !== 'string') {
      throw new Error('Password must be a non-empty string');
    }

    const salt = crypto.randomBytes(PasswordHasher.SALT_LENGTH).toString('hex');
    const derivedKey = await PasswordHasher._scryptAsync(plainPassword, salt);
    return `${salt}:${derivedKey.toString('hex')}`;
  }

  static async verify(plainPassword, storedHash) {
    if (!plainPassword || !storedHash || typeof storedHash !== 'string') {
      return false;
    }

    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      return false;
    }

    const [salt, expectedHashHex] = parts;
    if (!salt || !expectedHashHex) {
      return false;
    }

    const derivedKey = await PasswordHasher._scryptAsync(plainPassword, salt);
    const expectedBuffer = Buffer.from(expectedHashHex, 'hex');

    if (derivedKey.length !== expectedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(derivedKey, expectedBuffer);
  }

  static _scryptAsync(password, salt) {
    return new Promise((resolve, reject) => {
      crypto.scrypt(password, salt, PasswordHasher.KEY_LENGTH, (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(derivedKey);
      });
    });
  }
}

