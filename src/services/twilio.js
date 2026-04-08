/**
 * Twilio SMS service — send reminders, review requests, and re-engagement messages.
 * Docs: https://www.twilio.com/docs/sms
 */
const twilio = require('twilio');

const client = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

const FROM = process.env.TWILIO_PHONE_NUMBER;
const TZ = process.env.TIMEZONE || 'America/New_York';

/**
 * Send an SMS message.
 * @param {string} to - E.164 phone number e.g. "+18135550001"
 * @param {string} body - Message text (max ~1600 chars)
 * @returns {Promise<object>} Twilio message object
 */
async function sendSMS(to, body) {
  const message = await client.messages.create({ from: FROM, to, body });
  console.log(`[Twilio] SMS sent to ${to} — SID: ${message.sid}`);
  return message;
}

/**
 * Send a 48-hour reminder SMS.
 */
async function send48HourReminder({ phone, name, serviceType, scheduledAt, confirmUrl }) {
  const dateStr = new Date(scheduledAt).toLocaleString('en-US', {
    weekday: 'long', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZone: TZ,
  });

  const body =
    `Hey ${name}! 👋 This is DripMyWhip reminding you about your ${serviceType} appointment ` +
    `on ${dateStr}. Reply YES to confirm or call us to reschedule.\n\n` +
    `Confirm here: ${confirmUrl}`;

  return sendSMS(phone, body);
}

/**
 * Send a 24-hour reminder SMS.
 */
async function send24HourReminder({ phone, name, serviceType, scheduledAt }) {
  const dateStr = new Date(scheduledAt).toLocaleString('en-US', {
    weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: TZ,
  });

  const body =
    `Hi ${name}! Your DripMyWhip ${serviceType} is TOMORROW ${dateStr}. 🚗✨\n` +
    `Tips: Make sure we have access to your vehicle and there's space to work.\n` +
    `Reply YES to confirm or STOP to cancel.`;

  return sendSMS(phone, body);
}

/**
 * Send a 2-hour day-of reminder SMS.
 */
async function send2HourReminder({ phone, name, serviceType, etaMinutes }) {
  const eta = etaMinutes ? ` We're about ${etaMinutes} minutes away!` : '';

  const body =
    `Hey ${name}! DripMyWhip is heading your way for your ${serviceType} today. 🚿🚗` +
    `${eta} Please make sure your vehicle is accessible. See you soon!`;

  return sendSMS(phone, body);
}

/**
 * Send a re-engagement SMS to a lapsed customer.
 */
async function sendReEngagementSMS({ phone, name, lastService, bookingUrl }) {
  const body =
    `Hey ${name}! 👋 It's been a while since your last DripMyWhip detail (${lastService}). ` +
    `We'd love to get your ride looking fresh again! Book online: ${bookingUrl} ` +
    `or reply and we'll sort you out. 🚗✨`;

  return sendSMS(phone, body);
}

/**
 * Send a review photo request SMS (Step 1 — 1 hour after service).
 */
async function sendPhotoRequest({ phone, name }) {
  const body =
    `Hi ${name}! Your DripMyWhip detail is complete — we hope your ride is looking amazing! 🚗✨ ` +
    `Would you mind snapping a quick photo of your freshly detailed vehicle and texting it back to us? ` +
    `We love seeing the results and it helps us grow! 📸`;

  return sendSMS(phone, body);
}

/**
 * Send a review link SMS with an AI-drafted review (Step 2 — 2 hours after service).
 */
async function sendReviewRequest({ phone, name, reviewDraft, googleReviewUrl }) {
  const body =
    `Thanks ${name}! 🙌 Here's a quick review you can copy & paste to Google:\n\n` +
    `"${reviewDraft}"\n\n` +
    `Post it here (takes 30 seconds!): ${googleReviewUrl}\n` +
    `We really appreciate it! 💙`;

  return sendSMS(phone, body);
}

module.exports = {
  sendSMS,
  send48HourReminder,
  send24HourReminder,
  send2HourReminder,
  sendReEngagementSMS,
  sendPhotoRequest,
  sendReviewRequest,
};
