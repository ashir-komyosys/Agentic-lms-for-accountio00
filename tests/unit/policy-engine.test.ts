import { describe, expect, it } from "vitest";
import {
  DEFAULT_POLICY_CATALOG,
  resolveEffectivePolicy,
  validatePolicyMutation,
  type PolicyExceptionRecord,
  type PolicyVersionRecord,
} from "@/lib/policy/engine";

describe("Centralized Policy Engine", () => {
  it("resolves authoritative defaults (70% passing, 10 max attempts, 30s QR rotation)", () => {
    expect(resolveEffectivePolicy("quiz.passing_percentage", [], []).value).toBe(70);
    expect(resolveEffectivePolicy("quiz.max_attempts", [], []).value).toBe(10);
    expect(resolveEffectivePolicy("quiz.reset_additional_attempts", [], []).value).toBe(10);
    expect(resolveEffectivePolicy("attendance.qr_rotation_seconds", [], []).value).toBe(30);
    expect(resolveEffectivePolicy("attendance.qr_window_minutes", [], []).value).toBe(10);
  });

  it("applies deterministic scope precedence: INDIVIDUAL_EXCEPTION > BATCH > ORGANIZATION > GLOBAL", () => {
    const versions: PolicyVersionRecord[] = [
      {
        id: "v1",
        policyKey: "quiz.passing_percentage",
        versionNumber: 1,
        scope: "GLOBAL",
        scopeEntityId: null,
        value: 70,
        status: "PUBLISHED",
        changeReason: "Baseline",
        effectiveFrom: "2026-01-01T00:00:00Z",
        effectiveUntil: null,
      },
      {
        id: "v2",
        policyKey: "quiz.passing_percentage",
        versionNumber: 2,
        scope: "ORGANIZATION",
        scopeEntityId: "org-1",
        value: 75,
        status: "PUBLISHED",
        changeReason: "Org override",
        effectiveFrom: "2026-01-02T00:00:00Z",
        effectiveUntil: null,
      },
      {
        id: "v3",
        policyKey: "quiz.passing_percentage",
        versionNumber: 3,
        scope: "BATCH",
        scopeEntityId: "batch-1",
        value: 80,
        status: "PUBLISHED",
        changeReason: "Honors batch",
        effectiveFrom: "2026-01-03T00:00:00Z",
        effectiveUntil: null,
      },
    ];

    const exceptions: PolicyExceptionRecord[] = [
      {
        id: "exc-1",
        policyKey: "quiz.passing_percentage",
        userId: "student-acc",
        contextEntityId: "batch-1",
        overrideValue: 65,
        reason: "Approved accommodation",
        expiresAt: null,
        isActive: true,
      },
    ];

    expect(
      resolveEffectivePolicy("quiz.passing_percentage", versions, exceptions, {
        organizationId: "org-1",
      }).value
    ).toBe(75);

    expect(
      resolveEffectivePolicy("quiz.passing_percentage", versions, exceptions, {
        organizationId: "org-1",
        batchId: "batch-1",
      }).value
    ).toBe(80);

    expect(
      resolveEffectivePolicy("quiz.passing_percentage", versions, exceptions, {
        organizationId: "org-1",
        batchId: "batch-1",
        userId: "student-acc",
      }).resolvedScope
    ).toBe("INDIVIDUAL_EXCEPTION");
  });

  it("blocks disabling or scoping security invariant policies", () => {
    const invariant = DEFAULT_POLICY_CATALOG["security.tenant_isolation_required"];
    expect(validatePolicyMutation(invariant, "GLOBAL", false).valid).toBe(false);
    expect(validatePolicyMutation(invariant, "ORGANIZATION", true).valid).toBe(false);
    expect(validatePolicyMutation(invariant, "GLOBAL", true).valid).toBe(true);
  });
});
