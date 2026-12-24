// routes/adminRoutes.js
const express = require('express');
const { body, param, query, validationResult } = require('express-validator');
const router = express.Router();

const { protect, requireAdmin } = require('../middlewares/authMiddleware');
const pool = require('../config/db');

const {
  getTryoutsBySeason,
  updateAttendance,
  updateResult,
  sendResultEmails,
  resendSingleResult,
  deleteSeason,
} = require('../controllers/adminController');

// Middleware to run validators and return errors
const validate = (schemas) => async (req, res, next) => {
  await Promise.all(schemas.map((schema) => schema.run(req)));
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// ───────────────────────── Seasons (admin) ─────────────────────────

// DELETE /api/admin/seasons/:id
router.delete(
  '/seasons/:id',
  protect,
  requireAdmin,
  validate([param('id').isUUID().withMessage('Invalid season ID')]),
  deleteSeason
);

// GET /api/admin/seasons/:id/registration → read open/closed state
router.get(
  '/seasons/:id/registration',
  protect,
  requireAdmin,
  validate([param('id').isUUID().withMessage('Invalid season ID')]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { rows } = await pool.query(
        `SELECT id, is_active, is_registration_open
           FROM seasons
          WHERE id = $1`,
        [id]
      );
      if (!rows[0]) return res.status(404).json({ message: 'Season not found' });
      return res.json(rows[0]);
    } catch (err) {
      return res
        .status(500)
        .json({ message: 'Server error fetching registration status' });
    }
  }
);

// PATCH /api/admin/seasons/:id/registration → toggle open/closed
router.patch(
  '/seasons/:id/registration',
  protect,
  requireAdmin,
  validate([
    param('id').isUUID().withMessage('Invalid season ID'),
    body('open').isBoolean().withMessage('open must be boolean'),
  ]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { open } = req.body;
      const { rows } = await pool.query(
        `UPDATE seasons
            SET is_registration_open = $1
          WHERE id = $2
        RETURNING id, is_active, is_registration_open`,
        [open, id]
      );
      if (!rows[0]) return res.status(404).json({ message: 'Season not found' });
      return res.json({
        message: `Registration ${open ? 'opened' : 'closed'}`,
        season: rows[0],
      });
    } catch (err) {
      return res
        .status(500)
        .json({ message: 'Server error updating registration status' });
    }
  }
);

// ───────────────────────── Tryouts (admin) ─────────────────────────

// GET /api/admin/tryouts?season_id=...
router.get(
  '/tryouts',
  protect,
  requireAdmin,
  validate([query('season_id').isUUID().withMessage('Invalid season_id')]),
  getTryoutsBySeason
);

// PATCH /api/admin/tryouts/:id/attended
router.patch(
  '/tryouts/:id/attended',
  protect,
  requireAdmin,
  validate([
    param('id').isUUID().withMessage('Invalid tryout ID'),
    body('attended').isBoolean().withMessage('attended must be true or false'),
  ]),
  updateAttendance
);

// PATCH /api/admin/tryouts/:id/selection
router.patch(
  '/tryouts/:id/selection',
  protect,
  requireAdmin,
  validate([
    param('id').isUUID().withMessage('Invalid tryout ID'),
    body('result')
      .isIn(['selected', 'not_selected'])
      .withMessage('result must be "selected" or "not_selected"'),
  ]),
  updateResult
);

// POST /api/admin/tryouts/:season_id/send-results
router.post(
  '/tryouts/:season_id/send-results',
  protect,
  requireAdmin,
  validate([param('season_id').isUUID().withMessage('Invalid season ID')]),
  sendResultEmails
);

// POST /api/admin/tryouts/:id/resend-result
router.post(
  '/tryouts/:id/resend-result',
  protect,
  requireAdmin,
  validate([param('id').isUUID().withMessage('Invalid tryout ID')]),
  resendSingleResult
);

module.exports = router;
