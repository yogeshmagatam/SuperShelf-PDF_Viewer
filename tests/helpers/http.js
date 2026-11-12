import request from 'supertest';

/**
 * Sends one request to the Express app through Supertest (no port needed).
 * `token` becomes a Bearer header; `cookie` a Cookie header; `body` is sent as JSON.
 */
export function call(app, method, url, { token, cookie, body, headers = {} } = {}) {
  let req = request(app)[method.toLowerCase()](url);
  if (token) req = req.set('Authorization', `Bearer ${token}`);
  if (cookie) req = req.set('Cookie', cookie);
  for (const [name, value] of Object.entries(headers)) req = req.set(name, value);
  return body === undefined ? req : req.send(body);
}

/** Signs in with email + password and returns the response and the session cookie. */
export async function login(app, email, password) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  const setCookie = res.headers['set-cookie'] || [];
  return { res, setCookie: setCookie.join('; '), cookie: (setCookie[0] || '').split(';')[0] };
}
