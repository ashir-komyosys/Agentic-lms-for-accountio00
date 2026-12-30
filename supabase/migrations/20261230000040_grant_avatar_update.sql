-- Grant service_role column-scoped UPDATE on user_profiles(avatar_url, updated_at)
-- so /api/v1/settings/avatar POST and DELETE can persist profile photos.

BEGIN;

GRANT UPDATE (avatar_url, updated_at) ON public.user_profiles TO service_role;

COMMIT;
