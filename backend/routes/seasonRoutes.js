const express = require('express');
const { getActiveSeason, getAllSeasons } = require('../controllers/seasonController');
const { protect, requireAdmin } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/active', getActiveSeason);
router.get('/all', protect, requireAdmin, getAllSeasons);

module.exports = router;
