// controllers/tryoutController.js

const Season = require('../models/season');
const Sentry = require('@sentry/node');
const { v4: uuidv4 } = require('uuid');
const pool = require('../config/db');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const logger = require('../utils/logger');  // ← Import Pino logger

// Validate UUIDs
const uuidRegex = /^[0-9a-fA-F\-]{36}$/;

// Fee (in cents) from env, default to $15.00
const TRYOUT_FEE_CENTS = parseInt(process.env.TRYOUT_FEE_CENTS, 10) || 1500;

// Register for tryout (cash or stripe)
const registerForTryout = async (req, res) => {
  const { payment_method, age_group } = req.body;
  const user = req.user;

  // 0. Auth check
  if (!user?.id || !uuidRegex.test(user.id)) {
    return res.status(401).json({ message: 'Unauthorized.' });
  }

  // 1. Validate payment method
  const allowedPayments = ['cash', 'stripe'];
  if (!allowedPayments.includes(payment_method)) {
    return res.status(400).json({ message: 'payment_method must be "cash" or "stripe".' });
  }

  // 2. Validate age group
  const allowedAgeGroups = [
    'U13 Boys', 'U14 Boys', 'U15 Boys','U16 Boys','U17 Boys', 'U18 Boys',
    'U15 Girls','U17 Girls'
  ];
  if (!allowedAgeGroups.includes(age_group)) {
    return res.status(400).json({ message: `age_group must be one of: ${allowedAgeGroups.join(', ')}.` });
  }

  // 3. Fetch active + registration-open season
  let season;
  try {
    const { rows } = await pool.query(
      `SELECT id
        FROM seasons
        WHERE is_active = true
          AND is_registration_open = true
        LIMIT 1`
    );
    if (!rows[0] || !uuidRegex.test(rows[0].id)) {
      return res.status(403).json({ message: 'Tryout registration is closed.' });
    }
    season = rows[0];
  } catch (err) {
    logger.error({ err, userId: user.id }, 'Error fetching active/open season for user');
    Sentry.captureException(err);
    return res.status(500).json({ message: 'Server error fetching season.' });
  }


  // ── Cash flow ─────────────────────────────────────────────
  if (payment_method === 'cash') {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Prevent duplicate
      const { rows: dup } = await client.query(
        `SELECT id FROM tryouts WHERE user_id=$1 AND season_id=$2 FOR UPDATE`,
        [user.id, season.id]
      );
      if (dup.length) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'Already registered.' });
      }

      // Compute next number
      const { rows: maxRows } = await client.query(
        `SELECT tryout_number FROM tryouts WHERE season_id=$1 ORDER BY tryout_number DESC LIMIT 1 FOR UPDATE`,
        [season.id]
      );
      const nextNumber = (maxRows[0]?.tryout_number || 0) + 1;

      // Insert
      const tryoutId = uuidv4();
      const { rows: ins } = await client.query(
        `INSERT INTO tryouts
          (id,user_id,season_id,tryout_number,payment_method,payment_status,attended,result,age_group,created_at)
         VALUES ($1,$2,$3,$4,'cash','pending',false,NULL,$5,NOW())
         RETURNING id,tryout_number,payment_status`,
        [tryoutId, user.id, season.id, nextNumber, age_group]
      );

      await client.query('COMMIT');
      logger.info({ tryout: ins[0], userId: user.id }, 'Cash registration successful');
      return res.status(201).json({
        message: 'Registered – please bring cash.',
        tryout: ins[0],
      });
    } catch (err) {
      await client.query('ROLLBACK');
      if (err.code === '23505') {
        return res.status(409).json({ message: 'You have already registered for this season.' });
      }
      logger.error({ err, userId: user.id }, 'Cash registration error');
      Sentry.captureException(err);
      return res.status(500).json({ message: 'Server error during registration.' });
    } finally {
      client.release();
    }
  }

  // ── Stripe flow ───────────────────────────────────────────
  try {
    const { rows: dup } = await pool.query(
      `SELECT id FROM tryouts WHERE user_id=$1 AND season_id=$2`,
      [user.id, season.id]
    );
    if (dup.length) {
      return res.status(400).json({ message: 'Already registered.' });
    }

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      mode: 'payment',
      line_items: [{
        price_data: {
          currency: 'cad',
          product_data: { name: 'Try-out Registration Fee' },
          unit_amount: TRYOUT_FEE_CENTS,
        },
        quantity: 1,
      }],
      client_reference_id: `${user.id}|${season.id}|${encodeURIComponent(age_group)}`,
      success_url: `${process.env.FRONTEND_URL}/dashboard?status=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.FRONTEND_URL}/tryout-register?canceled=true`,
    });

    logger.info({ sessionId: session.id, userId: user.id }, 'Stripe checkout session created');
    return res.status(200).json({ url: session.url });
  } catch (err) {
    logger.error({ err, userId: user.id }, 'Stripe session error');
    Sentry.captureException(err);
    return res.status(500).json({ message: 'Failed to initiate payment.' });
  }
};

// ─── Fetch the logged-in user’s tryout for the *active* season ──────────────
const getMyTryout = async (req, res) => {
  const user = req.user;
  if (!user?.id) {
    return res.status(401).json({ message: 'Unauthorized.' });
  }

  try {
    const season = await Season.getActiveSeason();
    if (!season || !season.id) {
      return res.status(200).json({
        hasRegistered: false,
        message: 'No active season—check back later.',
      });
    }

    const { rows } = await pool.query(
      `SELECT
         t.tryout_number,
         t.payment_method,
         t.payment_status,
         t.attended,
         t.result,
         t.created_at,
         s.name AS season_name
       FROM tryouts t
       JOIN seasons s ON t.season_id = s.id
       WHERE t.user_id = $1
         AND t.season_id = $2`,
      [user.id, season.id]
    );

    if (rows.length === 0) {
      return res.status(200).json({
        hasRegistered: false,
        message: 'You have not registered for the current season yet.',
      });
    }

    const t = rows[0];
    const resp = {
      hasRegistered: true,
      season: t.season_name,
      payment_method: t.payment_method,
      payment_status: t.payment_status,
      tryout_number: t.tryout_number,
      attended: t.attended,
      result: t.result || 'pending',
      registered_at: t.created_at,
    };
    if (t.result === 'selected') {
      resp.teamsnap_link = 'https://teamsnap.com/your-team-link';
    }

    logger.info({ userId: user.id, tryout: resp }, 'Fetched user tryout');
    return res.status(200).json(resp);
  } catch (err) {
    logger.error({ err, userId: user.id }, 'Error fetching tryout for user');
    Sentry.captureException(err);
    return res.status(500).json({ message: 'Server error fetching your tryout.' });
  }
};

module.exports = {
  registerForTryout,
  getMyTryout,
};
