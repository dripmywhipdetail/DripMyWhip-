/**
 * Analytics service — extract customer trends and generate targeting suggestions.
 */
const supabase = require('../db/client');
const openaiService = require('./openai');

/**
 * Run the trend extraction for the current month and save to customer_trends table.
 */
async function runTrendExtraction() {
  const now = new Date();
  const periodStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const periodEnd = now.toISOString();

  // Fetch this month's bookings
  const { data: bookings, error: bErr } = await supabase
    .from('bookings')
    .select('service_type, scheduled_at, status, customers(vehicle_type, address)')
    .gte('scheduled_at', periodStart)
    .lte('scheduled_at', periodEnd);

  if (bErr) {
    console.error('[Analytics] Error fetching bookings:', bErr.message);
    return;
  }

  // Fetch this month's transcript summaries
  const { data: transcripts, error: tErr } = await supabase
    .from('call_transcripts')
    .select('summary, transcript')
    .gte('called_at', periodStart)
    .lte('called_at', periodEnd);

  if (tErr) {
    console.error('[Analytics] Error fetching transcripts:', tErr.message);
    return;
  }

  const periodLabel = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  console.log(`[Analytics] Extracting trends for ${periodLabel} (${bookings.length} bookings, ${transcripts.length} transcripts)`);

  const trends = await openaiService.extractTrends({ bookings, transcripts, periodLabel });

  if (!trends) {
    console.error('[Analytics] Failed to parse trends from OpenAI response');
    return;
  }

  const { error: insertError } = await supabase.from('customer_trends').insert({
    period_start: periodStart,
    period_end: periodEnd,
    top_services: trends.top_services,
    peak_days: trends.peak_days,
    common_objections: trends.common_objections,
    vehicle_breakdown: trends.vehicle_breakdown,
    generated_at: new Date().toISOString(),
  });

  if (insertError) {
    console.error('[Analytics] Error saving trends:', insertError.message);
  } else {
    console.log('[Analytics] Trend report saved successfully');
  }

  return trends;
}

/**
 * Fetch the latest trend report.
 */
async function getLatestTrends() {
  const { data, error } = await supabase
    .from('customer_trends')
    .select('*')
    .order('generated_at', { ascending: false })
    .limit(1)
    .single();

  if (error) return null;
  return data;
}

module.exports = { runTrendExtraction, getLatestTrends };
