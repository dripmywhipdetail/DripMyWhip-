/**
 * Review routes — manage review requests and mark reviews as posted.
 */
const express = require('express');
const supabase = require('../db/client');
const { processReviewRequests, markReviewPosted } = require('../services/reviews');
const openaiService = require('../services/openai');

const router = express.Router();

// GET /api/reviews — list all review requests
router.get('/', async (req, res) => {
  const { data, error } = await supabase
    .from('review_requests')
    .select('*, customers(*), bookings(*)')
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// POST /api/reviews/process — manually trigger review request processing
router.post('/process', async (req, res) => {
  try {
    await processReviewRequests();
    res.json({ message: 'Review processing complete' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/reviews/:id/posted — mark a review as posted
router.post('/:id/posted', async (req, res) => {
  try {
    await markReviewPosted(req.params.id);
    res.json({ message: 'Review marked as posted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/reviews/draft — generate an AI review draft on demand
router.post('/draft', async (req, res) => {
  const { customerName, serviceType, vehicleType, customerFeedback } = req.body;

  if (!customerName || !serviceType) {
    return res.status(400).json({ error: 'customerName and serviceType are required' });
  }

  try {
    const draft = await openaiService.generateReviewDraft({
      customerName,
      serviceType,
      vehicleType: vehicleType || 'vehicle',
      customerFeedback,
    });
    res.json({ draft });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
