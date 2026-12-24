const request = require('supertest');
const app = require('../app');
const pool = require('../config/db');
const { extractCookie } = require('./helpers');

afterAll(() => pool.end());

describe('refresh-token rotation', () => {
  const creds = { email: 'player@example.com', password: 'PlayerPass123!' };

  it('rotates the refresh token on use, and rejects reuse of the old one', async () => {
    const loginRes = await request(app).post('/api/auth/login').send(creds);
    expect(loginRes.status).toBe(200);
    const firstRefreshCookie = extractCookie(loginRes, 'refresh');
    expect(firstRefreshCookie).toBeTruthy();

    // First use of the refresh token: rotates it and issues a new access token.
    const refresh1 = await request(app)
      .post('/api/auth/refresh-token')
      .set('Cookie', firstRefreshCookie);
    expect(refresh1.status).toBe(200);
    expect(refresh1.body.token).toEqual(expect.any(String));
    const secondRefreshCookie = extractCookie(refresh1, 'refresh');
    expect(secondRefreshCookie).toBeTruthy();
    expect(secondRefreshCookie).not.toBe(firstRefreshCookie);

    // Reusing the now-stale first cookie (a stolen/replayed token) must be rejected.
    const reuse = await request(app)
      .post('/api/auth/refresh-token')
      .set('Cookie', firstRefreshCookie);
    expect(reuse.status).toBe(401);
    expect(reuse.body.message).toMatch(/reuse detected/i);

    // The legitimate holder's rotated cookie still works.
    const refresh2 = await request(app)
      .post('/api/auth/refresh-token')
      .set('Cookie', secondRefreshCookie);
    expect(refresh2.status).toBe(200);
  });

  it('rejects a refresh request with no cookie at all', async () => {
    const res = await request(app).post('/api/auth/refresh-token');
    expect(res.status).toBe(401);
  });
});
