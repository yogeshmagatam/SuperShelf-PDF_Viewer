const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

export class GoogleAuthVerifier {
  constructor(clientId) {
    this._clientId = clientId || '';
  }

  get enabled() {
    return Boolean(this._clientId);
  }

  async verifyIdToken(idToken) {
    if (!this.enabled) {
      throw new Error('Google sign-in is not configured on this server');
    }
    if (!idToken || typeof idToken !== 'string') {
      throw new Error('Google ID token is required');
    }

    // Google's token verification endpoint checks the signature and expiry.
    const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error('Google token validation failed');
    }

    const payload = await response.json();

    // The token must have been issued to THIS application, by Google.
    if (payload.aud !== this._clientId) {
      throw new Error('Google token was not issued for this application');
    }
    if (!GOOGLE_ISSUERS.has(payload.iss)) {
      throw new Error('Google token has an unexpected issuer');
    }
    if (payload.email_verified !== 'true' && payload.email_verified !== true) {
      throw new Error('Google account email is not verified');
    }

    return {
      email: payload.email,
      name: payload.name || payload.email.split('@')[0],
      avatar: payload.picture || null,
      googleId: payload.sub
    };
  }
}
