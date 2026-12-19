import { describe, expect, it } from "vitest";
import { generateSignedQrToken, verifySignedQrToken } from "@/lib/attendance/qr";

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
});
