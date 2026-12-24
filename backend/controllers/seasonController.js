const Season = require('../models/season');
const Sentry = require('@sentry/node');
const logger = require('../utils/logger'); // ← Add Pino logger

const getActiveSeason = async (req, res) => {
  try {
    const season = await Season.getActiveSeason();
    if (!season) {
      logger.info({ event: 'season.not_found' }, 'No active season found');
      return res.status(404).json({ message: 'No active season found' });
    }
    logger.info({ event: 'season.active_found', seasonId: season.id }, 'Active season fetched');
    res.set('Cache-Control', 'public, max-age=60');
    return res.status(200).json(season);
  } catch (err) {
    logger.error(err, 'Error fetching active season');
    Sentry.captureException(err);
    return res.status(500).json({ message: 'Failed to fetch active season' });
  }
};

const getAllSeasons = async (req, res) => {
  try {
    const seasons = await Season.getAllSeasons();
    logger.info({ event: 'season.list_fetched', count: seasons.length }, 'All seasons fetched');
    return res.status(200).json(seasons);
  } catch (err) {
    logger.error(err, 'Error fetching all seasons');
    Sentry.captureException(err);
    return res.status(500).json({ message: 'Failed to fetch seasons' });
  }
};

const createSeason = async (req, res) => {
  const { name } = req.body;
  try {
    const newSeason = await Season.create({ name });
    logger.info(
      { event: 'season.created', seasonId: newSeason.id },
      'New season created by admin'
    );
    return res.status(201).json(newSeason);
  } catch (err) {
    logger.error(
      err,
      { event: 'season.create.error' },
      'Error creating new season'
    );
    Sentry.captureException(err);
    return res.status(500).json({ message: 'Failed to create season' });
  }
};


module.exports = {
  getActiveSeason,
  getAllSeasons,
  createSeason
};
