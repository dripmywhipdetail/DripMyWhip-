/**
 * Reminder routes — manually trigger reminder processing.
 */
const express = require('express');
const { processPendingReminders, markNoShows } = require('../services/reminders');

const router = express.Router();

// POST /api/reminders/process — manually trigger reminder processing
router.post('/process', async (req, res) => {
  try {
    await processPendingReminders();
    res.json({ message: 'Reminder processing complete' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/reminders/no-shows — manually mark no-shows
router.post('/no-shows', async (req, res) => {
  try {
    await markNoShows();
    res.json({ message: 'No-show marking complete' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
