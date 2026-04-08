/**
 * OpenAI service — review drafting, SEO content generation, trend extraction.
 */
const { OpenAI } = require('openai');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL || 'gpt-4o';

/**
 * Generate a polished Google review draft from service details.
 * @param {object} params
 * @param {string} params.customerName
 * @param {string} params.serviceType
 * @param {string} params.vehicleType
 * @param {string} [params.customerFeedback] - Optional text/note from the customer
 */
async function generateReviewDraft({ customerName, serviceType, vehicleType, customerFeedback }) {
  const prompt =
    `Write a short, authentic, enthusiastic Google review (2–4 sentences, first-person) ` +
    `for a mobile car detailing business called DripMyWhip. ` +
    `Details: customer name is ${customerName}, service performed was "${serviceType}", ` +
    `vehicle type is "${vehicleType}". ` +
    (customerFeedback ? `Customer's own words/feedback: "${customerFeedback}". ` : '') +
    `The review should feel natural, mention specific details, and end positively. ` +
    `Do NOT use generic filler phrases. Return ONLY the review text.`;

  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: 'user', content: prompt }],
    max_tokens: 200,
    temperature: 0.8,
  });

  return response.choices[0].message.content.trim();
}

/**
 * Generate an SEO blog post from a call transcript.
 * @param {object} params
 * @param {string} params.transcript - Full call transcript text
 * @param {string} [params.region] - Business region e.g. "Tampa, FL"
 */
async function generateSEOContent({ transcript, region = 'Tampa, FL' }) {
  const prompt =
    `You are an SEO content writer for DripMyWhip, a mobile car detailing business in ${region}. ` +
    `Based on the following customer call transcript, write a blog post that: ` +
    `1) Has an SEO-optimized title targeting local detailing keywords ` +
    `2) Is 300-500 words ` +
    `3) Naturally addresses the questions/concerns raised in the transcript ` +
    `4) Includes a meta description (under 160 characters) at the very end, prefixed with "META:" ` +
    `5) Lists 3-5 target keywords at the end, prefixed with "KEYWORDS:" (comma-separated)\n\n` +
    `TRANSCRIPT:\n${transcript}`;

  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: 'user', content: prompt }],
    max_tokens: 900,
    temperature: 0.7,
  });

  const raw = response.choices[0].message.content.trim();
  return parseSEOResponse(raw);
}

/**
 * Parse the structured SEO response from GPT.
 * @param {string} raw
 */
function parseSEOResponse(raw) {
  const metaMatch = raw.match(/META:\s*(.+)/i);
  const keywordsMatch = raw.match(/KEYWORDS:\s*(.+)/i);

  const metaDescription = metaMatch ? metaMatch[1].trim() : '';
  const keywords = keywordsMatch
    ? keywordsMatch[1].split(',').map((k) => k.trim())
    : [];

  // Remove meta/keywords lines from body
  const body = raw
    .replace(/META:.*$/im, '')
    .replace(/KEYWORDS:.*$/im, '')
    .trim();

  // First line is the title
  const lines = body.split('\n').filter(Boolean);
  const title = lines[0].replace(/^#+\s*/, '').trim();
  const content = lines.slice(1).join('\n').trim();

  // Generate a slug from the title
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 80);

  return { title, slug, body: content, metaDescription, keywords };
}

/**
 * Extract customer trends from a batch of booking + transcript data.
 * @param {object} params
 * @param {Array} params.bookings - Array of booking objects
 * @param {Array} params.transcripts - Array of transcript objects
 * @param {string} params.periodLabel - e.g. "March 2026"
 */
async function extractTrends({ bookings, transcripts, periodLabel }) {
  const bookingSummary = bookings
    .map((b) => `Service: ${b.service_type}, Day: ${new Date(b.scheduled_at).toLocaleDateString('en-US', { weekday: 'long' })}, Status: ${b.status}`)
    .join('\n');

  const transcriptSnippets = transcripts
    .slice(0, 20) // cap to avoid token limits
    .map((t) => t.summary || t.transcript?.slice(0, 300))
    .filter(Boolean)
    .join('\n---\n');

  const prompt =
    `You are a business analyst for DripMyWhip mobile detailing (${periodLabel}). ` +
    `Analyze the following booking data and call transcript summaries, then return a JSON object with these keys:\n` +
    `- top_services: array of {service, count} sorted by count desc\n` +
    `- peak_days: array of {day, count} sorted by count desc\n` +
    `- common_objections: array of strings (top 3-5 objections heard on calls)\n` +
    `- vehicle_breakdown: array of {vehicle_type, count}\n` +
    `- targeting_suggestions: array of strings (actionable marketing suggestions)\n\n` +
    `BOOKINGS:\n${bookingSummary}\n\n` +
    `TRANSCRIPT SUMMARIES:\n${transcriptSnippets}\n\n` +
    `Return ONLY valid JSON.`;

  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: 'user', content: prompt }],
    max_tokens: 600,
    temperature: 0.4,
    response_format: { type: 'json_object' },
  });

  try {
    return JSON.parse(response.choices[0].message.content);
  } catch {
    return null;
  }
}

module.exports = {
  generateReviewDraft,
  generateSEOContent,
  extractTrends,
};
