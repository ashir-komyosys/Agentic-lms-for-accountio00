import { describe, expect, it } from "vitest";
import {
  generateSignedQrToken,
  signQrChallenge,
  verifyQrChallenge,
  verifySignedQrToken,
} from "@/lib/attendance/qr";

const TEST_SECRET = "test-qr-signing-secret-at-least-32-chars";

describe("Dynamic QR Attendance Signing & Verification", () => {
  it("verifies a valid token within its 30s rotation window", () => {
    const now = 1_700_000_000_000;
    const { token } = generateSignedQrToken({
      sessionId: "sess-1",
      batchId: "batch-1",
      rotationSeconds: 30,
      secret: TEST_SECRET,
      nowMs: now,
    });

    const verified = verifySignedQrToken(token, TEST_SECRET, now + 5_000);
    expect(verified.valid).toBe(true);
  });

  it("rejects an expired QR token", () => {
    const now = 1_700_000_000_000;
    const { token } = generateSignedQrToken({
      sessionId: "sess-1",
      batchId: "batch-1",
      rotationSeconds: 30,
      secret: TEST_SECRET,
      nowMs: now,
    });

    const verified = verifySignedQrToken(token, TEST_SECRET, now + 120_000);
    expect(verified.valid).toBe(false);
  });

  it("rejects a tampered QR token signature", () => {
    const { token } = generateSignedQrToken({
      sessionId: "sess-1",
      batchId: "batch-1",
      rotationSeconds: 30,
      secret: TEST_SECRET,
    });

    const tampered = token.slice(0, -4) + "AAAA";
    const verified = verifySignedQrToken(tampered, TEST_SECRET);
    expect(verified.valid).toBe(false);
  });

  it("rejects a signed token issued too far in the future", () => {
    const now = 1_700_000_000_000;
    const { token } = generateSignedQrToken({ sessionId: "sess-1", batchId: "batch-1", rotationSeconds: 30, secret: TEST_SECRET, nowMs: now + 30_000 });
    expect(verifySignedQrToken(token, TEST_SECRET, now)).toMatchObject({ valid: false, reason: "QR token was issued in the future." });
  });

  it("signs and verifies a pre-login QR challenge within its TTL and rejects expired/tampered ones", () => {
    const now = 1_700_000_000_000;
    const challenge = signQrChallenge({
      sessionId: "sess-1",
      batchId: "batch-1",
      secret: TEST_SECRET,
      ttlSeconds: 180,
      nowMs: now,
    });

    const valid = verifyQrChallenge(challenge, TEST_SECRET, now + 60_000);
    expect(valid.valid).toBe(true);

    const expired = verifyQrChallenge(challenge, TEST_SECRET, now + 200_000);
    expect(expired.valid).toBe(false);

    const tampered = challenge.slice(0, -4) + "ZZZZ";
    expect(verifyQrChallenge(tampered, TEST_SECRET, now + 10_000).valid).toBe(false);
  });
});
