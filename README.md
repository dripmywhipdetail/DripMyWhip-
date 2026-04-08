# DripMyWhip AI Automation System 🚗✨

A full-stack Node.js automation backend for **DripMyWhip Mobile Detailing** — handling voice AI booking, automated reminders, no-show reduction, review requests, AI review writing, SEO content generation, and customer trend analytics.

---

## Features

| Feature | Description |
|---|---|
| 🎙️ **Voice AI Booking** | Vapi.ai inbound agent books appointments 24/7 via phone |
| 📱 **Auto SMS Reminders** | 48hr / 24hr / 2hr reminder sequences via Twilio |
| 📵 **No-Show Reduction** | Voice AI callback when booking unconfirmed at 24hrs |
| 🔄 **Re-Engagement** | Weekly SMS + voice outreach to customers inactive 60+ days |
| ⭐ **Review Requests** | Photo request + AI-drafted Google review sent post-service |
| ✍️ **AI Review Writing** | GPT-4o drafts personalized reviews customers can paste to Google |
| 📝 **Transcript → SEO** | Call transcripts automatically become blog post drafts |
| 📊 **Trend Analytics** | Monthly AI analysis of booking & call data for targeting insights |

---

## Tech Stack

- **Runtime**: Node.js 18+
- **Framework**: Express.js
- **Database**: Supabase (PostgreSQL)
- **Voice AI**: [Vapi.ai](https://vapi.ai)
- **SMS**: [Twilio](https://twilio.com)
- **AI/LLM**: [OpenAI GPT-4o](https://platform.openai.com)
- **Booking**: [Square Appointments API](https://developer.squareup.com)
- **Scheduling**: node-cron

---

## Quick Start

### 1. Clone & Install

```bash
git clone https://github.com/dripmywhipdetail/DripMyWhip-.git
cd DripMyWhip-
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
# Edit .env with your API keys (see Configuration section below)
```

### 3. Set Up the Database

1. Create a project at [supabase.com](https://supabase.com)
2. Go to **SQL Editor** and run the contents of `src/db/migrations.sql`
3. Add the `increment_no_show_count` RPC function:

```sql
CREATE OR REPLACE FUNCTION increment_no_show_count(customer_id UUID)
RETURNS void AS $$
  UPDATE customers SET no_show_count = no_show_count + 1 WHERE id = customer_id;
$$ LANGUAGE sql;
```

### 4. Start the Server

```bash
# Development (with auto-reload)
npm run dev

# Production
npm start
```

The API runs on `http://localhost:3000` by default.

---

## Configuration

Copy `.env.example` to `.env` and fill in:

| Variable | Description |
|---|---|
| `SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (not anon key) |
| `SQUARE_ACCESS_TOKEN` | Square API access token |
| `SQUARE_LOCATION_ID` | Your Square business location ID |
| `SQUARE_ENVIRONMENT` | `sandbox` or `production` |
| `TWILIO_ACCOUNT_SID` | Twilio account SID |
| `TWILIO_AUTH_TOKEN` | Twilio auth token |
| `TWILIO_PHONE_NUMBER` | Your Twilio phone number (E.164 format) |
| `VAPI_API_KEY` | Vapi.ai API key |
| `VAPI_PHONE_NUMBER_ID` | Vapi phone number ID (from dashboard) |
| `VAPI_ASSISTANT_ID` | Your inbound booking assistant ID |
| `OPENAI_API_KEY` | OpenAI API key |
| `GOOGLE_PLACE_ID` | Google Place ID for the review link |
| `BASE_URL` | Public URL of this server (for webhooks & links) |

### Square Service Variation IDs

Map each service to a Square catalog variation ID in `.env`:

```env
SQUARE_SERVICE_BASIC_WASH=<variation-id>
SQUARE_SERVICE_FULL_DETAIL=<variation-id>
SQUARE_SERVICE_INTERIOR=<variation-id>
SQUARE_SERVICE_EXTERIOR=<variation-id>
SQUARE_SERVICE_CERAMIC=<variation-id>
```

---

## Webhook Setup

### Vapi.ai Inbound Webhook
In your Vapi dashboard → Phone Numbers → your number → **Server URL**:
```
https://yourdomain.com/webhooks/vapi
```

Configure your inbound assistant with **Structured Data** extraction to capture:
- `name`, `email`, `phone`, `serviceType`, `vehicleType`, `address`, `preferredDate`

### Twilio Inbound SMS Webhook
In Twilio Console → Phone Numbers → your number → **Messaging → Webhook**:
```
POST https://yourdomain.com/webhooks/twilio
```

---

## API Reference

### Bookings

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/bookings` | List bookings (filter by `?status=` or `?customerId=`) |
| `POST` | `/api/bookings` | Create a new booking |
| `POST` | `/api/bookings/:id/confirm` | Confirm a booking |
| `POST` | `/api/bookings/:id/complete` | Mark booking as completed |
| `POST` | `/api/bookings/:id/cancel` | Cancel a booking |

### Reviews

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/reviews` | List all review requests |
| `POST` | `/api/reviews/process` | Manually trigger review flow |
| `POST` | `/api/reviews/draft` | Generate an AI review draft on demand |
| `POST` | `/api/reviews/:id/posted` | Mark a review as posted |

### SEO Content

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/seo` | List SEO posts (filter by `?status=draft` or `published`) |
| `GET` | `/api/seo/:id` | Get a single SEO post |
| `POST` | `/api/seo/process` | Process transcripts → SEO drafts |
| `POST` | `/api/seo/:id/publish` | Publish a draft post |

### Analytics

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/analytics/dashboard` | 30-day booking stats & no-show rate |
| `GET` | `/api/analytics/trends` | Latest AI trend report |
| `POST` | `/api/analytics/trends/run` | Manually trigger trend extraction |
| `POST` | `/api/analytics/re-engagement` | Trigger re-engagement (add `?days=90`) |

### Reminders

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/reminders/process` | Manually process pending reminders |
| `POST` | `/api/reminders/no-shows` | Manually mark overdue bookings as no-shows |

---

## Cron Schedule

| Job | Schedule | Description |
|---|---|---|
| Reminders | Every 30 min | Send 48hr/24hr/2hr SMS reminders + voice callback |
| No-Show Marking | Every 30 min | Mark overdue bookings as no-shows |
| Review Requests | Daily 10am ET | Send photo request + AI review to completed jobs |
| SEO Processing | Tues & Thurs 8am ET | Convert transcripts to SEO draft posts |
| Re-Engagement | Mondays 9am ET | Outreach to 60+ day inactive customers |
| Trend Extraction | 1st of month 6am ET | Generate monthly trend & targeting report |

---

## System Architecture

```
Inbound Call (Vapi)
       │
       ▼
 Vapi Webhook ──► Save transcript ──► Auto-book in Square
       │
       └──► Missed call → SMS callback (Twilio)

Booking Created
       │
       ▼
 Cron (every 30min)
       │
       ├── 48hr before → SMS reminder
       ├── 24hr before → SMS reminder + Voice AI re-confirm (if unconfirmed)
       └── 2hr before  → SMS reminder

Booking Completed
       │
       ├── 1hr later → Photo request SMS
       └── 2hr later → AI review draft + Google review link SMS

Customer replies with photo
       │
       └── Twilio Webhook → GPT-4o draft → SMS review to customer

Call Transcript stored
       │
       └── Cron (Tues/Thurs) → GPT-4o SEO post draft saved

Monthly Cron
       └── GPT-4o analyzes all bookings + transcripts → Trend report saved
```

---

## Deployment

### Railway (Recommended)
1. Push to GitHub
2. Connect repo at [railway.app](https://railway.app)
3. Set all environment variables
4. Railway auto-detects Node.js and starts with `npm start`

### Render
1. New Web Service → Connect GitHub repo
2. Build command: `npm install`
3. Start command: `npm start`
4. Set environment variables in dashboard

---

## License

MIT — DripMyWhip Detailing