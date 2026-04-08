/**
 * SEO content service — process transcripts into SEO blog posts.
 */
const supabase = require('../db/client');
const openaiService = require('./openai');

/**
 * Process unprocessed call transcripts and generate SEO content drafts.
 * Called by the SEO cron job (Tues/Thurs).
 */
async function processTranscriptsForSEO() {
  const { data: transcripts, error } = await supabase
    .from('call_transcripts')
    .select('*')
    .eq('seo_processed', false)
    .not('transcript', 'is', null)
    .limit(10); // Process up to 10 per run

  if (error) {
    console.error('[SEO] Error fetching transcripts:', error.message);
    return;
  }

  console.log(`[SEO] Processing ${transcripts.length} transcript(s) for SEO content`);

  for (const transcript of transcripts) {
    await generateSEOFromTranscript(transcript);
  }
}

async function generateSEOFromTranscript(transcript) {
  try {
    const { title, slug, body, metaDescription, keywords } =
      await openaiService.generateSEOContent({
        transcript: transcript.transcript,
      });

    // Insert SEO content as a draft
    const { error: insertError } = await supabase.from('seo_content').insert({
      source_type: 'transcript',
      source_id: transcript.id,
      title,
      slug,
      body,
      meta_description: metaDescription,
      keywords,
      status: 'draft',
    });

    if (insertError) {
      // Slug conflict — append a unique suffix
      if (insertError.code === '23505') {
        await supabase.from('seo_content').insert({
          source_type: 'transcript',
          source_id: transcript.id,
          title,
          slug: `${slug}-${Date.now()}`,
          body,
          meta_description: metaDescription,
          keywords,
          status: 'draft',
        });
      } else {
        throw new Error(insertError.message);
      }
    }

    // Mark transcript as processed
    await supabase
      .from('call_transcripts')
      .update({ seo_processed: true })
      .eq('id', transcript.id);

    console.log(`[SEO] Draft created: "${title}" (slug: ${slug})`);
  } catch (err) {
    console.error(`[SEO] Failed to process transcript ${transcript.id}:`, err.message);
  }
}

/**
 * Publish a draft SEO post.
 * @param {string} seoContentId
 */
async function publishSEOContent(seoContentId) {
  const { data, error } = await supabase
    .from('seo_content')
    .update({ status: 'published', published_at: new Date().toISOString() })
    .eq('id', seoContentId)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

module.exports = { processTranscriptsForSEO, publishSEOContent };
