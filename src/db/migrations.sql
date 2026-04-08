-- DripMyWhip AI Automation — Supabase SQL Migrations
-- Run these in order in the Supabase SQL editor or via supabase CLI.

-- ─── Customers ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS customers (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT NOT NULL,
  phone            TEXT UNIQUE NOT NULL,
  email            TEXT,
  vehicle_type     TEXT,
  address          TEXT,
  square_customer_id TEXT,
  no_show_count    INT NOT NULL DEFAULT 0,
  last_service_at  TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Bookings ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bookings (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id       UUID REFERENCES customers(id) ON DELETE CASCADE,
  square_booking_id TEXT,
  service_type      TEXT NOT NULL,
  scheduled_at      TIMESTAMPTZ NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pending',
  -- pending | confirmed | completed | no_show | cancelled
  confirmed_at      TIMESTAMPTZ,
  completed_at      TIMESTAMPTZ,
  reminder_48_sent  BOOLEAN NOT NULL DEFAULT FALSE,
  reminder_24_sent  BOOLEAN NOT NULL DEFAULT FALSE,
  reminder_2_sent   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Call Transcripts ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS call_transcripts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id   UUID REFERENCES customers(id) ON DELETE SET NULL,
  vapi_call_id  TEXT UNIQUE,
  phone_number  TEXT,
  direction     TEXT NOT NULL DEFAULT 'inbound',
  -- inbound | outbound
  transcript    TEXT,
  summary       TEXT,
  duration_sec  INT,
  called_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  seo_processed BOOLEAN NOT NULL DEFAULT FALSE
);

-- ─── Review Requests ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS review_requests (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id     UUID REFERENCES bookings(id) ON DELETE CASCADE,
  customer_id    UUID REFERENCES customers(id) ON DELETE CASCADE,
  photo_requested_at  TIMESTAMPTZ,
  photo_received      BOOLEAN NOT NULL DEFAULT FALSE,
  review_draft        TEXT,
  review_sent_at      TIMESTAMPTZ,
  review_posted       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── SEO Content ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS seo_content (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type      TEXT NOT NULL DEFAULT 'transcript',
  -- transcript | trend | manual
  source_id        UUID,
  title            TEXT,
  slug             TEXT UNIQUE,
  body             TEXT,
  meta_description TEXT,
  keywords         TEXT[],
  status           TEXT NOT NULL DEFAULT 'draft',
  -- draft | published
  published_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Customer Trends ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS customer_trends (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period_start TIMESTAMPTZ NOT NULL,
  period_end   TIMESTAMPTZ NOT NULL,
  region       TEXT,
  top_services JSONB,
  peak_days    JSONB,
  common_objections JSONB,
  vehicle_breakdown JSONB,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Updated_at auto-trigger ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER customers_updated_at
  BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
