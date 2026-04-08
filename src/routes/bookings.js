/**
 * Booking routes — create, confirm, cancel, complete bookings.
 */
const express = require('express');
const supabase = require('../db/client');
const squareService = require('../services/square');

const router = express.Router();

// GET /api/bookings — list all bookings (with optional status filter)
router.get('/', async (req, res) => {
  const { status, customerId } = req.query;

  let query = supabase.from('bookings').select('*, customers(*)').order('scheduled_at', { ascending: true });

  if (status) query = query.eq('status', status);
  if (customerId) query = query.eq('customer_id', customerId);

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// POST /api/bookings — create a new booking
router.post('/', async (req, res) => {
  const { name, phone, email, vehicleType, address, serviceType, scheduledAt, serviceVariationId } = req.body;

  if (!phone || !serviceType || !scheduledAt) {
    return res.status(400).json({ error: 'phone, serviceType, and scheduledAt are required' });
  }

  try {
    // Upsert Square customer
    const squareCustomer = await squareService.upsertSquareCustomer({ name, phone, email });

    // Upsert local customer record
    const { data: customer, error: custErr } = await supabase
      .from('customers')
      .upsert(
        { name, phone, email, vehicle_type: vehicleType, address, square_customer_id: squareCustomer.id },
        { onConflict: 'phone' }
      )
      .select()
      .single();

    if (custErr) return res.status(500).json({ error: custErr.message });

    // Create Square booking if serviceVariationId provided
    let squareBookingId = null;
    if (serviceVariationId) {
      const squareBooking = await squareService.createBooking({
        customerId: squareCustomer.id,
        serviceVariationId,
        startAt: new Date(scheduledAt).toISOString(),
        note: `Vehicle: ${vehicleType}. Address: ${address}`,
      });
      squareBookingId = squareBooking.id;
    }

    // Create local booking
    const { data: booking, error: bookErr } = await supabase
      .from('bookings')
      .insert({
        customer_id: customer.id,
        square_booking_id: squareBookingId,
        service_type: serviceType,
        scheduled_at: new Date(scheduledAt).toISOString(),
        status: 'pending',
      })
      .select()
      .single();

    if (bookErr) return res.status(500).json({ error: bookErr.message });

    res.status(201).json(booking);
  } catch (err) {
    console.error('[Bookings] Create error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/bookings/:id/confirm — confirm a booking (via link or webhook)
router.post('/:id/confirm', async (req, res) => {
  const { data, error } = await supabase
    .from('bookings')
    .update({ status: 'confirmed', confirmed_at: new Date().toISOString() })
    .eq('id', req.params.id)
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  res.json({ message: 'Booking confirmed', booking: data });
});

// POST /api/bookings/:id/complete — mark a booking as completed
router.post('/:id/complete', async (req, res) => {
  const { data, error } = await supabase
    .from('bookings')
    .update({ status: 'completed', completed_at: new Date().toISOString() })
    .eq('id', req.params.id)
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  // Update customer's last_service_at
  await supabase
    .from('customers')
    .update({ last_service_at: new Date().toISOString() })
    .eq('id', data.customer_id);

  res.json({ message: 'Booking completed', booking: data });
});

// POST /api/bookings/:id/cancel — cancel a booking
router.post('/:id/cancel', async (req, res) => {
  const { data, error } = await supabase
    .from('bookings')
    .update({ status: 'cancelled' })
    .eq('id', req.params.id)
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  // Cancel in Square if applicable
  if (data.square_booking_id) {
    try {
      await squareService.cancelBooking(data.square_booking_id);
    } catch (err) {
      console.warn('[Bookings] Square cancel failed:', err.message);
    }
  }

  res.json({ message: 'Booking cancelled', booking: data });
});

module.exports = router;
