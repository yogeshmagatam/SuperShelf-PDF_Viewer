// Shared, configured service instances for the HTTP layer.
import { config } from '../config.js';
import { db } from './db.js';
import { SessionService } from './sessionService.js';
import { GoogleAuthVerifier } from './googleAuthVerifier.js';
import { AuthService } from './authService.js';
import { ApiKeyService } from './apiKeyService.js';

export const sessions = new SessionService({ db, ttlSeconds: config.sessionTtlSeconds });
export const googleAuthVerifier = new GoogleAuthVerifier(config.googleClientId);
export const authService = new AuthService({
  db,
  sessions,
  googleAuthVerifier,
  allowedSignupDomains: config.allowedSignupDomains
});
export const apiKeyService = new ApiKeyService(db);
