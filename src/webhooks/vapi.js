/**
 * Vapi.ai webhook handler — receives call events and transcripts.
 * Endpoint: POST /webhooks/vapi
 *
 * Configure in Vapi dashboard: Server URL → https://yourdomain.com/webhooks/vapi
 */
const express = require('express');
const supabase = require('../db/client');
const squareService = require('../services/square');

const router = express.Router();

router.post('/', async (req, res) => {
  const event = req.body;
  const type = event?.message?.type || event?.type;

  console.log(`[Vapi Webhook] Event: ${type}`);

  try {
    switch (type) {
      case 'end-of-call-report':
        await handleEndOfCallReport(event.message || event);
        break;

      case 'status-update':
        await handleStatusUpdate(event.message || event);
        break;

      default:
        // Acknowledge unknown events silently
        break;
    }
  } catch (err) {
    console.error('[Vapi Webhook] Error processing event:', err.message);
  }

  // Vapi expects a 200 response quickly
  res.status(200).json({ received: true });
});

/**
 * Handle end-of-call-report — save transcript and attempt to create a booking
 * if the inbound call was a new booking request.
 */
async function handleEndOfCallReport(payload) {
  const {
    call,
    transcript,
    summary,
    recordingUrl,
    durationSeconds,
  } = payload;

  const phoneNumber = call?.customer?.number || call?.phoneNumberId;
  const vapiCallId = call?.id;
  const direction = call?.type === 'outboundPhoneCall' ? 'outbound' : 'inbound';
  const metadata = call?.metadata || {};

  // Find or create customer by phone
  let customerId = null;
  if (phoneNumber) {
    const { data: existing } = await supabase
      .from('customers')
      .select('id')
      .eq('phone', phoneNumber)
      .single();

    customerId = existing?.id || null;
  }

  // Save transcript
  await supabase.from('call_transcripts').upsert(
    {
      vapi_call_id: vapiCallId,
      customer_id: customerId,
      phone_number: phoneNumber,
      direction,
      transcript,
      summary,
      duration_sec: durationSeconds,
      seo_processed: false,
    },
    { onConflict: 'vapi_call_id' }
  );

  console.log(`[Vapi Webhook] Transcript saved for call ${vapiCallId}`);

  // If the call was an inbound booking call, extract structured data and book
  if (direction === 'inbound' && payload.structuredData) {
    await attemptBookingFromCall(payload.structuredData, customerId, phoneNumber);
  }

  // If confirmation call — update booking status based on outcome
  if (metadata.action === 'confirm' && metadata.bookingId) {
    const confirmed = /yes|confirm|sure|absolutely/i.test(summary || transcript || '');
    if (confirmed) {
      await supabase
        .from('bookings')
        .update({ status: 'confirmed', confirmed_at: new Date().toISOString() })
        .eq('id', metadata.bookingId);
      console.log(`[Vapi Webhook] Booking ${metadata.bookingId} confirmed via voice`);
    }
  }
}

/**
 * Attempt to create a Square booking from structured call data.
 */
async function attemptBookingFromCall(structuredData, customerId, phoneNumber) {
  const { name, email, serviceType, preferredDate, vehicleType, address } =
    structuredData;

  if (!name || !serviceType || !preferredDate) {
    console.log('[Vapi Webhook] Insufficient booking data from call — skipping auto-book');
    return;
  }

  try {
    // Upsert customer
    const squareCustomer = await squareService.upsertSquareCustomer({
      name,
      phone: phoneNumber,
      email,
    });

    if (!customerId) {
      const { data } = await supabase
        .from('customers')
        .upsert(
          {
            name,
            phone: phoneNumber,
            email,
            vehicle_type: vehicleType,
            address,
            square_customer_id: squareCustomer.id,
          },
          { onConflict: 'phone' }
        )
        .select()
        .single();

      customerId = data?.id;
    }

    // Map service type to a Square service variation ID
    // These IDs must be configured in your Square catalog
    const serviceVariationMap = {
      'basic wash': process.env.SQUARE_SERVICE_BASIC_WASH,
      'full detail': process.env.SQUARE_SERVICE_FULL_DETAIL,
      'interior detail': process.env.SQUARE_SERVICE_INTERIOR,
      'exterior detail': process.env.SQUARE_SERVICE_EXTERIOR,
      'ceramic coating': process.env.SQUARE_SERVICE_CERAMIC,
    };

    const serviceKey = (serviceType || '').toLowerCase();
    const serviceVariationId = serviceVariationMap[serviceKey];

    if (!serviceVariationId) {
      console.log(`[Vapi Webhook] No Square service ID mapped for: ${serviceType}`);
      return;
    }

    const squareBooking = await squareService.createBooking({
      customerId: squareCustomer.id,
      serviceVariationId,
      startAt: new Date(preferredDate).toISOString(),
      note: `Auto-booked via voice AI. Vehicle: ${vehicleType}. Address: ${address}`,
    });

    await supabase.from('bookings').insert({
      customer_id: customerId,
      square_booking_id: squareBooking.id,
      service_type: serviceType,
      scheduled_at: squareBooking.start_at,
      status: 'pending',
    });

    console.log(`[Vapi Webhook] Auto-booking created: ${squareBooking.id}`);
  } catch (err) {
    console.error('[Vapi Webhook] Auto-booking failed:', err.message);
  }
}

async function handleStatusUpdate(payload) {
  const { call, status } = payload;
  const metadata = call?.metadata || {};

  // Handle missed calls — fires when the customer called in but Vapi could not answer
  // (e.g. call volume exceeded assistant capacity). 'customer-did-not-answer' is also
  // raised on failed outbound calls where the recipient didn't pick up.
  if (status === 'ended' && call?.endedReason === 'customer-did-not-answer') {
    const phone = call?.customer?.number;
    if (phone) {
      const { sendSMS } = require('../services/twilio');
      await sendSMS(
        phone,
        `Hi! You just called DripMyWhip Detailing but we missed you. ` +
          `Reply here or visit ${process.env.BASE_URL}/book to schedule your detail. 🚗✨`
      );
      console.log(`[Vapi Webhook] Missed call SMS sent to ${phone}`);
    }
  }
}

module.exports = router;
