/**
 * Vapi.ai service — outbound calls, assistant management.
 * Docs: https://docs.vapi.ai
 */
const axios = require('axios');

const vapiClient = axios.create({
  baseURL: 'https://api.vapi.ai',
  headers: {
    Authorization: `Bearer ${process.env.VAPI_API_KEY}`,
    'Content-Type': 'application/json',
  },
});

const TZ = process.env.TIMEZONE || 'America/New_York';

/**
 * Place an outbound call via Vapi to re-confirm a booking.
 * @param {object} params
 * @param {string} params.phone - Customer E.164 phone number
 * @param {string} params.customerName
 * @param {string} params.serviceType
 * @param {string} params.scheduledAt - ISO datetime of the booking
 * @param {string} params.bookingId - Internal booking ID (passed as metadata)
 */
async function callToConfirmBooking({ phone, customerName, serviceType, scheduledAt, bookingId }) {
  const dateStr = new Date(scheduledAt).toLocaleString('en-US', {
    weekday: 'long', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZone: TZ,
  });

  const { data } = await vapiClient.post('/call/phone', {
    phoneNumberId: process.env.VAPI_PHONE_NUMBER_ID,
    customer: { number: phone, name: customerName },
    assistantOverrides: {
      firstMessage:
        `Hi ${customerName}, this is an automated reminder from DripMyWhip Detailing. ` +
        `You have a ${serviceType} appointment scheduled for ${dateStr}. ` +
        `Please say YES to confirm or NO to cancel or reschedule.`,
      model: {
        provider: 'openai',
        model: 'gpt-4o',
        systemPrompt:
          'You are a friendly booking confirmation assistant for DripMyWhip mobile detailing. ' +
          'Your only job is to confirm or cancel the upcoming appointment. ' +
          'If the customer says YES or confirms, say great and end the call. ' +
          'If the customer says NO or wants to reschedule, gather their preferred new date and time, ' +
          'then end the call politely. Keep the call under 2 minutes.',
      },
    },
    metadata: { bookingId, action: 'confirm' },
  });

  console.log(`[Vapi] Outbound confirmation call placed — ID: ${data.id}`);
  return data;
}

/**
 * Place an outbound re-engagement call to a lapsed customer.
 * @param {object} params
 * @param {string} params.phone
 * @param {string} params.customerName
 * @param {string} params.lastService - Last service type as a string
 */
async function callForReEngagement({ phone, customerName, lastService }) {
  const { data } = await vapiClient.post('/call/phone', {
    phoneNumberId: process.env.VAPI_PHONE_NUMBER_ID,
    customer: { number: phone, name: customerName },
    assistantOverrides: {
      firstMessage:
        `Hi ${customerName}! This is DripMyWhip Detailing reaching out. ` +
        `It's been a while since your last detail — we'd love to get your ride looking great again! ` +
        `Can I help you book an appointment today?`,
      model: {
        provider: 'openai',
        model: 'gpt-4o',
        systemPrompt:
          'You are a friendly outbound sales agent for DripMyWhip mobile car detailing. ' +
          `The customer's last service was: ${lastService}. ` +
          'Warmly invite them to rebook, ask about their vehicle and preferred time. ' +
          'If they want to book, collect their preferred date, service type, and vehicle. ' +
          'Keep the call friendly and under 3 minutes.',
      },
    },
    metadata: { action: 're-engagement' },
  });

  console.log(`[Vapi] Outbound re-engagement call placed — ID: ${data.id}`);
  return data;
}

/**
 * Fetch call details (including transcript) from Vapi.
 * @param {string} callId
 */
async function getCallDetails(callId) {
  const { data } = await vapiClient.get(`/call/${callId}`);
  return data;
}

module.exports = {
  callToConfirmBooking,
  callForReEngagement,
  getCallDetails,
};
