require('dotenv').config();
const express = require('express');
const cors = require('cors');

const bookingRoutes = require('./routes/bookings');
const reminderRoutes = require('./routes/reminders');
const reviewRoutes = require('./routes/reviews');
const seoRoutes = require('./routes/seo');
const analyticsRoutes = require('./routes/analytics');
const vapiWebhook = require('./webhooks/vapi');
const twilioWebhook = require('./webhooks/twilio');

const { startCronJobs } = require('./cron');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
// Raw body needed for Twilio signature validation
app.use('/webhooks/twilio', express.urlencoded({ extended: false }));
app.use(express.json());

// ─── API Routes ──────────────────────────────────────────────────────────────
app.use('/api/bookings', bookingRoutes);
app.use('/api/reminders', reminderRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/seo', seoRoutes);
app.use('/api/analytics', analyticsRoutes);

// ─── Webhooks ────────────────────────────────────────────────────────────────
app.use('/webhooks/vapi', vapiWebhook);
app.use('/webhooks/twilio', twilioWebhook);

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok', ts: new Date().toISOString() }));

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`DripMyWhip Automation API running on port ${PORT}`);
  startCronJobs();
});

module.exports = app;
