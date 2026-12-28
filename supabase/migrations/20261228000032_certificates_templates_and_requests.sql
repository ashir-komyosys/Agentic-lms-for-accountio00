-- Certificates & Internship Letters:
-- 1. Register certificates.templates.manage (Super Admin by default; delegable to Admin, never Coordinator).
-- 2. Extend certificate_templates and certificates with document_type, storage path, and registration snapshot.
-- 3. Create certificate_requests table for student Certificate / Internship Letter / Both requests.

BEGIN;

INSERT INTO public.permissions (key, category, description, is_security_sensitive)
VALUES (
  'certificates.templates.manage',
  'Certificates',
  'Upload Certificate and Internship Letter designs and configure field placement',
  TRUE
)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.certificate_templates
  ADD COLUMN IF NOT EXISTS document_type TEXT NOT NULL DEFAULT 'CERTIFICATE'
    CHECK (document_type IN ('CERTIFICATE', 'INTERNSHIP_LETTER')),
  ADD COLUMN IF NOT EXISTS template_storage_path TEXT,
  ADD COLUMN IF NOT EXISTS template_mime_type TEXT;

ALTER TABLE public.certificates
  ADD COLUMN IF NOT EXISTS document_type TEXT NOT NULL DEFAULT 'CERTIFICATE'
    CHECK (document_type IN ('CERTIFICATE', 'INTERNSHIP_LETTER')),
  ADD COLUMN IF NOT EXISTS registration_number_snapshot TEXT;

CREATE TABLE IF NOT EXISTS public.certificate_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  request_scope TEXT NOT NULL CHECK (request_scope IN ('CERTIFICATE', 'INTERNSHIP_LETTER', 'BOTH')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  notes TEXT,
  reviewed_by UUID REFERENCES public.user_profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_certificate_requests_pending_unique
  ON public.certificate_requests (student_id, batch_id, request_scope)
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_certificate_requests_status
  ON public.certificate_requests (status, created_at DESC);

ALTER TABLE public.certificate_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS certificate_requests_select_own ON public.certificate_requests;
CREATE POLICY certificate_requests_select_own
  ON public.certificate_requests FOR SELECT TO authenticated
  USING (student_id = auth.uid());

COMMIT;
