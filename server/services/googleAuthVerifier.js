export class GoogleAuthVerifier {
  constructor(clientId = process.env.GOOGLE_CLIENT_ID) {
    this._clientId = clientId;
  }

  async verifyIdToken(idToken) {
    if (!idToken || typeof idToken !== 'string') {
      throw new Error('Google ID token is required');
    }

    // Call Google's official token verification endpoint
    const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
    const response = await fetch(url);
    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Google token validation failed: ${errText}`);
    }

    const payload = await response.json();

    // Verify audience matches configured Google Client ID if set
    if (this._clientId && payload.aud !== this._clientId) {
      throw new Error(`Google token audience mismatch: expected ${this._clientId}, received ${payload.aud}`);
    }

    // Verify email is verified by Google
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

