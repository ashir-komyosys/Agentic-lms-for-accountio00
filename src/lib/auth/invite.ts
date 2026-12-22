import type { SupabaseClient } from "@supabase/supabase-js";

type StaffInvite = {
  actor: string | null;
  organization: string | null;
  role: "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT";
  name: string;
  email: string;
  phone?: string;
};

export async function inviteStaff(client: SupabaseClient, appUrl: string, input: StaffInvite) {
  const params = {
    p_actor: input.actor, p_org: input.organization, p_role: input.role,
    p_email: input.email, p_name: input.name, p_phone: input.phone || null,
  };
  const reserve = await client.rpc("staff_invitation", params);
  if (reserve.error) return reserve.error.code === "23505" ? "conflict" : reserve.error.code === "42501" ? "forbidden" : "unavailable";
  const { state, id } = reserve.data ?? {};
  if (state === "existing" || state === "provisioned") return "existing";
  if (state !== "send" || !id) return "pending";

  // The default Supabase Invite template redirects with session tokens in the URL
  // fragment. Send it to a client page that can consume the fragment.
  const redirect = new URL("/auth/set-password", appUrl);
  try {
    const { data, error } = await client.auth.admin.inviteUserByEmail(input.email, {
      data: { full_name: input.name, accountio_invitation: id },
      redirectTo: redirect.toString(),
    });
    if (error || !data.user) return "pending";
    const finish = await client.rpc("staff_invitation", { ...params, p_finish: id });
    if (finish.error || finish.data?.user !== data.user.id) return "pending";
    return "sent";
  } catch {
    // The first transaction persists across Auth timeouts. Retry the same details.
    return "pending";
  }
}
