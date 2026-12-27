-- Private profile photo (avatar) storage bucket + expose avatarUrl in workspace_settings for all roles.

BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  FALSE,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.workspace_settings(actor uuid, changes jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE profile public.user_profiles; pref public.user_preferences; alerts public.user_notification_preferences;
 n jsonb:=changes->'notifications'; membership public.organization_memberships;
BEGIN
 SELECT * INTO STRICT profile FROM public.user_profiles WHERE id=actor FOR UPDATE;
 SELECT * INTO membership FROM public.organization_memberships WHERE user_id=actor AND status='ACTIVE'
 ORDER BY is_primary DESC, created_at LIMIT 1;
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT public.active_lms_role(actor,profile.primary_role_code,membership.organization_id)
 THEN RAISE insufficient_privilege; END IF;
 IF changes<>'{}' THEN
   UPDATE public.user_profiles SET display_name=coalesce(changes->>'displayName',display_name),
    phone=coalesce(changes->>'phone',phone),biography=coalesce(changes->>'biography',biography),
    preferred_theme=coalesce(changes->>'theme',preferred_theme),preferred_locale=coalesce(changes->>'preferredLocale',preferred_locale)
   WHERE id=actor RETURNING * INTO profile;
   INSERT INTO public.user_preferences(user_id) VALUES(actor) ON CONFLICT DO NOTHING;
   INSERT INTO public.user_notification_preferences(user_id) VALUES(actor) ON CONFLICT DO NOTHING;
   UPDATE public.user_preferences SET theme=profile.preferred_theme,preferred_locale=profile.preferred_locale,
    sidebar_collapsed=coalesce((changes->>'sidebarCollapsed')::boolean,sidebar_collapsed),
    reduced_motion=coalesce((changes->>'reducedMotion')::boolean,reduced_motion),updated_at=now() WHERE user_id=actor;
   UPDATE public.user_notification_preferences SET
    announcements_enabled=coalesce((n->>'announcements')::boolean,announcements_enabled),
    academic_reminders_enabled=coalesce((n->>'academicReminders')::boolean,academic_reminders_enabled),
    attendance_updates_enabled=coalesce((n->>'attendanceUpdates')::boolean,attendance_updates_enabled),
    grade_updates_enabled=coalesce((n->>'gradeUpdates')::boolean,grade_updates_enabled),
    research_updates_enabled=coalesce((n->>'researchUpdates')::boolean,research_updates_enabled),
    support_updates_enabled=coalesce((n->>'supportUpdates')::boolean,support_updates_enabled),updated_at=now()
   WHERE user_id=actor;
   INSERT INTO public.audit_logs(actor_user_id,action,resource_type,resource_id)
   VALUES(actor,'SETTINGS_UPDATED','user_profiles',actor);
 END IF;
 SELECT * INTO pref FROM public.user_preferences WHERE user_id=actor;
 SELECT * INTO alerts FROM public.user_notification_preferences WHERE user_id=actor;
 RETURN jsonb_build_object('profile',jsonb_build_object('userId',actor,'fullName',profile.full_name,'displayName',profile.display_name,
 'email',profile.email,'phone',coalesce(profile.phone,''),'biography',profile.biography,'role',profile.primary_role_code,
 'avatarUrl',CASE WHEN profile.avatar_url IS NOT NULL AND profile.avatar_url<>'' THEN '/api/v1/settings/avatar?v='||extract(epoch FROM profile.updated_at)::bigint ELSE NULL END,
 'organizationName',(SELECT name FROM public.organizations WHERE id=membership.organization_id),
 'academic',jsonb_build_object('rollNumber',membership.roll_or_registration_number,'department',membership.degree_or_department,'semester',membership.semester)),
 'settings',jsonb_build_object('theme',coalesce(pref.theme,profile.preferred_theme),'preferredLocale',coalesce(pref.preferred_locale,profile.preferred_locale),
 'sidebarCollapsed',coalesce(pref.sidebar_collapsed,false),'reducedMotion',coalesce(pref.reduced_motion,false),'updatedAt',coalesce(pref.updated_at,profile.updated_at),
 'notifications',jsonb_build_object('announcements',coalesce(alerts.announcements_enabled,true),'academicReminders',coalesce(alerts.academic_reminders_enabled,true),
 'attendanceUpdates',coalesce(alerts.attendance_updates_enabled,true),'gradeUpdates',coalesce(alerts.grade_updates_enabled,true),
 'researchUpdates',coalesce(alerts.research_updates_enabled,true),'supportUpdates',coalesce(alerts.support_updates_enabled,true),'simulatedEmail',false)),
 'security',jsonb_build_object('sessionType','SUPABASE','notice','Your password and verification are managed through Supabase Auth.',
 'mfaAvailable',false,'passwordChangeAvailable',false));
END $$;

COMMIT;
