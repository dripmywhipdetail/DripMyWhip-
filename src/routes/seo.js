/**
 * SEO content routes — list, generate, and publish SEO posts.
 */
const express = require('express');
const supabase = require('../db/client');
const { processTranscriptsForSEO, publishSEOContent } = require('../services/seo');

const router = express.Router();

// GET /api/seo — list SEO content
router.get('/', async (req, res) => {
  const { status } = req.query;
  let query = supabase.from('seo_content').select('*').order('created_at', { ascending: false });
  if (status) query = query.eq('status', status);

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// GET /api/seo/:id — get a single SEO post
router.get('/:id', async (req, res) => {
  const { data, error } = await supabase
    .from('seo_content')
    .select('*')
    .eq('id', req.params.id)
    .single();

  if (error) return res.status(404).json({ error: 'Not found' });
  res.json(data);
});

// POST /api/seo/process — manually trigger transcript → SEO processing
router.post('/process', async (req, res) => {
  try {
    await processTranscriptsForSEO();
    res.json({ message: 'SEO processing complete' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/seo/:id/publish — publish a draft SEO post
router.post('/:id/publish', async (req, res) => {
  try {
    const post = await publishSEOContent(req.params.id);
    res.json({ message: 'Published', post });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
