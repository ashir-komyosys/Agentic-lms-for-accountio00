-- ============================================================================
-- Accountio Agentic LMS — Development-Only SQL Seed Guard
-- IMPORTANT: Run `pnpm seed:dev` (scripts/seed-development.ts) for full Auth + DB seeding.
-- This SQL file refuses to insert demo data if executed in a production context.
-- ============================================================================

DO $$
BEGIN
  IF current_setting('app.environment', true) = 'production' THEN
    RAISE EXCEPTION 'SECURITY_BLOCK: supabase/seed.sql refuses to execute when app.environment = production.';
  END IF;
END $$;

INSERT INTO public.research_projects (slug, name, description, domain, governance_notes, is_private, status)
VALUES
  (
    'ai-munshi',
    'AI Munshi',
    'Urdu handwriting recognition, OCR, receipt/invoice extraction, multilingual transaction classification, and accounting NLP.',
    'Document AI & NLP',
    'Requires technical review and contributor authorization before training usage.',
    TRUE,
    'ACTIVE'
  ),
  (
    'officesight',
    'OfficeSight',
    'Authorized computer vision datasets for person detection, observable postures, and aggregate occupancy evaluation.',
    'Computer Vision',
    'Authorized data only. Must not infer employee focus, emotions, intentions, or productivity.',
    TRUE,
    'ACTIVE'
  )
ON CONFLICT (slug) DO NOTHING;
