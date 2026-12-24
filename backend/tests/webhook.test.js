const request = require('supertest');
const Stripe = require('stripe');
const app = require('../app');
const pool = require('../config/db');

const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

afterAll(() => pool.end());

describe('Stripe webhook signature verification', () => {
  it('rejects a request with a forged/garbage signature', async () => {
    const res = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', 't=1,v1=not_a_real_signature')
      .send(JSON.stringify({ id: 'evt_fake', type: 'checkout.session.completed' }));

    expect(res.status).toBe(400);
  });

  it('accepts a correctly-signed event and records the paid tryout', async () => {
    const { rows: userRows } = await pool.query(
      "SELECT id FROM users WHERE email = 'admin@example.com'"
    );
    const { rows: seasonRows } = await pool.query(
      'SELECT id FROM seasons WHERE is_active = true LIMIT 1'
    );
    const userId = userRows[0].id;
    const seasonId = seasonRows[0].id;

    const payload = JSON.stringify({
      id: `evt_test_${Date.now()}`,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_fixture',
          payment_status: 'paid',
          client_reference_id: `${userId}|${seasonId}|${encodeURIComponent('U15 Boys')}`,
          currency: 'cad',
          amount_total: 1500,
          payment_intent: `pi_test_${Date.now()}`,
        },
      },
    });

    const signature = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: process.env.STRIPE_WEBHOOK_SECRET,
    });

    const res = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', signature)
      .send(payload);

    expect(res.status).toBe(200);

    const { rows: tryoutRows } = await pool.query(
      'SELECT payment_status, payment_method FROM tryouts WHERE user_id = $1 AND season_id = $2',
      [userId, seasonId]
    );
    expect(tryoutRows).toHaveLength(1);
    expect(tryoutRows[0].payment_status).toBe('paid');
    expect(tryoutRows[0].payment_method).toBe('stripe');
  });
});
