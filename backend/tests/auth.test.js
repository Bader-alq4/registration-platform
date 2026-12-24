const request = require('supertest');

jest.mock('../utils/email');
const sendEmail = require('../utils/email');

const app = require('../app');
const pool = require('../config/db');

afterAll(() => pool.end());

const newUser = {
  first_name: 'Test',
  last_name: 'User',
  email: 'auth-test-user@example.com',
  phone_number: '5555550123',
  password: 'CorrectHorse123!',
  date_of_birth: '2010-01-01',
  emergency_contact_name: 'Parent Test',
  emergency_contact_phone: '5555550124',
  emergency_contact_relationship: 'Parent',
  emergency_contact_email: 'parent-test@example.com',
  parent_consent: true,
};

describe('register / login', () => {
  it('registers a new user and sends a verification email', async () => {
    const res = await request(app).post('/api/auth/register').send(newUser);

    expect(res.status).toBe(201);
    expect(res.body.email).toBe(newUser.email);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0]).toBe(newUser.email);
  });

  it('rejects a second registration with the same email', async () => {
    const res = await request(app).post('/api/auth/register').send(newUser);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/already in use/i);
  });

  it('blocks login before the email is verified', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email, password: newUser.password });

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/verify your email/i);
  });

  it('rejects the wrong password with a generic message (no account enumeration)', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email, password: 'WrongPassword123!' });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/invalid email or password/i);
  });

  it('verifies the account via the emailed link, then allows login', async () => {
    const html = sendEmail.mock.calls[0][2];
    const [, rawToken] = html.match(/\/api\/auth\/verify\/([a-f0-9]+)/);

    const verifyRes = await request(app).get(`/api/auth/verify/${rawToken}`);
    expect(verifyRes.status).toBe(302);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email, password: newUser.password });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.email).toBe(newUser.email);
    expect(loginRes.body.token).toEqual(expect.any(String));
    expect(loginRes.headers['set-cookie'][0]).toMatch(/^refresh=/);
  });
});
