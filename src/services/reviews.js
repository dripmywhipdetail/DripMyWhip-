/**
 * Review service — request photos, generate AI review drafts, send review links.
 */
const supabase = require('../db/client');
const twilioService = require('./twilio');
const openaiService = require('./openai');

const GOOGLE_REVIEW_URL = `https://search.google.com/local/writereview?placeid=${process.env.GOOGLE_PLACE_ID}`;
const TZ = process.env.TIMEZONE || 'America/New_York';

/**
 * Trigger the post-service review flow for completed bookings.
 * Step 1 (1hr after completion): Send photo request SMS.
 * Step 2 (2hr after completion): Send AI-drafted review + Google link SMS.
 * Called by the daily review cron job.
 */
async function processReviewRequests() {
  const now = new Date();
  const oneHourAgo = new Date(now - 1 * 60 * 60 * 1000).toISOString();
  const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();
  const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();

  // Fetch completed bookings from the last 24 hours
  const { data: completedBookings, error } = await supabase
    .from('bookings')
    .select('*, customers(*), review_requests(*)')
    .eq('status', 'completed')
    .gte('completed_at', oneDayAgo);

  if (error) {
    console.error('[Reviews] Error fetching completed bookings:', error.message);
    return;
  }

  for (const booking of completedBookings) {
    await processBookingReview(booking, { oneHourAgo, twoHoursAgo });
  }
}

async function processBookingReview(booking, { oneHourAgo, twoHoursAgo }) {
  const customer = booking.customers;
  if (!customer) return;

  let reviewRequest = booking.review_requests?.[0];

  // ── Step 1: Photo request (1hr after completion) ──────────────────────────
  if (!reviewRequest && booking.completed_at <= oneHourAgo) {
    try {
      await twilioService.sendPhotoRequest({
        phone: customer.phone,
        name: customer.name,
      });

      const { data } = await supabase
        .from('review_requests')
        .insert({
          booking_id: booking.id,
          customer_id: customer.id,
          photo_requested_at: new Date().toISOString(),
        })
        .select()
        .single();

      reviewRequest = data;
      console.log(`[Reviews] Photo request sent for booking ${booking.id}`);
    } catch (err) {
      console.error(`[Reviews] Photo request failed for ${booking.id}:`, err.message);
      return;
    }
  }

  // ── Step 2: AI review draft + Google link (2hr after completion) ──────────
  if (
    reviewRequest &&
    !reviewRequest.review_sent_at &&
    booking.completed_at <= twoHoursAgo
  ) {
    try {
      const draft = await openaiService.generateReviewDraft({
        customerName: customer.name,
        serviceType: booking.service_type,
        vehicleType: customer.vehicle_type || 'vehicle',
      });

      await twilioService.sendReviewRequest({
        phone: customer.phone,
        name: customer.name,
        reviewDraft: draft,
        googleReviewUrl: GOOGLE_REVIEW_URL,
      });

      await supabase
        .from('review_requests')
        .update({ review_draft: draft, review_sent_at: new Date().toISOString() })
        .eq('id', reviewRequest.id);

      console.log(`[Reviews] Review request sent for booking ${booking.id}`);
    } catch (err) {
      console.error(`[Reviews] Review send failed for ${booking.id}:`, err.message);
    }
  }
}

/**
 * Mark a review as posted (called from webhook or manual API).
 * @param {string} reviewRequestId
 */
async function markReviewPosted(reviewRequestId) {
  await supabase
    .from('review_requests')
    .update({ review_posted: true })
    .eq('id', reviewRequestId);
}

module.exports = { processReviewRequests, markReviewPosted };
