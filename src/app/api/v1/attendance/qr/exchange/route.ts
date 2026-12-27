import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  computeDeviceDigest,
  getQrSigningSecret,
  performQrCheckIn,
  QR_CHALLENGE_COOKIE,
  verifySessionActiveForScan,
} from "@/lib/attendance/checkin";
import { signQrChallenge, verifyQrChallenge, verifySignedQrToken } from "@/lib/attendance/qr";
import { loadServerAuthContext } from "@/lib/auth/session";
import { isDemoModeRuntimeActive } from "@/lib/demo/store";

const exchangeSchema = z.object({
  token: z.string().min(10).max(4096).optional(),
});

function clearChallenge(response: NextResponse) {
  response.cookies.set(QR_CHALLENGE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

export async function POST(request: Request) {
  const parsed = exchangeSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }

  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }

  const cookieStore = await cookies();
  const existingChallenge = cookieStore.get(QR_CHALLENGE_COOKIE)?.value;

  if (!context) {
    if (!parsed.data.token) {
      return NextResponse.json({ error: "UNAUTHENTICATED", status: "LOGIN_REQUIRED" }, { status: 401 });
    }
    const mode = isDemoModeRuntimeActive() ? "demo_mock" : "supabase";
    const check = await verifySessionActiveForScan(mode, parsed.data.token);
    if (!check.ok) {
      return NextResponse.json({ error: check.error, message: check.message }, { status: check.status });
    }
    const challenge = signQrChallenge({
      sessionId: check.sessionId,
      batchId: check.batchId,
      secret: check.secret,
      ttlSeconds: 180,
    });
    const response = NextResponse.json({ status: "LOGIN_REQUIRED" }, { status: 200 });
    response.cookies.set(QR_CHALLENGE_COOKIE, challenge, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 180,
    });
    return response;
  }

  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) {
    return NextResponse.json({ error: "ACCOUNT_NOT_READY", message: "Your account is not active or verified." }, { status: 403 });
  }

  const secret = getQrSigningSecret(context.mode);
  if (!secret) {
    return NextResponse.json({ error: "MISSING_CONFIGURATION", message: "QR_SIGNING_SECRET is not configured." }, { status: 503 });
  }

  let sessionId = "";
  let batchId = "";
  let tokenHash = "";

  if (parsed.data.token) {
    const verification = verifySignedQrToken(parsed.data.token, secret);
    if (!verification.valid) {
      return NextResponse.json({ error: "INVALID_OR_EXPIRED_QR", message: verification.reason }, { status: 400 });
    }
    sessionId = verification.payload.sessionId;
    batchId = verification.payload.batchId;
    tokenHash = crypto.createHash("sha256").update(parsed.data.token).digest("hex");
  } else if (existingChallenge) {
    const verifiedChallenge = verifyQrChallenge(existingChallenge, secret);
    if (!verifiedChallenge.valid) {
      return clearChallenge(NextResponse.json({ error: "CHALLENGE_EXPIRED", message: verifiedChallenge.reason }, { status: 400 }));
    }
    sessionId = verifiedChallenge.payload.sessionId;
    batchId = verifiedChallenge.payload.batchId;
    tokenHash = crypto.createHash("sha256").update(existingChallenge).digest("hex");
  } else {
    return NextResponse.json({ error: "MISSING_QR_TOKEN", message: "Scan the classroom QR code again." }, { status: 400 });
  }

  const result = await performQrCheckIn({
    context,
    sessionId,
    batchId,
    tokenHash,
    deviceDigest: computeDeviceDigest(request, sessionId),
  });
  return clearChallenge(result);
}
