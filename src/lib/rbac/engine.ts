import { z } from "zod";
import type { AppRoleCode, AccountStatus } from "@/types/domain";

export interface PermissionOverride {
  permissionKey: string;
  organizationId: string | null;
  effect: "ALLOW" | "DENY";
  expiresAt?: string | null;
}

export interface RoleGrant {
  roleCode: AppRoleCode;
  organizationId: string | null;
  permissions: string[];
  deniedPermissions?: string[];
  roleName?: string;
  customRoleId?: string;
}

export interface AuthorizationSubject {
  userId: string;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  roleGrants: RoleGrant[];
  activeOrgMemberships: string[];
  organizationPermissions: PermissionOverride[];
  userOverrides: PermissionOverride[];
}

export interface AuthorizationTarget {
  organizationId?: string | null;
  teacherBatchAssigned?: boolean;
  studentEnrolled?: boolean;
  resourceOwnerId?: string | null;
}

export interface AuthorizationDecision {
  allowed: boolean;
  reason: string;
  matchedRule:
    | "INACTIVE_ACCOUNT"
    | "UNVERIFIED_EMAIL"
    | "SUPER_ADMIN"
    | "USER_EXPLICIT_DENY"
    | "ROLE_EXPLICIT_DENY"
    | "ORG_EXPLICIT_DENY"
    | "USER_EXPLICIT_ALLOW"
    | "ORG_EXPLICIT_ALLOW"
    | "ROLE_PERMISSION"
    | "SCOPE_MISMATCH"
    | "DEFAULT_DENY";
}

const KNOWN_ROUTES_BY_PERMISSION: Array<{
  route: string;
  label: string;
  requiredPermissions: string[];
  allowedRoles: AppRoleCode[];
}> = [
  { route: "/dashboard/super-admin", label: "Super Admin Dashboard", requiredPermissions: [], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/organizations", label: "Organizations", requiredPermissions: ["organizations.manage"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/admin/organizations", label: "Organizations", requiredPermissions: ["organizations.manage"], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/super-admin/permissions", label: "Permission Manager & Simulator", requiredPermissions: ["permissions.manage"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/permissions/roles", label: "Custom Role Governance", requiredPermissions: ["permissions.manage"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/permissions/templates", label: "Permission Templates", requiredPermissions: ["permissions.manage"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/policies", label: "Central Policy Engine", requiredPermissions: ["policies.manage"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/attendance", label: "Attendance Oversight", requiredPermissions: ["attendance.correct"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/certificates", label: "Certificate Governance", requiredPermissions: ["certificates.issue"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/reports", label: "Platform Reports", requiredPermissions: ["reports.export.platform"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/schedules", label: "Academic Calendar", requiredPermissions: ["schedules.manage"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/resources", label: "Resource Library", requiredPermissions: ["resources.manage"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/research", label: "Research Workspace", requiredPermissions: ["research.manage"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/ai", label: "Platform AI Assistant", requiredPermissions: ["agents.execute"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/support", label: "Support Inbox", requiredPermissions: [], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/notifications", label: "Notifications", requiredPermissions: [], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/super-admin/announcements", label: "Announcements", requiredPermissions: [], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/admin", label: "Admin Dashboard", requiredPermissions: [], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/admin/action-center", label: "Action Center", requiredPermissions: ["users.approve"], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/admin/attendance", label: "Attendance Oversight", requiredPermissions: ["attendance.correct"], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/admin/certificates", label: "Certificate Preparation", requiredPermissions: ["certificates.prepare"], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/admin/reports", label: "Reports & Export Center", requiredPermissions: ["reports.export"], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/admin/schedules", label: "Timetable & Schedules", requiredPermissions: ["schedules.manage"], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/admin/resources", label: "Resource Library", requiredPermissions: ["resources.manage"], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/admin/research", label: "Research Workspace", requiredPermissions: ["research.manage"], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/admin/ai", label: "AI Operations Assistant", requiredPermissions: ["agents.execute"], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/admin/support", label: "Support Inbox", requiredPermissions: [], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/admin/notifications", label: "Notifications", requiredPermissions: [], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/admin/announcements", label: "Announcements", requiredPermissions: [], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/organization", label: "Organization Coordinator Dashboard", requiredPermissions: [], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/organization#approvals", label: "Student Approvals", requiredPermissions: ["students.approve"], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/organization/attendance", label: "Attendance & Progress", requiredPermissions: [], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/organization/certificates", label: "Certificate Distribution", requiredPermissions: ["certificates.distribute"], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/organization/reports", label: "Reports & Downloads", requiredPermissions: ["reports.export"], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/organization/schedules", label: "Academic Calendar", requiredPermissions: [], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/organization/resources", label: "Learning Resources", requiredPermissions: [], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/organization/research", label: "Research Projects", requiredPermissions: ["research.manage"], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/organization/ai", label: "AI Institution Assistant", requiredPermissions: ["agents.execute"], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/organization/support", label: "Organization Support", requiredPermissions: [], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/organization/notifications", label: "Notifications", requiredPermissions: [], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/organization/announcements", label: "Announcements", requiredPermissions: [], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/teacher", label: "Teacher Dashboard", requiredPermissions: [], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/assignments", label: "Assignments & Grading", requiredPermissions: ["assignments.grade"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/quizzes", label: "Question Bank & Quizzes", requiredPermissions: ["quizzes.create"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/attendance", label: "Live QR Attendance", requiredPermissions: ["attendance.start"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/attendance/lcd", label: "Projector Attendance Display", requiredPermissions: ["attendance.start"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/certificates", label: "Certificate Recommendations", requiredPermissions: ["certificates.recommend"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/reports", label: "Reports & Exports", requiredPermissions: ["reports.export"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/schedules", label: "My Timetable", requiredPermissions: ["schedules.manage"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/resources", label: "Resource Library", requiredPermissions: ["resources.manage"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/research", label: "Research Review Queue", requiredPermissions: ["research.review"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/ai", label: "AI Teaching Assistant", requiredPermissions: ["agents.execute"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/support", label: "Support Center", requiredPermissions: [], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/notifications", label: "Notifications", requiredPermissions: [], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/teacher/announcements", label: "Announcements", requiredPermissions: [], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/student", label: "Student Learning Dashboard", requiredPermissions: [], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/learning-path", label: "My Courses & Roadmap", requiredPermissions: ["courses.read"], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/assignments", label: "Assignments", requiredPermissions: [], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/quizzes", label: "Quizzes & Attempts", requiredPermissions: [], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/attendance", label: "QR Attendance", requiredPermissions: [], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/certificates", label: "My Certificates", requiredPermissions: [], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/reports", label: "My Learning Reports", requiredPermissions: ["reports.export"], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/schedules", label: "My Timetable", requiredPermissions: [], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/resources", label: "Learning Resources", requiredPermissions: [], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/research", label: "Research Contributions", requiredPermissions: ["research.contribute"], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/ai", label: "AI Learning Tutor", requiredPermissions: ["agents.execute"], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/support", label: "Support Center", requiredPermissions: [], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/notifications", label: "Notifications", requiredPermissions: [], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/student/announcements", label: "Announcements", requiredPermissions: [], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/super-admin/portfolio", label: "Portfolio Review", requiredPermissions: ["portfolios.review"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/admin/portfolio", label: "Portfolio Review", requiredPermissions: ["portfolios.review"], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/organization/portfolio", label: "Portfolio Review", requiredPermissions: ["portfolios.review"], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/teacher/portfolio", label: "Portfolio Review", requiredPermissions: ["portfolios.review"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/student/portfolio", label: "My Portfolio", requiredPermissions: ["portfolios.manage"], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/super-admin/discussions", label: "Course Discussions", requiredPermissions: ["discussions.view"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/admin/discussions", label: "Course Discussions", requiredPermissions: ["discussions.view"], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/organization/discussions", label: "Course Discussions", requiredPermissions: ["discussions.view"], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/teacher/discussions", label: "Course Discussions", requiredPermissions: ["discussions.view"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/student/discussions", label: "Course Discussions", requiredPermissions: ["discussions.view"], allowedRoles: ["STUDENT"] },
  { route: "/dashboard/super-admin/group-projects", label: "Group Projects", requiredPermissions: ["group_projects.view"], allowedRoles: ["SUPER_ADMIN"] },
  { route: "/dashboard/admin/group-projects", label: "Group Projects", requiredPermissions: ["group_projects.view"], allowedRoles: ["ADMIN"] },
  { route: "/dashboard/organization/group-projects", label: "Group Projects", requiredPermissions: ["group_projects.view"], allowedRoles: ["ORGANIZATION_COORDINATOR"] },
  { route: "/dashboard/teacher/group-projects", label: "Group Projects", requiredPermissions: ["group_projects.view"], allowedRoles: ["TEACHER"] },
  { route: "/dashboard/student/group-projects", label: "Group Projects", requiredPermissions: ["group_projects.view"], allowedRoles: ["STUDENT"] },
];

export const permissionCheckInputSchema = z.object({
  permissionKey: z.string().min(1),
  organizationId: z.string().uuid().nullable().optional(),
});

/**
 * Deterministic, deny-by-default RBAC & Resource-Scoped Authorization evaluator.
 * Explicit DENY overrides cannot be bypassed by broader role grants.
 */
export function evaluatePermission(
  subject: AuthorizationSubject,
  permissionKey: string,
  target: AuthorizationTarget = {}
): AuthorizationDecision {
  if (subject.accountStatus !== "ACTIVE") {
    return {
      allowed: false,
      reason: `Account status is ${subject.accountStatus}; active approval is required.`,
      matchedRule: "INACTIVE_ACCOUNT",
    };
  }

  if (!subject.emailVerified) {
    return {
      allowed: false,
      reason: "Email address is not verified.",
      matchedRule: "UNVERIFIED_EMAIL",
    };
  }

  const now = Date.now();
  const orgId = target.organizationId ?? null;

  // Explicit user DENY takes absolute precedence (even against broader role grants)
  const userDeny = subject.userOverrides.find(
    (o) =>
      o.permissionKey === permissionKey &&
      o.effect === "DENY" &&
      (!o.expiresAt || new Date(o.expiresAt).getTime() > now) &&
      (o.organizationId === null || o.organizationId === orgId)
  );
  if (userDeny) {
    return {
      allowed: false,
      reason: `Explicitly denied by user permission override for ${permissionKey}.`,
      matchedRule: "USER_EXPLICIT_DENY",
    };
  }

  const roleDeny = subject.roleGrants.find((grant) =>
    grant.deniedPermissions?.includes(permissionKey) &&
    (grant.organizationId === null || grant.organizationId === orgId)
  );
  if (roleDeny) {
    return {
      allowed: false,
      reason: `Explicitly denied by ${roleDeny.roleName ?? roleDeny.roleCode} role configuration for ${permissionKey}.`,
      matchedRule: "ROLE_EXPLICIT_DENY",
    };
  }

  const isSuperAdmin = subject.roleGrants.some((r) => r.roleCode === "SUPER_ADMIN");
  if (isSuperAdmin) {
    return {
      allowed: true,
      reason: "Authorized as active SUPER_ADMIN.",
      matchedRule: "SUPER_ADMIN",
    };
  }

  // Organization-level explicit DENY
  if (orgId) {
    const orgDeny = subject.organizationPermissions.find(
      (o) =>
        o.permissionKey === permissionKey &&
        o.effect === "DENY" &&
        o.organizationId === orgId
    );
    if (orgDeny) {
      return {
        allowed: false,
        reason: `Explicitly disabled for organization ${orgId} on ${permissionKey}.`,
        matchedRule: "ORG_EXPLICIT_DENY",
      };
    }
  }

  const enforceResourceScope = () => {
    const isTeacherOnly =
      subject.roleGrants.some((r) => r.roleCode === "TEACHER") &&
      !subject.roleGrants.some((r) => r.roleCode === "ADMIN" || r.roleCode === "ORGANIZATION_COORDINATOR");
    if (isTeacherOnly && target.teacherBatchAssigned === false) {
      return {
        allowed: false,
        reason: "Teacher is not assigned to the target batch.",
        matchedRule: "SCOPE_MISMATCH" as const,
      };
    }
    const isStudentOnly =
      subject.roleGrants.some((r) => r.roleCode === "STUDENT") &&
      !subject.roleGrants.some((r) => r.roleCode === "ADMIN" || r.roleCode === "ORGANIZATION_COORDINATOR" || r.roleCode === "TEACHER");
    if (isStudentOnly && target.studentEnrolled === false) {
      return {
        allowed: false,
        reason: "Student is not enrolled in the target course/batch.",
        matchedRule: "SCOPE_MISMATCH" as const,
      };
    }
    return null;
  };

  // Explicit user ALLOW
  const userAllow = subject.userOverrides.find(
    (o) =>
      o.permissionKey === permissionKey &&
      o.effect === "ALLOW" &&
      (!o.expiresAt || new Date(o.expiresAt).getTime() > now) &&
      (o.organizationId === null || o.organizationId === orgId)
  );
  if (userAllow) {
    const scopeMismatch = enforceResourceScope();
    if (scopeMismatch) return scopeMismatch;
    return {
      allowed: true,
      reason: `Granted by explicit user permission override for ${permissionKey}.`,
      matchedRule: "USER_EXPLICIT_ALLOW",
    };
  }

  // Organization-level ALLOW (only if user is an active member of that organization)
  if (orgId && subject.activeOrgMemberships.includes(orgId)) {
    const orgAllow = subject.organizationPermissions.find(
      (o) =>
        o.permissionKey === permissionKey &&
        o.effect === "ALLOW" &&
        o.organizationId === orgId
    );
    if (orgAllow) {
      const scopeMismatch = enforceResourceScope();
      if (scopeMismatch) return scopeMismatch;
      return {
        allowed: true,
        reason: `Granted via organization permission configuration for ${orgId}.`,
        matchedRule: "ORG_EXPLICIT_ALLOW",
      };
    }
  }

  // Role-based permission with tenant/org scope check
  const matchingRoleGrant = subject.roleGrants.find((grant) => {
    const hasPerm = grant.permissions.includes(permissionKey);
    if (!hasPerm) return false;
    if (grant.organizationId === null) {
      // Organization coordinators are strictly isolated to their active org memberships
      if (grant.roleCode === "ORGANIZATION_COORDINATOR" && orgId) {
        return subject.activeOrgMemberships.includes(orgId);
      }
      return true;
    }
    return orgId !== null && grant.organizationId === orgId;
  });

  if (matchingRoleGrant) {
    // Additional resource scope enforcement for Teacher / Student
    if (matchingRoleGrant.roleCode === "TEACHER" && target.teacherBatchAssigned === false) {
      return {
        allowed: false,
        reason: "Teacher is not assigned to the target batch.",
        matchedRule: "SCOPE_MISMATCH",
      };
    }
    if (matchingRoleGrant.roleCode === "STUDENT" && target.studentEnrolled === false) {
      return {
        allowed: false,
        reason: "Student is not enrolled in the target course/batch.",
        matchedRule: "SCOPE_MISMATCH",
      };
    }

    return {
      allowed: true,
      reason: `Granted by role ${matchingRoleGrant.roleName ?? matchingRoleGrant.roleCode}.`,
      matchedRule: "ROLE_PERMISSION",
    };
  }

  return {
    allowed: false,
    reason: `Permission ${permissionKey} denied by default.`,
    matchedRule: "DEFAULT_DENY",
  };
}

/**
 * Super Admin Permission Simulator: previews effective pages and actions
 * for any user or organization configuration without modifying database state.
 */
export function simulateEffectiveAccess(
  subject: AuthorizationSubject,
  allPermissionKeys: string[],
  organizationId: string | null = null
) {
  const permissionMatrix = allPermissionKeys.map((key) => ({
    key,
    ...evaluatePermission(subject, key, { organizationId }),
  }));

  const allowedSet = new Set(
    permissionMatrix.filter((p) => p.allowed).map((p) => p.key)
  );
  const roleCodes = new Set(subject.roleGrants.map((g) => g.roleCode));

  const accessiblePages = KNOWN_ROUTES_BY_PERMISSION.filter((page) => {
    if (subject.accountStatus !== "ACTIVE") return false;
    const roleMatches =
      roleCodes.has("SUPER_ADMIN") ||
      page.allowedRoles.some((r) => roleCodes.has(r));
    if (!roleMatches) return false;
    return page.requiredPermissions.every((req) => allowedSet.has(req));
  });

  return {
    userId: subject.userId,
    accountStatus: subject.accountStatus,
    organizationId,
    effectivePermissions: permissionMatrix,
    accessiblePages,
  };
}
