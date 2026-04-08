/**
 * Twilio webhook handler — handles inbound SMS replies (YES/NO confirmations,
 * photo submissions, review confirmations).
 * Endpoint: POST /webhooks/twilio
 *
 * Configure in Twilio console: Phone Number → Messaging → Webhook URL
 */
const express = require('express');
const twilio = require('twilio');
const supabase = require('../db/client');
const reviewsService = require('../services/reviews');
const openaiService = require('../services/openai');
const twilioService = require('../services/twilio');

const router = express.Router();

router.post('/', async (req, res) => {
  // Validate Twilio signature in production
  if (process.env.NODE_ENV === 'production') {
    const valid = twilio.validateRequest(
      process.env.TWILIO_AUTH_TOKEN,
      req.headers['x-twilio-signature'],
      `${process.env.BASE_URL}/webhooks/twilio`,
      req.body
    );
    if (!valid) {
      return res.status(403).send('Forbidden');
    }
  }

  const from = req.body.From;
  const body = (req.body.Body || '').trim();
  const mediaUrl = req.body.MediaUrl0; // Attached photo

  console.log(`[Twilio Webhook] SMS from ${from}: "${body}"`);

  const twiml = new twilio.twiml.MessagingResponse();

  try {
    // Find customer by phone
    const { data: customer } = await supabase
      .from('customers')
      .select('*')
      .eq('phone', from)
      .single();

    if (!customer) {
      twiml.message('Thanks for reaching out to DripMyWhip! Reply BOOK to schedule a detail. 🚗');
      return res.type('text/xml').send(twiml.toString());
    }

    const upperBody = body.toUpperCase();

    // ── Booking confirmation (YES / NO) ──────────────────────────────────────
    if (upperBody === 'YES' || upperBody === 'CONFIRM') {
      await handleConfirmation(customer, twiml);
    } else if (upperBody === 'NO' || upperBody === 'STOP' || upperBody === 'CANCEL') {
      await handleCancellation(customer, twiml);
    }
    // ── Photo received ────────────────────────────────────────────────────────
    else if (mediaUrl) {
      await handlePhotoReceived(customer, mediaUrl, twiml);
    }
    // ── Review feedback / draft request ──────────────────────────────────────
    else if (upperBody.includes('REVIEW') || upperBody.includes('WRITE')) {
      await handleReviewRequest(customer, body, twiml);
    }
    // ── General inquiry ───────────────────────────────────────────────────────
    else {
      twiml.message(
        `Hi ${customer.name}! 👋 DripMyWhip here. ` +
          `Reply YES to confirm an appointment, BOOK to schedule, or call us anytime. 🚗✨`
      );
    }
  } catch (err) {
    console.error('[Twilio Webhook] Error:', err.message);
    twiml.message('Something went wrong on our end — please call us directly!');
  }

  res.type('text/xml').send(twiml.toString());
});

async function handleConfirmation(customer, twiml) {
  // Find their next pending booking
  const { data: booking } = await supabase
    .from('bookings')
    .select('*')
    .eq('customer_id', customer.id)
    .in('status', ['pending'])
    .gt('scheduled_at', new Date().toISOString())
    .order('scheduled_at', { ascending: true })
    .limit(1)
    .single();

  if (booking) {
    await supabase
      .from('bookings')
      .update({ status: 'confirmed', confirmed_at: new Date().toISOString() })
      .eq('id', booking.id);

    twiml.message(
      `✅ You're confirmed! We'll see you ${new Date(booking.scheduled_at).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}. ` +
        `Thanks ${customer.name}! 🚗`
    );
  } else {
    twiml.message(`Thanks ${customer.name}! We don't see a pending appointment — call us to book! 🚗`);
  }
}

async function handleCancellation(customer, twiml) {
  const { data: booking } = await supabase
    .from('bookings')
    .select('*')
    .eq('customer_id', customer.id)
    .in('status', ['pending', 'confirmed'])
    .gt('scheduled_at', new Date().toISOString())
    .order('scheduled_at', { ascending: true })
    .limit(1)
    .single();

  if (booking) {
    await supabase
      .from('bookings')
      .update({ status: 'cancelled' })
      .eq('id', booking.id);

    twiml.message(
      `Got it ${customer.name}, your appointment has been cancelled. ` +
        `We'd love to rebook you soon — visit ${process.env.BASE_URL}/book when you're ready! 🚗`
    );
  } else {
    twiml.message(`No active appointment found. Thanks ${customer.name}!`);
  }
}

async function handlePhotoReceived(customer, mediaUrl, twiml) {
  // Mark photo as received on pending review request
  const { data: reviewRequest } = await supabase
    .from('review_requests')
    .select('*')
    .eq('customer_id', customer.id)
    .eq('photo_received', false)
    .order('created_at', { ascending: false })
    .limit(1)
    .single();

  if (reviewRequest) {
    await supabase
      .from('review_requests')
      .update({ photo_received: true })
      .eq('id', reviewRequest.id);
  }

  twiml.message(
    `📸 Love it ${customer.name}! Your car looks amazing! ` +
      `We're crafting your review now — we'll text you a draft in a moment! 💙`
  );

  // Fetch their latest completed booking for context
  const { data: booking } = await supabase
    .from('bookings')
    .select('*')
    .eq('customer_id', customer.id)
    .eq('status', 'completed')
    .order('completed_at', { ascending: false })
    .limit(1)
    .single();

  // Generate and send review draft asynchronously
  setImmediate(async () => {
    try {
      const draft = await openaiService.generateReviewDraft({
        customerName: customer.name,
        serviceType: booking?.service_type || 'mobile detail',
        vehicleType: customer.vehicle_type || 'vehicle',
      });

      const googleReviewUrl = `https://search.google.com/local/writereview?placeid=${process.env.GOOGLE_PLACE_ID}`;
      await twilioService.sendReviewRequest({
        phone: customer.phone,
        name: customer.name,
        reviewDraft: draft,
        googleReviewUrl,
      });

      if (reviewRequest) {
        await supabase
          .from('review_requests')
          .update({ review_draft: draft, review_sent_at: new Date().toISOString() })
          .eq('id', reviewRequest.id);
      }
    } catch (err) {
      console.error('[Twilio Webhook] Review draft generation failed:', err.message);
    }
  });
}

async function handleReviewRequest(customer, body, twiml) {
  // Customer asked for a custom review — use their text as feedback
  const { data: booking } = await supabase
    .from('bookings')
    .select('*')
    .eq('customer_id', customer.id)
    .eq('status', 'completed')
    .order('completed_at', { ascending: false })
    .limit(1)
    .single();

  twiml.message(`Working on your review right now ${customer.name}! 📝 We'll text it to you in a sec!`);

  setImmediate(async () => {
    try {
      const draft = await openaiService.generateReviewDraft({
        customerName: customer.name,
        serviceType: booking?.service_type || 'mobile detail',
        vehicleType: customer.vehicle_type || 'vehicle',
        customerFeedback: body,
      });

      const googleReviewUrl = `https://search.google.com/local/writereview?placeid=${process.env.GOOGLE_PLACE_ID}`;
      await twilioService.sendReviewRequest({
        phone: customer.phone,
        name: customer.name,
        reviewDraft: draft,
        googleReviewUrl,
      });
    } catch (err) {
      console.error('[Twilio Webhook] Custom review draft failed:', err.message);
    }
  });
}

module.exports = router;
