import { NextResponse } from "next/server";
import { z } from "zod";
import { loadServerAuthContext } from "@/lib/auth/session";
import { academicRequest } from "@/lib/supabase/academic";

async function application(payload: Record<string, unknown>) {
  const { context, errorCode } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: errorCode }, { status: errorCode === "NOT_CONFIGURED" ? 503 : 401 });
  return academicRequest(context, "academic_application", payload);
}

export async function GET() {
  return application({ action: "list" });
}

export async function POST(request: Request) {
  const parsed = z.strictObject({ reply: z.string().trim().min(3).max(2000), version: z.number().int().positive() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_REPLY" }, { status: 400 });
  return application({ action: "reply", ...parsed.data });
}
