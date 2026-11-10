// Shared, configured service instances for the HTTP layer.
import { config } from '../config.js';
import { SessionService } from './sessionService.js';
import { GoogleAuthVerifier } from './googleAuthVerifier.js';
import { AuthService } from './authService.js';

export const sessions = new SessionService({ ttlSeconds: config.sessionTtlSeconds });
export const googleAuthVerifier = new GoogleAuthVerifier(config.googleClientId);
export const authService = new AuthService({
  sessions,
  googleAuthVerifier,
  allowedSignupDomains: config.allowedSignupDomains
});
