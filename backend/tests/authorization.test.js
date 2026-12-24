const request = require('supertest');
const app = require('../app');
const pool = require('../config/db');

afterAll(() => pool.end());

async function login(email, password) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res.body.token;
}

describe('admin-only route authorization', () => {
  it('allows an admin to reach an admin-only route', async () => {
    const token = await login('admin@example.com', 'AdminPass123!');
    const res = await request(app)
      .get('/api/seasons/all')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('blocks a logged-in non-admin user from an admin-only route', async () => {
    const token = await login('player@example.com', 'PlayerPass123!');
    const res = await request(app)
      .get('/api/seasons/all')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/admin access only/i);
  });

  it('blocks a request with no token at all', async () => {
    const res = await request(app).get('/api/seasons/all');
    expect(res.status).toBe(401);
  });

  it('blocks a request with a garbage token', async () => {
    const res = await request(app)
      .get('/api/seasons/all')
      .set('Authorization', 'Bearer not.a.real.token');

    expect(res.status).toBe(401);
  });
});
