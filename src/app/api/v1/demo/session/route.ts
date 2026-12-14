import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getDemoStore,
  isDemoAccountSelectorVisible,
  isDemoModeRuntimeActive,
  resetDemoStore,
} from "@/lib/demo/store";
import { DEMO_COOKIE_NAME, getRoleDashboardPath } from "@/lib/auth/session";
import { getDemoCredential, getDemoPassword } from "@/lib/demo/accounts";

const demoSignInSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(200),
  role: z.enum(["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT"]),
});

export async function GET() {
  if (process.env.NODE_ENV === "production" || !isDemoAccountSelectorVisible() || !isDemoModeRuntimeActive()) {
    return NextResponse.json(
      { enabled: false, accounts: [] },
      { status: process.env.NODE_ENV === "production" ? 403 : 200 }
    );
  }

  const store = getDemoStore();
  const orgMap = new Map(store.organizations.map((o) => [o.id, o]));

  const accounts = store.users
    .map((u) => {
      const org = u.organizationId ? orgMap.get(u.organizationId) : null;
      return {
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        role: u.primaryRole,
        organizationName: org ? `${org.shortCode} — ${org.name}` : "Accountio Platform",
        organizationId: u.organizationId,
        password: getDemoPassword(u.email),
        note: getDemoCredential(u.email)?.summary ?? u.primaryRole,
      };
    });

  return NextResponse.json({
    enabled: true,
    mockModeActive: isDemoModeRuntimeActive(),
    demoPassword: process.env.DEV_DEMO_PASSWORD || "AccountioDev#2026!",
    accounts,
  });
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production" || !isDemoAccountSelectorVisible() || !isDemoModeRuntimeActive()) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Demo authentication is disabled." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  if (body?.action === "reset_store") {
    resetDemoStore();
    return NextResponse.json({ success: true, message: "Demo store reset to initial seed state." });
  }

  const parsed = demoSignInSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }

  const user = getDemoStore().users.find((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase());
  if (!user || parsed.data.password !== getDemoPassword(user.email)) {
    return NextResponse.json({ error: "INVALID_CREDENTIALS", message: "Email or password is incorrect." }, { status: 401 });
  }

  if (user.primaryRole !== parsed.data.role) {
    return NextResponse.json({ error: "ROLE_MISMATCH", message: "Select the role assigned to this account and try again." }, { status: 403 });
  }

  const redirectTo =
    user.accountStatus === "ACTIVE" ? getRoleDashboardPath(user.primaryRole) : "/auth/status";

  const response = NextResponse.json({
    success: true,
    redirectTo,
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      primaryRole: user.primaryRole,
    },
  });

  response.cookies.set(DEMO_COOKIE_NAME, user.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });

  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.delete(DEMO_COOKIE_NAME);
  return response;
}
