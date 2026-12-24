// controllers/adminController.js

const Tryout = require('../models/tryout');
const { getResultEmail } = require('../utils/emailTemplates');
const sendEmail = require('../utils/email');
const pool = require('../config/db');               // ✅ Database pool for queries
const Sentry = require('@sentry/node');
const logger = require('../utils/logger');           // ← Add Pino logger

// ─── HTML-escape helper ─────────────────────────────────
const escapeHtml = str =>
  String(str).replace(/[&<>"']/g, s =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[s])
  );

// GET /api/admin/tryouts?season_id=...
exports.getTryoutsBySeason = async (req, res) => {
  const { season_id, page = '1', limit = '10' } = req.query;

  // Validate season_id is a UUID
  if (!season_id || !/^[0-9a-fA-F\-]{36}$/.test(season_id)) {
    return res.status(400).json({ message: 'Invalid or missing season_id.' });
  }

  // Validate pagination
  const pageNum  = parseInt(page, 10);
  const limitNum = parseInt(limit, 10);
  if (isNaN(pageNum) || pageNum < 1) {
    return res.status(400).json({ message: 'page must be a positive integer.' });
  }
  if (isNaN(limitNum) || limitNum < 1 || limitNum > 100) {
    return res.status(400).json({ message: 'limit must be between 1 and 100.' });
  }

  try {
    const tryouts = await Tryout.getTryoutsBySeason(season_id, pageNum, limitNum);
    logger.info({
      event: 'admin.getTryoutsBySeason',
      seasonId: season_id,
      page: pageNum,
      limit: limitNum,
      count: tryouts.length
    }, 'Fetched tryouts by season');
    return res.status(200).json(tryouts);
  } catch (err) {
    logger.error(err, {
      event: 'admin.getTryoutsBySeason.error',
      seasonId: season_id,
      page: pageNum,
      limit: limitNum
    }, 'Error fetching tryouts');
    Sentry.captureException(err);
    return res.status(500).json({ message: 'Server error fetching tryouts.' });
  }
};

exports.updateAttendance = async (req, res) => {
  const { id } = req.params;
  const { attended } = req.body;

  if (!id || !/^[0-9a-fA-F\-]{36}$/.test(id)) {
    return res.status(400).json({ message: 'Invalid or missing tryout ID.' });
  }
  if (typeof attended !== 'boolean') {
    return res.status(400).json({ message: 'attended must be true or false.' });
  }

  try {
    const result = await pool.query(
      `UPDATE tryouts SET attended = $1 WHERE id = $2 RETURNING *`,
      [attended, id]
    );
    logger.info({
      event: 'admin.updateAttendance',
      tryoutId: id,
      attended
    }, 'Attendance updated');
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Tryout not found.' });
    }
    return res.status(200).json(result.rows[0]);
      
  } catch (err) {
    logger.error(err, {
      event: 'admin.updateAttendance.error',
      tryoutId: id
    }, 'Error updating attendance');
    Sentry.captureException(err);
    return res.status(500).json({ message: 'Server error updating attendance.' });
  }
};

exports.updateResult = async (req, res) => {
  const { id } = req.params;
  const { result } = req.body;

  if (!id || !/^[0-9a-fA-F\-]{36}$/.test(id)) {
    return res.status(400).json({ message: 'Invalid tryout_id.' });
  }
  if (!result || !['selected', 'not_selected'].includes(result)) {
    return res.status(400).json({ message: 'Invalid result value.' });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE tryouts SET result = $1 WHERE id = $2 RETURNING *`,
      [result, id]
    );
    if (!rows[0]) {
      return res.status(404).json({ message: 'Tryout not found.' });
    }
    logger.info({
      event: 'admin.updateResult',
      tryoutId: id,
      result
    }, 'Updated tryout result');
    return res.status(200).json(rows[0]);
  } catch (err) {
    logger.error(err, {
      event: 'admin.updateResult.error',
      tryoutId: id
    }, 'Error updating result');
    Sentry.captureException(err);
    return res.status(500).json({ message: 'Server error updating result.' });
  }
};

exports.sendResultEmails = async (req, res) => {
  const { season_id } = req.params;

  if (!season_id || !/^[0-9a-fA-F\-]{36}$/.test(season_id)) {
    return res.status(400).json({ message: 'Invalid or missing season_id.' });
  }

  logger.info({
    event: 'admin.sendResultEmails.start',
    seasonId: season_id
  }, 'Sending result emails for season');

  try {
    const { rows: tryouts } = await pool.query(
      `SELECT t.id, t.result, u.email, u.first_name
         FROM tryouts t
         JOIN users u ON t.user_id = u.id
        WHERE t.season_id = $1`,
      [season_id]
    );

    if (tryouts.length === 0) {
      return res.status(400).json({ message: 'No tryouts found.' });
    }

    const unmarked = tryouts.filter(t => !t.result);
    if (unmarked.length) {
      return res.status(400).json({
        message: `${unmarked.length} player(s) still need results.`
      });
    }

    // NEW: send one by one, synchronously (or await in series)
    for (const t of tryouts) {
      const firstName = escapeHtml(t.first_name);
      const { subject, html } = getResultEmail(firstName, t.result);
      await sendEmail(t.email, subject, html);
    }

    logger.info({
      event: 'admin.sendResultEmails.sent',
      seasonId: season_id,
      total: tryouts.length
    }, 'Sent result emails');

    return res.status(200).json({
      status: 'success',
      details: { total: tryouts.length, sent: tryouts.length, failed: 0 },
      failedEmails: []
    });
  } catch (err) {
    logger.error(err, {
      event: 'admin.sendResultEmails.error',
      seasonId: season_id
    }, 'Error sending result emails');
    Sentry.captureException(err);
    return res.status(500).json({ message: 'Server error sending emails.' });
  }
};

exports.resendSingleResult = async (req, res) => {
  const { id } = req.params;

  if (!id || !/^[0-9a-fA-F\-]{36}$/.test(id)) {
    return res.status(400).json({ message: 'Invalid tryout ID.' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT t.result, u.first_name, u.email
         FROM tryouts t
         JOIN users u ON t.user_id = u.id
        WHERE t.id = $1`,
      [id]
    );

    const t = rows[0];
    if (!t) {
      return res.status(404).json({ message: 'Tryout not found.' });
    }
    if (!['selected', 'not_selected'].includes(t.result)) {
      return res.status(400).json({ message: 'Result not assigned yet.' });
    }

    const firstName = escapeHtml(t.first_name);
    const { subject, html } = getResultEmail(firstName, t.result);

    await sendEmail(t.email, subject, html);
    await pool.query(
      `UPDATE tryouts SET email_sent = true WHERE id = $1`,
      [id]
    );

    logger.info({
      event: 'admin.resendSingleResult.success',
      tryoutId: id
    }, 'Resent result email');

    return res.status(200).json({ message: 'Email resent successfully.' });
  } catch (err) {
    logger.error(err, {
      event: 'admin.resendSingleResult.error',
      tryoutId: id
    }, 'Error resending result email');
    Sentry.captureException(err);
    return res.status(500).json({ message: 'Server error resending email.' });
  }
};

exports.deleteSeason = async (req, res) => {
  const { id } = req.params;

  if (!id || !/^[0-9a-fA-F\-]{36}$/.test(id)) {
    return res.status(400).json({ message: 'Invalid season ID.' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT COUNT(*) FROM tryouts WHERE season_id = $1`,
      [id]
    );
    const count = parseInt(rows[0].count, 10);
    if (count > 0) {
      return res.status(400).json({
        message: 'Cannot delete season; players are registered.'
      });
    }

    await pool.query(`DELETE FROM seasons WHERE id = $1`, [id]);
    logger.info({
      event: 'admin.deleteSeason',
      seasonId: id
    }, 'Season deleted successfully');

    return res.status(200).json({ message: 'Season deleted successfully.' });
  } catch (err) {
    logger.error(err, {
      event: 'admin.deleteSeason.error',
      seasonId: id
    }, 'Error deleting season');
    Sentry.captureException(err);
    return res.status(500).json({ message: 'Server error deleting season.' });
  }
};
