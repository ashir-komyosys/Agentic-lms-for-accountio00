import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "./server";

export async function workspaceRequest(
  name: "workspace_settings" | "support_workspace" | "announcement_workspace",
  actor: string, input?: Record<string, unknown>
) {
  const args = { actor, [name === "workspace_settings" ? "changes" : "payload"]: input ?? {} };
  const { data, error } = await createSupabaseAdminClient().rpc(name, args);
  if (error || !data) {
    const status = error?.code === "42501" ? 403 : error?.code === "P0002" ? 404 :
      error?.code === "23514" || error?.code === "22P02" ? 422 : 503;
    return NextResponse.json({ error: status === 403 ? "FORBIDDEN" : status === 404 ? "NOT_FOUND" :
      status === 422 ? "INVALID_INPUT" : "WORKSPACE_UNAVAILABLE" }, { status });
  }
  if (name === "announcement_workspace" && data.targets) data.targets.canSchedule = false;
  return NextResponse.json(name === "workspace_settings" && input ? { ...data, saved: true } : data,
    { status: input?.action === "create" || input?.action === "reply" ? 201 : 200, headers: { "Cache-Control": "private, no-store" } });
}
