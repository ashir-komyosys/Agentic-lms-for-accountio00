-- Support conversations and tenant-aware access. Prepared only; apply after review in an isolated project.

INSERT INTO public.permissions (key, category, description, is_security_sensitive)
VALUES ('support.manage', 'Support', 'Assign and manage support tickets within authorized organization scope', FALSE)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = 'support.manage'
WHERE r.code IN ('ADMIN', 'ORGANIZATION_COORDINATOR')
ON CONFLICT DO NOTHING;

ALTER TABLE public.support_tickets
  DROP CONSTRAINT IF EXISTS support_tickets_status_check;

ALTER TABLE public.support_tickets
  ADD CONSTRAINT support_tickets_status_check
  CHECK (status IN ('OPEN', 'IN_PROGRESS', 'WAITING_USER', 'RESOLVED', 'CLOSED'));

CREATE TABLE public.support_ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 2 AND 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_support_ticket_messages_thread
  ON public.support_ticket_messages(ticket_id, created_at);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS support_tickets_scoped_read ON public.support_tickets;
CREATE POLICY support_tickets_scoped_read ON public.support_tickets
  FOR SELECT USING (
    requester_id = auth.uid()
    OR assigned_to = auth.uid()
    OR public.has_permission('support.manage', organization_id)
  );

DROP POLICY IF EXISTS support_tickets_self_create ON public.support_tickets;
CREATE POLICY support_tickets_self_create ON public.support_tickets
  FOR INSERT WITH CHECK (
    requester_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.account_status = 'ACTIVE'
        AND up.email_verified = TRUE
    )
    AND (
      organization_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.organization_memberships om
        WHERE om.user_id = auth.uid()
          AND om.organization_id = support_tickets.organization_id
          AND om.status = 'ACTIVE'
      )
    )
  );

DROP POLICY IF EXISTS support_tickets_manage ON public.support_tickets;
CREATE POLICY support_tickets_manage ON public.support_tickets
  FOR UPDATE USING (public.has_permission('support.manage', organization_id))
  WITH CHECK (public.has_permission('support.manage', organization_id));

DROP POLICY IF EXISTS support_ticket_messages_scoped_read ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_scoped_read ON public.support_ticket_messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.support_tickets t
      WHERE t.id = ticket_id
        AND (t.requester_id = auth.uid() OR t.assigned_to = auth.uid() OR public.has_permission('support.manage', t.organization_id))
    )
  );

DROP POLICY IF EXISTS support_ticket_messages_scoped_reply ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_scoped_reply ON public.support_ticket_messages
  FOR INSERT WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.support_tickets t
      WHERE t.id = ticket_id
        AND t.status <> 'CLOSED'
        AND (t.requester_id = auth.uid() OR t.assigned_to = auth.uid() OR public.has_permission('support.manage', t.organization_id))
    )
  );
