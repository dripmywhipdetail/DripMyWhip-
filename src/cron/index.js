/**
 * Cron job scheduler — all scheduled automation tasks.
 */
const cron = require('node-cron');
const { processPendingReminders, markNoShows } = require('../services/reminders');
const { processReviewRequests } = require('../services/reviews');
const { processTranscriptsForSEO } = require('../services/seo');
const { runTrendExtraction } = require('../services/analytics');
const { runReEngagementCampaign } = require('../services/reengagement');

function startCronJobs() {
  // ── Reminders: every 30 minutes ─────────────────────────────────────────────
  cron.schedule('*/30 * * * *', async () => {
    console.log('[Cron] Running reminder processing...');
    try {
      await processPendingReminders();
      await markNoShows();
    } catch (err) {
      console.error('[Cron] Reminder processing error:', err.message);
    }
  });

  // ── Review Requests: daily at 10am ET ───────────────────────────────────────
  // Default: 14:00 UTC (EDT/UTC-4). During EST (UTC-5) this fires at 9am ET.
  // Override RE_ENGAGEMENT_CRON / REVIEW_FOLLOWUP_CRON / SEO_PUBLISH_CRON in .env
  // if you need exact local time year-round (or use a tz-aware scheduler).
  const reviewCron = process.env.REVIEW_FOLLOWUP_CRON || '0 14 * * *';
  cron.schedule(reviewCron, async () => {
    console.log('[Cron] Running review request processing...');
    try {
      await processReviewRequests();
    } catch (err) {
      console.error('[Cron] Review processing error:', err.message);
    }
  });

  // ── SEO Content: Tuesday and Thursday at 8am ET ─────────────────────────────
  // Default: 12:00 UTC (EDT/UTC-4). See note above about DST.
  const seoCron = process.env.SEO_PUBLISH_CRON || '0 12 * * 2,4';
  cron.schedule(seoCron, async () => {
    console.log('[Cron] Running SEO content processing...');
    try {
      await processTranscriptsForSEO();
    } catch (err) {
      console.error('[Cron] SEO processing error:', err.message);
    }
  });

  // ── Re-Engagement: every Monday at 9am ET ────────────────────────────────────
  // Default: 13:00 UTC (EDT/UTC-4). See note above about DST.
  const reEngagementCron = process.env.RE_ENGAGEMENT_CRON || '0 13 * * 1';
  cron.schedule(reEngagementCron, async () => {
    console.log('[Cron] Running re-engagement campaign (60+ days)...');
    try {
      await runReEngagementCampaign(60);
    } catch (err) {
      console.error('[Cron] Re-engagement error:', err.message);
    }
  });

  // ── Trend Extraction: 1st of every month at 6am ET ──────────────────────────
  cron.schedule('0 10 1 * *', async () => {
    console.log('[Cron] Running monthly trend extraction...');
    try {
      await runTrendExtraction();
    } catch (err) {
      console.error('[Cron] Trend extraction error:', err.message);
    }
  });

  console.log('[Cron] All cron jobs scheduled.');
}

module.exports = { startCronJobs };
