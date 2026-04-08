/**
 * Re-engagement service — find lapsed customers and outreach via SMS + voice.
 */
const supabase = require('../db/client');
const twilioService = require('./twilio');
const vapiService = require('./vapi');

const BASE_URL = process.env.BASE_URL || 'https://yourdomain.com';
const BOOKING_URL = `${BASE_URL}/book`;

/**
 * Find customers who haven't booked in N days and send re-engagement outreach.
 * @param {number} daysSinceLastService - Threshold in days (default 60)
 */
async function runReEngagementCampaign(daysSinceLastService = 60) {
  const cutoffDate = new Date(
    Date.now() - daysSinceLastService * 24 * 60 * 60 * 1000
  ).toISOString();

  // Customers whose last service was before the cutoff AND have no future bookings
  const { data: lapsedCustomers, error } = await supabase
    .from('customers')
    .select('*')
    .lt('last_service_at', cutoffDate)
    .not('last_service_at', 'is', null);

  if (error) {
    console.error('[ReEngagement] Error fetching lapsed customers:', error.message);
    return;
  }

  // Filter out customers who already have an upcoming booking
  const filtered = await filterOutUpcomingBookings(lapsedCustomers);

  console.log(`[ReEngagement] Found ${filtered.length} lapsed customers (>${daysSinceLastService} days)`);

  for (const customer of filtered) {
    await sendReEngagement(customer);
  }
}

async function filterOutUpcomingBookings(customers) {
  if (!customers.length) return [];

  const now = new Date().toISOString();
  const ids = customers.map((c) => c.id);

  const { data: futureBookings } = await supabase
    .from('bookings')
    .select('customer_id')
    .in('customer_id', ids)
    .gt('scheduled_at', now)
    .in('status', ['pending', 'confirmed']);

  const busyIds = new Set((futureBookings || []).map((b) => b.customer_id));
  return customers.filter((c) => !busyIds.has(c.id));
}

async function sendReEngagement(customer) {
  const lastServiceLabel = customer.last_service_at
    ? new Date(customer.last_service_at).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
      })
    : 'your last visit';

  try {
    // SMS first
    await twilioService.sendReEngagementSMS({
      phone: customer.phone,
      name: customer.name,
      lastService: lastServiceLabel,
      bookingUrl: BOOKING_URL,
    });

    // Voice call for high-value customers (no_show_count === 0)
    if (customer.no_show_count === 0) {
      await vapiService.callForReEngagement({
        phone: customer.phone,
        customerName: customer.name,
        lastService: lastServiceLabel,
      });
    }

    console.log(`[ReEngagement] Outreach sent to ${customer.name} (${customer.phone})`);
  } catch (err) {
    console.error(`[ReEngagement] Failed for customer ${customer.id}:`, err.message);
  }
}

module.exports = { runReEngagementCampaign };
