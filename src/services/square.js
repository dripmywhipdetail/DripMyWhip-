/**
 * Square API service — bookings, customers, availability
 * Docs: https://developer.squareup.com/reference/square
 */
const axios = require('axios');

const BASE_URL =
  process.env.SQUARE_ENVIRONMENT === 'production'
    ? 'https://connect.squareup.com/v2'
    : 'https://connect.squareupsandbox.com/v2';

const headers = {
  Authorization: `Bearer ${process.env.SQUARE_ACCESS_TOKEN}`,
  'Square-Version': '2024-01-17',
  'Content-Type': 'application/json',
};

const squareClient = axios.create({ baseURL: BASE_URL, headers });

/**
 * List available time slots for a given service on a given date.
 * @param {string} serviceVariationId - Square catalog item variation ID
 * @param {string} date - ISO date string e.g. "2026-04-10"
 */
async function getAvailability(serviceVariationId, date) {
  const startAt = `${date}T00:00:00Z`;
  const endAt = `${date}T23:59:59Z`;

  const { data } = await squareClient.post('/bookings/availability/search', {
    query: {
      filter: {
        start_at_range: { start_at: startAt, end_at: endAt },
        location_id: process.env.SQUARE_LOCATION_ID,
        segment_filters: [
          {
            service_variation_id: serviceVariationId,
          },
        ],
      },
    },
  });

  return data.availabilities || [];
}

/**
 * Create a booking in Square.
 * @param {object} params
 * @param {string} params.customerId - Square customer ID
 * @param {string} params.serviceVariationId
 * @param {string} params.startAt - ISO datetime
 * @param {string} params.note - optional note
 */
async function createBooking({ customerId, serviceVariationId, startAt, note }) {
  const idempotencyKey = `booking-${customerId}-${Date.now()}`;

  const { data } = await squareClient.post('/bookings', {
    idempotency_key: idempotencyKey,
    booking: {
      location_id: process.env.SQUARE_LOCATION_ID,
      customer_id: customerId,
      start_at: startAt,
      appointment_segments: [
        {
          service_variation_id: serviceVariationId,
          // Set SQUARE_TEAM_MEMBER_ID in .env — omit to let Square assign any available member
          team_member_id: process.env.SQUARE_TEAM_MEMBER_ID || undefined,
        },
      ],
      customer_note: note || '',
    },
  });

  return data.booking;
}

/**
 * Look up or create a Square customer by phone number.
 * @param {object} params
 * @param {string} params.name
 * @param {string} params.phone
 * @param {string} [params.email]
 */
async function upsertSquareCustomer({ name, phone, email }) {
  // Search first
  const searchRes = await squareClient.post('/customers/search', {
    query: {
      filter: {
        phone_number: { exact: phone },
      },
    },
  });

  if (searchRes.data.customers && searchRes.data.customers.length > 0) {
    return searchRes.data.customers[0];
  }

  // Create new
  const [givenName, ...familyParts] = (name || 'Unknown').split(' ');
  const { data } = await squareClient.post('/customers', {
    idempotency_key: `customer-${phone}-${Date.now()}`,
    given_name: givenName,
    family_name: familyParts.join(' ') || '',
    phone_number: phone,
    email_address: email || undefined,
  });

  return data.customer;
}

/**
 * Cancel a booking in Square.
 * @param {string} bookingId - Square booking ID
 */
async function cancelBooking(bookingId) {
  const { data } = await squareClient.post(`/bookings/${bookingId}/cancel`, {
    idempotency_key: `cancel-${bookingId}-${Date.now()}`,
  });
  return data.booking;
}

module.exports = {
  getAvailability,
  createBooking,
  upsertSquareCustomer,
  cancelBooking,
};
