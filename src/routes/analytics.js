/**
 * Analytics routes — trend extraction and dashboard data.
 */
const express = require('express');
const supabase = require('../db/client');
const { runTrendExtraction, getLatestTrends } = require('../services/analytics');
const { runReEngagementCampaign } = require('../services/reengagement');

const router = express.Router();

// GET /api/analytics/trends — get the latest trend report
router.get('/trends', async (req, res) => {
  const trends = await getLatestTrends();
  if (!trends) return res.status(404).json({ error: 'No trend data available yet' });
  res.json(trends);
});

// POST /api/analytics/trends/run — manually trigger trend extraction
router.post('/trends/run', async (req, res) => {
  try {
    const trends = await runTrendExtraction();
    res.json({ message: 'Trend extraction complete', trends });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/analytics/dashboard — high-level booking stats
router.get('/dashboard', async (req, res) => {
  const now = new Date();
  const thirtyDaysAgo = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [bookingsRes, noShowRes, revenueRes, newCustomersRes] = await Promise.all([
    supabase
      .from('bookings')
      .select('status', { count: 'exact', head: false })
      .gte('scheduled_at', thirtyDaysAgo),
    supabase
      .from('bookings')
      .select('id', { count: 'exact' })
      .eq('status', 'no_show')
      .gte('scheduled_at', thirtyDaysAgo),
    supabase
      .from('bookings')
      .select('id', { count: 'exact' })
      .eq('status', 'completed')
      .gte('scheduled_at', thirtyDaysAgo),
    supabase
      .from('customers')
      .select('id', { count: 'exact' })
      .gte('created_at', thirtyDaysAgo),
  ]);

  const bookings = bookingsRes.data || [];
  const statusCounts = bookings.reduce((acc, b) => {
    acc[b.status] = (acc[b.status] || 0) + 1;
    return acc;
  }, {});

  res.json({
    period: '30 days',
    totalBookings: bookings.length,
    byStatus: statusCounts,
    noShows: noShowRes.count || 0,
    completed: revenueRes.count || 0,
    newCustomers: newCustomersRes.count || 0,
    noShowRate:
      bookings.length > 0
        ? ((noShowRes.count || 0) / bookings.length * 100).toFixed(1) + '%'
        : '0%',
  });
});

// POST /api/analytics/re-engagement — manually trigger re-engagement campaign
router.post('/re-engagement', async (req, res) => {
  const days = parseInt(req.query.days, 10) || 60;
  try {
    await runReEngagementCampaign(days);
    res.json({ message: `Re-engagement campaign triggered for customers inactive ${days}+ days` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
