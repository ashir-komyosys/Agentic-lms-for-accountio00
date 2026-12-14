-- Self-service profile metadata and preferences for the development UI contract.
-- This migration is preparation only and has not been applied to a database.

ALTER TABLE public.user_profiles
  ADD COLUMN display_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN biography TEXT NOT NULL DEFAULT '';

UPDATE public.user_profiles
SET display_name = full_name
WHERE display_name = '';

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_display_name_length
    CHECK (char_length(display_name) BETWEEN 2 AND 255),
  ADD CONSTRAINT user_profiles_biography_length
    CHECK (char_length(biography) <= 800);

CREATE OR REPLACE FUNCTION public.guard_user_profile_identity_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() = OLD.id THEN
    IF NEW.email IS DISTINCT FROM OLD.email
      OR NEW.full_name IS DISTINCT FROM OLD.full_name
      OR NEW.primary_role_code IS DISTINCT FROM OLD.primary_role_code
      OR NEW.account_status IS DISTINCT FROM OLD.account_status
      OR NEW.email_verified IS DISTINCT FROM OLD.email_verified
      OR NEW.mfa_enabled IS DISTINCT FROM OLD.mfa_enabled
      OR NEW.avatar_url IS DISTINCT FROM OLD.avatar_url
      OR NEW.preferred_locale IS DISTINCT FROM OLD.preferred_locale
      OR NEW.preferred_theme IS DISTINCT FROM OLD.preferred_theme
      OR NEW.last_active_at IS DISTINCT FROM OLD.last_active_at
      OR NEW.suspended_reason IS DISTINCT FROM OLD.suspended_reason
      OR NEW.archived_at IS DISTINCT FROM OLD.archived_at
      OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Self-service profile updates cannot change verified identity or account authority';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_user_profile_identity_fields() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guard_user_profile_identity_fields() TO authenticated, service_role;

CREATE TRIGGER trg_guard_user_profile_identity_fields
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_profile_identity_fields();

CREATE TABLE public.user_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  theme TEXT NOT NULL DEFAULT 'light'
    CHECK (theme IN ('light', 'dark', 'system')),
  preferred_locale TEXT NOT NULL DEFAULT 'en'
    CHECK (preferred_locale IN ('en', 'ur', 'roman-ur')),
  sidebar_collapsed BOOLEAN NOT NULL DEFAULT FALSE,
  reduced_motion BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.user_notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  announcements_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  academic_reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  attendance_updates_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  grade_updates_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  research_updates_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  support_updates_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  simulated_email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_notification_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_preferences_read_self"
  ON public.user_preferences FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY "user_preferences_insert_self"
  ON public.user_preferences FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "user_preferences_update_self"
  ON public.user_preferences FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "user_notification_preferences_read_self"
  ON public.user_notification_preferences FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY "user_notification_preferences_insert_self"
  ON public.user_notification_preferences FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "user_notification_preferences_update_self"
  ON public.user_notification_preferences FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE ON public.user_preferences TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.user_notification_preferences TO authenticated;

COMMENT ON TABLE public.user_preferences IS
  'Self-service appearance, language and accessibility preferences. RLS restricts rows to their owner.';
COMMENT ON TABLE public.user_notification_preferences IS
  'Optional notification choices. Account-security messages are mandatory and are not controlled by these preferences.';
