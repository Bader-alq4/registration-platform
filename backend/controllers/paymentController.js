// controllers/paymentController.js

'use strict';

/**
 * Payment Controller
 * - Verifies Stripe webhooks and records successful tryout registrations
 * - Provides a client-side confirmation endpoint for redundancy
 */

const Stripe = require('stripe');
const Sentry = require('@sentry/node');
const { v4: uuidv4 } = require('uuid');

const pool = require('../config/db');
const logger = require('../utils/logger'); // Pino logger
const sendEmail = require('../utils/email');
const { getTryoutConfirmationEmail } = require('../utils/emailTemplates');

// ──────────────────────────────────────────────────────────────────────────────
// Environment & constants
// ──────────────────────────────────────────────────────────────────────────────

const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

// Fail-fast if webhook secret is missing
const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;
if (!endpointSecret) {
  throw new Error('❌ Missing env var: STRIPE_WEBHOOK_SECRET');
}

// Amount guard: defaults to $15.00 CAD if not provided
const TRYOUT_FEE_CENTS =
  Number.parseInt(process.env.TRYOUT_FEE_CENTS, 10) || 1500;

const ADMIN_NOTICES_EMAIL = process.env.ADMIN_NOTICES_EMAIL || '';

const UUID_REGEX = /^[0-9a-fA-F-]{36}$/;

// ──────────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────────

/**
 * HTML escape to prevent accidental HTML injection in emails
 * @param {string} str
 * @returns {string}
 */
const escapeHtml = (str) =>
  String(str).replace(/[&<>"']/g, (s) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[s]);

/**
 * (Legacy helper, not used by the main flow anymore)
 * Tracks processed Stripe event IDs to prevent replays
 * Creates table if not exists (safe in Postgres)
 * @param {string} eventId
 * @returns {Promise<boolean>} true if already processed
 */
async function rememberEventAndCheckReplayed(eventId) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS stripe_events (
      id TEXT PRIMARY KEY,
      received_at TIMESTAMP DEFAULT NOW()
    );
  `);

  const { rowCount } = await pool.query(
    'INSERT INTO stripe_events (id) VALUES ($1) ON CONFLICT DO NOTHING',
    [eventId],
  );

  return rowCount === 0; // true => already processed
}

// ──────────────────────────────────────────────────────────────────────────────
// 1) createCheckoutSession (intentionally blocked; use tryoutController)
// ──────────────────────────────────────────────────────────────────────────────

exports.createCheckoutSession = async (req, res) => {
  return res
    .status(400)
    .json({ message: 'Use POST /api/tryouts/register to initiate Stripe payment.' });
};

// ──────────────────────────────────────────────────────────────────────────────
/**
 * 2) handleStripeWebhook
 * - Verifies signature
 * - Validates payload (paid, currency/amount, reference)
 * - Idempotently inserts tryout in a transaction
 * - Sends confirmation email (best-effort)
 */
// ──────────────────────────────────────────────────────────────────────────────
exports.handleStripeWebhook = async (req, res) => {
  logger.info('🔔 Stripe webhook received');

  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      endpointSecret,
    );
    logger.info({ id: event.id, type: event.type }, '🔔 Stripe event verified');
  } catch (err) {
    logger.error({ message: err.message }, 'Webhook signature verification failed');
    Sentry.captureException(err);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Idempotency guard: claim the event
  const eventId = event.id;
  const eventType = event.type;

  try {
    const claimRes = await pool.query(
      `INSERT INTO webhook_events (event_id, event_type)
       VALUES ($1,$2)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING event_id`,
      [eventId, eventType],
    );

    if (claimRes.rowCount === 0) {
      // already seen; check if we finished it before
      const prev = await pool.query(
        `SELECT processed_at FROM webhook_events WHERE event_id=$1`,
        [eventId],
      );

      if (prev.rows[0]?.processed_at) {
        logger.info({ eventId }, 'Duplicate delivery after completion; ack');
        return res.json({ received: true });
      }
      logger.warn({ eventId }, 'Reprocessing claimed-but-unfinished event');
    }
  } catch (e) {
    logger.error({ err: e }, 'Error claiming webhook event');
    Sentry.captureException(e);
    // If we can’t claim, respond 500 so Stripe retries
    return res.status(500).json({ received: false });
  }

  // ── Handle event types ──────────────────────────────────────────────────────
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;

    // Ensure Stripe says it's paid
    if ((session.payment_status || '').toLowerCase() !== 'paid') {
      logger.warn({ eventId, session: session.id }, 'Session not paid; permanent ignore');
      await pool.query(
        `UPDATE webhook_events SET processed_at=now(), notes='not paid' WHERE event_id=$1`,
        [eventId],
      );
      return res.json({ received: true });
    }

    const ref = session.client_reference_id;

    // Validate client_reference_id format: userId|seasonId|age_group
    if (!ref || !ref.includes('|')) {
      logger.warn({ ref }, 'Malformed client_reference_id');
      await pool.query(
        `UPDATE webhook_events SET processed_at=now(), notes='bad_ref' WHERE event_id=$1`,
        [eventId],
      );
      return res.json({ received: true });
    }

    const [userId, seasonId, rawAgeGroup] = ref.split('|');
    const age_group = decodeURIComponent(rawAgeGroup || '');

    // Validate userId and seasonId are UUIDs
    if (!UUID_REGEX.test(userId) || !UUID_REGEX.test(seasonId)) {
      logger.warn('Invalid userId or seasonId in client_reference_id', { ref });
      await pool.query(
        `UPDATE webhook_events SET processed_at=now(), notes='bad_ids' WHERE event_id=$1`,
        [eventId],
      );
      return res.json({ received: true });
    }

    // ✅ Price & currency guard — prevents marking incorrect payments as paid
    const currency = (session.currency || '').toLowerCase();
    const amount = Number(session.amount_total);
    if (currency !== 'cad' || amount !== TRYOUT_FEE_CENTS) {
      logger.warn(
        { currency, amount, expected: TRYOUT_FEE_CENTS, session: session.id },
        'Unexpected Stripe amount or currency; ignoring',
      );
      await pool.query(
        `UPDATE webhook_events SET processed_at=now(), notes='unexpected_amount' WHERE event_id=$1`,
        [eventId],
      );
      return res.json({ received: true }); // acknowledge but do not insert
    }

    // Ensure user/season exist in DB
    const { rowCount: userExists } = await pool.query(
      'SELECT 1 FROM users WHERE id = $1',
      [userId],
    );
    if (!userExists) {
      logger.warn({ userId, session: session.id }, 'Webhook user_id not found in this DB; ignoring');
      await pool.query(
        `UPDATE webhook_events SET processed_at=now(), notes='not_found_user' WHERE event_id=$1`,
        [eventId],
      );
      return res.json({ received: true });
    }

    const { rowCount: seasonExists } = await pool.query(
      'SELECT 1 FROM seasons WHERE id = $1',
      [seasonId],
    );
    if (!seasonExists) {
      logger.warn({ seasonId, session: session.id }, 'Webhook season_id not found in this DB; ignoring');
      await pool.query(
        `UPDATE webhook_events SET processed_at=now(), notes='not_found_season' WHERE event_id=$1`,
        [eventId],
      );
      return res.json({ received: true });
    }

    // Insert tryout idempotently
    try {
      // Prevent duplicates quickly (app-level)
      const { rows: existingRows } = await pool.query(
        `SELECT id FROM tryouts WHERE user_id = $1 AND season_id = $2`,
        [userId, seasonId],
      );
      if (existingRows.length > 0) {
        logger.warn(
          { tryoutId: existingRows[0].id, userId, seasonId },
          'Webhook: user already registered for season',
        );
        await pool.query(
          `UPDATE webhook_events SET processed_at=now(), notes='dup user/season' WHERE event_id=$1`,
          [eventId],
        );
        return res.json({ received: true });
      }

      // Transaction: compute next tryout number and insert
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        // Lock current max tryout number for this season to safely assign next one
        const maxRes = await client.query(
          `SELECT tryout_number
           FROM tryouts
           WHERE season_id = $1
           ORDER BY tryout_number DESC
           LIMIT 1
           FOR UPDATE`,
          [seasonId],
        );

        const maxNum = maxRes.rows.length ? maxRes.rows[0].tryout_number : 0;
        const nextNumber = maxNum + 1;

        const tryoutId = uuidv4();
        await client.query(
          `INSERT INTO tryouts
           (id, user_id, season_id, tryout_number, payment_method, payment_status, attended, result, age_group, stripe_payment_intent, created_at)
           VALUES ($1, $2, $3, $4, 'stripe', 'paid', false, NULL, $5, $6, NOW())`,
          [tryoutId, userId, seasonId, nextNumber, age_group, session.payment_intent],
        );

        // Mark event processed only after successful write
        await client.query(
          `UPDATE webhook_events
           SET processed_at = now(), notes = $2
           WHERE event_id = $1`,
          [eventId, `session ${session.id} / pi ${session.payment_intent}`],
        );

        await client.query('COMMIT');
        logger.info({ tryoutId, userId, seasonId, nextNumber }, 'Tryout inserted as paid (Stripe)');

        // Send confirmation email (best-effort)
        try {
          const { rows: userRows } = await pool.query(
            `SELECT first_name, email FROM users WHERE id = $1`,
            [userId],
          );
          const user = userRows[0];
          if (user) {
            const { subject, html } = getTryoutConfirmationEmail(
              escapeHtml(user.first_name),
              'stripe',
              nextNumber,
            );
            await sendEmail(user.email, subject, html);
            logger.info({ email: user.email }, 'Confirmation email sent');
          }
        } catch (mailErr) {
          logger.warn({ err: mailErr }, 'Email send failed after Stripe payment');
          Sentry.captureException(mailErr);
        }
      } catch (dbErr) {
        await pool.query('ROLLBACK').catch(() => {});
        // NEW: classify transient vs permanent so Stripe can retry if needed
        const transientCodes = new Set(['40001', '55P03', '57P01', '53300', '08006']);
        const transient =
          transientCodes.has(dbErr.code) ||
          /timeout|ECONNRESET|connection/i.test(dbErr.message || '');

        if (dbErr.code === '23505') {
          // Could be our UNIQUE(stripe_payment_intent) or user/season
          logger.info({ userId, seasonId }, 'Unique constraint hit; treat as duplicate');
          await pool.query(
            `UPDATE webhook_events SET processed_at=now(), notes='unique dup' WHERE event_id=$1`,
            [eventId],
          );
          return res.json({ received: true });
        }

        logger.error({ err: dbErr }, 'DB error inserting tryout (Stripe)');
        Sentry.captureException(dbErr);

        // Transient -> 500 so Stripe retries; permanent -> 200 to stop retries
        return transient
          ? res.status(500).json({ received: false })
          : res.json({ received: true });
      } finally {
        // Ensure client is always released
        try {
          // only release if we actually acquired a dedicated client
          // (pool.query above doesn’t require release)
          // eslint-disable-next-line no-unsafe-finally
          const client = await pool.connect();
          client.release();
        } catch {
          // ignore
        }
      }
    } catch (err) {
      logger.error({ err }, 'Error processing webhook');
      Sentry.captureException(err);
      return res.status(500).json({ received: false }); // transient by default; Stripe will retry
    }
  } else if (event.type === 'payment_intent.payment_failed') {
    const pi = event.data.object;
    logger.warn({ id: pi.id, hook: 'pi_failed' }, 'Payment failed');

    if (ADMIN_NOTICES_EMAIL) {
      try {
        await sendEmail(
          ADMIN_NOTICES_EMAIL,
          'Payment failed',
          `<p>PaymentIntent ${pi.id} failed.</p>`,
        );
      } catch (e) {
        Sentry.captureException(e);
      }
    }
  } else {
    logger.info({ type: event.type }, 'Unhandled Stripe event type');
  }

  // Acknowledge receipt of any event
  return res.json({ received: true });
};

// ──────────────────────────────────────────────────────────────────────────────
/**
 * 3) confirmCheckout
 * - Client-side confirmation endpoint (safe to call after redirect)
 * - Attempts to insert tryout if webhook hasn’t processed yet
 */
// ──────────────────────────────────────────────────────────────────────────────
exports.confirmCheckout = async (req, res) => {
  try {
    const sessionId = req.query.session_id;
    if (!sessionId) {
      return res.status(400).json({ recorded: false, message: 'session_id required' });
    }

    // 1) Fetch session from Stripe
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (!session || session.payment_status !== 'paid') {
      return res.json({ recorded: false, reason: 'not_paid' });
    }

    // 2) Parse and validate ref
    const ref = session.client_reference_id || '';
    if (!ref.includes('|')) return res.json({ recorded: false, reason: 'bad_ref' });

    const [userId, seasonId, rawAgeGroup] = ref.split('|');
    const age_group = decodeURIComponent(rawAgeGroup || '');

    if (!UUID_REGEX.test(userId) || !UUID_REGEX.test(seasonId)) {
      return res.json({ recorded: false, reason: 'bad_ids' });
    }

    // Optional: ensure logged-in user matches ref
    if (req.user?.id && req.user.id !== userId) {
      return res.status(403).json({ recorded: false, reason: 'user_mismatch' });
    }

    // 3) Amount/currency guard (same as webhook)
    const currency = (session.currency || '').toLowerCase();
    const amount = Number(session.amount_total);
    if (currency !== 'cad' || amount !== TRYOUT_FEE_CENTS) {
      return res.json({ recorded: false, reason: 'unexpected_amount' });
    }

    // 4) Ensure user/season exist
    const userExists = (await pool.query('SELECT 1 FROM users WHERE id=$1', [userId])).rowCount;
    const seasonExists = (await pool.query('SELECT 1 FROM seasons WHERE id=$1', [seasonId])).rowCount;
    if (!userExists || !seasonExists) {
      return res.json({ recorded: false, reason: 'not_found' });
    }

    // 5) If already registered, done (webhook beat us)
    const existing = await pool.query(
      'SELECT id, tryout_number FROM tryouts WHERE user_id=$1 AND season_id=$2',
      [userId, seasonId],
    );
    if (existing.rows.length) {
      return res.json({
        recorded: true,
        tryoutId: existing.rows[0].id,
        tryoutNumber: existing.rows[0].tryout_number,
      });
    }

    // 6) Insert (same logic as webhook, idempotent with UNIQUE(user_id,season_id))
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const maxRes = await client.query(
        `SELECT tryout_number
         FROM tryouts
         WHERE season_id=$1
         ORDER BY tryout_number DESC
         LIMIT 1
         FOR UPDATE`,
        [seasonId],
      );

      const nextNumber = (maxRes.rows[0]?.tryout_number || 0) + 1;

      const tryoutId = uuidv4();
      await client.query(
        `INSERT INTO tryouts
         (id, user_id, season_id, tryout_number, payment_method, payment_status, attended, result, age_group, stripe_payment_intent, created_at)
         VALUES ($1,$2,$3,$4,'stripe','paid',false,NULL,$5,$6,NOW())`,
        [tryoutId, userId, seasonId, nextNumber, age_group, session.payment_intent],
      );

      await client.query('COMMIT');
      logger.info({ tryoutId, userId, seasonId, nextNumber }, 'Tryout inserted via confirm()');

      return res.json({ recorded: true, tryoutId, tryoutNumber: nextNumber });
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      if (e && e.code === '23505') {
        // webhook won the race
        return res.json({ recorded: true });
      }
      Sentry.captureException(e);
      return res.status(500).json({ recorded: false });
    } finally {
      try {
        client.release();
      } catch {
        // ignore
      }
    }
  } catch (err) {
    Sentry.captureException(err);
    return res.status(500).json({ recorded: false });
  }
};
