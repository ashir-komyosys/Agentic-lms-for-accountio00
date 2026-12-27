import crypto from "node:crypto";

export interface QrTokenPayload {
  sessionId: string;
  batchId: string;
  nonce: string;
  slot: number;
  issuedAtMs: number;
  expiresAtMs: number;
}

/**
 * Generates an HMAC-SHA256 signed rotating QR attendance token.
 * Default rotation is 30 seconds (resolved from Policy Engine).
 */
export function generateSignedQrToken(
  params: {
    sessionId: string;
    batchId: string;
    rotationSeconds: number;
    secret: string;
    nowMs?: number;
  }
): { token: string; payload: QrTokenPayload } {
  if (!params.secret || params.secret.length < 32) {
    throw new Error("QR_SIGNING_SECRET must be configured with at least 32 characters.");
  }

  const nowMs = params.nowMs ?? Date.now();
  const rotationMs = Math.max(10, params.rotationSeconds) * 1000;
  const slot = Math.floor(nowMs / rotationMs);
  const nonce = crypto.randomBytes(8).toString("hex");
  // Allow one extra rotation grace window for mobile camera scan + submit latency
  const expiresAtMs = (slot + 2) * rotationMs;

  const payload: QrTokenPayload = {
    sessionId: params.sessionId,
    batchId: params.batchId,
    nonce,
    slot,
    issuedAtMs: nowMs,
    expiresAtMs,
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", params.secret)
    .update(encoded)
    .digest("base64url");

  return {
    token: `${encoded}.${signature}`,
    payload,
  };
}

export function verifySignedQrToken(
  token: string,
  secret: string,
  nowMs: number = Date.now()
): { valid: true; payload: QrTokenPayload } | { valid: false; reason: string } {
  const parts = token.split(".");
  if (parts.length !== 2) {
    return { valid: false, reason: "Malformed QR token." };
  }

  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");

  const sigBufA = Buffer.from(providedSig);
  const sigBufB = Buffer.from(expectedSig);
  if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
    return { valid: false, reason: "Invalid QR token signature." };
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as QrTokenPayload;
    if (typeof payload.sessionId !== "string" || !payload.sessionId ||
      typeof payload.batchId !== "string" || !payload.batchId ||
      typeof payload.nonce !== "string" || !payload.nonce ||
      !Number.isInteger(payload.slot) || !Number.isFinite(payload.issuedAtMs) ||
      !Number.isFinite(payload.expiresAtMs) || payload.expiresAtMs <= payload.issuedAtMs) {
      return { valid: false, reason: "Incomplete QR token payload." };
    }
    if (payload.issuedAtMs > nowMs + 5_000) {
      return { valid: false, reason: "QR token was issued in the future." };
    }
    if (nowMs >= payload.expiresAtMs) {
      return { valid: false, reason: "QR token has expired. Please scan the latest QR on the classroom screen." };
    }
    return { valid: true, payload };
  } catch {
    return { valid: false, reason: "Corrupted QR token payload." };
  }
}

export interface QrChallengePayload {
  sessionId: string;
  batchId: string;
  nonce: string;
  scannedAtMs: number;
  expiresAtMs: number;
}

export function signQrChallenge(params: {
  sessionId: string;
  batchId: string;
  secret: string;
  ttlSeconds?: number;
  nowMs?: number;
}): string {
  const nowMs = params.nowMs ?? Date.now();
  const ttlMs = Math.max(30, params.ttlSeconds ?? 180) * 1000;
  const payload: QrChallengePayload = {
    sessionId: params.sessionId,
    batchId: params.batchId,
    nonce: crypto.randomBytes(8).toString("hex"),
    scannedAtMs: nowMs,
    expiresAtMs: nowMs + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", params.secret).update(`challenge:${encoded}`).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyQrChallenge(
  challenge: string,
  secret: string,
  nowMs: number = Date.now()
): { valid: true; payload: QrChallengePayload } | { valid: false; reason: string } {
  const parts = challenge.split(".");
  if (parts.length !== 2) return { valid: false, reason: "Invalid scan challenge." };
  const [encoded, providedSig] = parts;
  const expectedSig = crypto.createHmac("sha256", secret).update(`challenge:${encoded}`).digest("base64url");
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: "Invalid scan challenge signature." };
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as QrChallengePayload;
    if (!payload.sessionId || !payload.batchId || !Number.isFinite(payload.expiresAtMs)) {
      return { valid: false, reason: "Incomplete scan challenge." };
    }
    if (nowMs >= payload.expiresAtMs) {
      return { valid: false, reason: "Your scan challenge expired. Please scan the classroom QR again." };
    }
    return { valid: true, payload };
  } catch {
    return { valid: false, reason: "Corrupted scan challenge." };
  }
}
