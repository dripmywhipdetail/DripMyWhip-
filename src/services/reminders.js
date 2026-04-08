/**
 * Reminder service — schedules and sends 48hr / 24hr / 2hr SMS reminders.
 * Also triggers Vapi voice callback when booking is unconfirmed at 24hr mark.
 */
const supabase = require('../db/client');
const twilioService = require('./twilio');
const vapiService = require('./vapi');

const BASE_URL = process.env.BASE_URL || 'https://yourdomain.com';

/**
 * Process pending reminders.
 * Called by the cron job every 30 minutes.
 */
async function processPendingReminders() {
  const now = new Date();

  const { data: bookings, error } = await supabase
    .from('bookings')
    .select('*, customers(*)')
    .in('status', ['pending', 'confirmed'])
    .gt('scheduled_at', now.toISOString());

  if (error) {
    console.error('[Reminders] Error fetching bookings:', error.message);
    return;
  }

  for (const booking of bookings) {
    await processBookingReminders(booking, now);
  }
}

async function processBookingReminders(booking, now) {
  const customer = booking.customers;
  if (!customer) return;

  const scheduledAt = new Date(booking.scheduled_at);
  const hoursUntil = (scheduledAt - now) / (1000 * 60 * 60);

  // ── 48-hour reminder ──────────────────────────────────────────────────────
  if (!booking.reminder_48_sent && hoursUntil <= 48 && hoursUntil > 24) {
    try {
      const confirmUrl = `${BASE_URL}/api/bookings/${booking.id}/confirm`;
      await twilioService.send48HourReminder({
        phone: customer.phone,
        name: customer.name,
        serviceType: booking.service_type,
        scheduledAt: booking.scheduled_at,
        confirmUrl,
      });
      await supabase.from('bookings').update({ reminder_48_sent: true }).eq('id', booking.id);
      console.log(`[Reminders] 48hr reminder sent for booking ${booking.id}`);
    } catch (err) {
      console.error(`[Reminders] 48hr reminder failed for ${booking.id}:`, err.message);
    }
  }

  // ── 24-hour reminder ──────────────────────────────────────────────────────
  if (!booking.reminder_24_sent && hoursUntil <= 24 && hoursUntil > 2) {
    try {
      await twilioService.send24HourReminder({
        phone: customer.phone,
        name: customer.name,
        serviceType: booking.service_type,
        scheduledAt: booking.scheduled_at,
      });
      await supabase.from('bookings').update({ reminder_24_sent: true }).eq('id', booking.id);
      console.log(`[Reminders] 24hr reminder sent for booking ${booking.id}`);

      // If still unconfirmed at 24hr, also place a Vapi voice callback
      if (booking.status !== 'confirmed') {
        await vapiService.callToConfirmBooking({
          phone: customer.phone,
          customerName: customer.name,
          serviceType: booking.service_type,
          scheduledAt: booking.scheduled_at,
          bookingId: booking.id,
        });
        console.log(`[Reminders] Voice re-confirmation call placed for booking ${booking.id}`);
      }
    } catch (err) {
      console.error(`[Reminders] 24hr reminder failed for ${booking.id}:`, err.message);
    }
  }

  // ── 2-hour reminder ───────────────────────────────────────────────────────
  if (!booking.reminder_2_sent && hoursUntil <= 2 && hoursUntil > 0) {
    try {
      await twilioService.send2HourReminder({
        phone: customer.phone,
        name: customer.name,
        serviceType: booking.service_type,
      });
      await supabase.from('bookings').update({ reminder_2_sent: true }).eq('id', booking.id);
      console.log(`[Reminders] 2hr reminder sent for booking ${booking.id}`);
    } catch (err) {
      console.error(`[Reminders] 2hr reminder failed for ${booking.id}:`, err.message);
    }
  }
}

/**
 * Mark bookings as no-show if they are past scheduled time and still pending/confirmed.
 * Increments no_show_count on the customer record.
 */
async function markNoShows() {
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

  const { data: overdueBookings, error } = await supabase
    .from('bookings')
    .select('*, customers(*)')
    .in('status', ['pending', 'confirmed'])
    .lt('scheduled_at', twoHoursAgo);

  if (error) {
    console.error('[NoShow] Error fetching overdue bookings:', error.message);
    return;
  }

  for (const booking of overdueBookings) {
    await supabase
      .from('bookings')
      .update({ status: 'no_show' })
      .eq('id', booking.id);

    if (booking.customers?.id) {
      await supabase.rpc('increment_no_show_count', { customer_id: booking.customers.id });
    }

    console.log(`[NoShow] Marked booking ${booking.id} as no_show`);
  }
}

module.exports = { processPendingReminders, markNoShows };
