import { describe, expect, it } from "vitest";
import {
  evaluatePermission,
  simulateEffectiveAccess,
  type AuthorizationSubject,
} from "@/lib/rbac/engine";

const UAF_ORG_ID = "11111111-1111-1111-1111-111111111111";
const GCUF_ORG_ID = "22222222-2222-2222-2222-222222222222";

describe("Dynamic RBAC & Authorization Engine", () => {
  it("denies pending accounts even if role grants exist", () => {
    const pendingStudent: AuthorizationSubject = {
      userId: "u-pending",
      accountStatus: "PENDING_APPROVAL",
      emailVerified: true,
      roleGrants: [{ roleCode: "STUDENT", organizationId: UAF_ORG_ID, permissions: ["reports.export"] }],
      activeOrgMemberships: [UAF_ORG_ID],
      organizationPermissions: [],
      userOverrides: [],
    };

    const decision = evaluatePermission(pendingStudent, "reports.export", { organizationId: UAF_ORG_ID });
    expect(decision.allowed).toBe(false);
    expect(decision.matchedRule).toBe("INACTIVE_ACCOUNT");
  });

  it("prevents broader role grants from bypassing explicit user DENY", () => {
    const adminWithDeny: AuthorizationSubject = {
      userId: "u-admin",
      accountStatus: "ACTIVE",
      emailVerified: true,
      roleGrants: [{ roleCode: "ADMIN", organizationId: null, permissions: ["quizzes.reset.approve"] }],
      activeOrgMemberships: [],
      organizationPermissions: [],
      userOverrides: [{ permissionKey: "quizzes.reset.approve", organizationId: null, effect: "DENY" }],
    };

    const decision = evaluatePermission(adminWithDeny, "quizzes.reset.approve");
    expect(decision.allowed).toBe(false);
    expect(decision.matchedRule).toBe("USER_EXPLICIT_DENY");
  });

  it("enforces strict organization isolation between UAF and GCUF", () => {
    const uafCoordinator: AuthorizationSubject = {
      userId: "u-uaf-coord",
      accountStatus: "ACTIVE",
      emailVerified: true,
      roleGrants: [
        {
          roleCode: "ORGANIZATION_COORDINATOR",
          organizationId: UAF_ORG_ID,
          permissions: ["students.approve", "reports.export"],
        },
      ],
      activeOrgMemberships: [UAF_ORG_ID],
      organizationPermissions: [
        { permissionKey: "quizzes.reset.approve", organizationId: UAF_ORG_ID, effect: "ALLOW" },
      ],
      userOverrides: [],
    };

    expect(
      evaluatePermission(uafCoordinator, "students.approve", { organizationId: UAF_ORG_ID }).allowed
    ).toBe(true);
    expect(
      evaluatePermission(uafCoordinator, "quizzes.reset.approve", { organizationId: UAF_ORG_ID }).allowed
    ).toBe(true);

    // Negative test: UAF coordinator attempts to access GCUF records
    expect(
      evaluatePermission(uafCoordinator, "students.approve", { organizationId: GCUF_ORG_ID }).allowed
    ).toBe(false);
    expect(
      evaluatePermission(uafCoordinator, "quizzes.reset.approve", { organizationId: GCUF_ORG_ID }).allowed
    ).toBe(false);
  });

  it("denies teacher access to unassigned batch", () => {
    const teacher: AuthorizationSubject = {
      userId: "u-teacher",
      accountStatus: "ACTIVE",
      emailVerified: true,
      roleGrants: [{ roleCode: "TEACHER", organizationId: null, permissions: ["assignments.grade"] }],
      activeOrgMemberships: [],
      organizationPermissions: [],
      userOverrides: [],
    };

    expect(
      evaluatePermission(teacher, "assignments.grade", { teacherBatchAssigned: false }).allowed
    ).toBe(false);
    expect(
      evaluatePermission(teacher, "assignments.grade", { teacherBatchAssigned: true }).allowed
    ).toBe(true);
  });

  it("simulates effective pages accurately for GCUF coordinator without quiz reset authority", () => {
    const gcufCoordinator: AuthorizationSubject = {
      userId: "u-gcuf-coord",
      accountStatus: "ACTIVE",
      emailVerified: true,
      roleGrants: [
        {
          roleCode: "ORGANIZATION_COORDINATOR",
          organizationId: GCUF_ORG_ID,
          permissions: ["students.approve", "certificates.distribute"],
        },
      ],
      activeOrgMemberships: [GCUF_ORG_ID],
      organizationPermissions: [
        { permissionKey: "quizzes.reset.approve", organizationId: GCUF_ORG_ID, effect: "DENY" },
      ],
      userOverrides: [],
    };

    const sim = simulateEffectiveAccess(
      gcufCoordinator,
      ["students.approve", "quizzes.reset.approve", "certificates.distribute", "certificates.issue"],
      GCUF_ORG_ID
    );

    const routes = sim.accessiblePages.map((p) => p.route);
    expect(routes).toContain("/dashboard/organization#approvals");
    expect(routes).toContain("/dashboard/organization/certificates");
    expect(routes).not.toContain("/dashboard/organization/quiz-resets");
    expect(sim.effectivePermissions.find((p) => p.key === "certificates.issue")?.allowed).toBe(false);
  });
});
