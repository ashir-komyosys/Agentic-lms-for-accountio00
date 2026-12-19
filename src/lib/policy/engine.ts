import { z } from "zod";
import type { PolicyScope } from "@/types/domain";

export interface PolicyDefinition {
  key: string;
  category:
    | "QUIZ"
    | "PROGRESSION"
    | "ATTENDANCE"
    | "ASSIGNMENT"
    | "CERTIFICATION"
    | "REGISTRATION"
    | "AI_GOVERNANCE"
    | "SECURITY_INVARIANT";
  name: string;
  valueType: "INTEGER" | "NUMBER" | "BOOLEAN" | "STRING" | "JSON";
  defaultValue: unknown;
  isSecurityInvariant: boolean;
  allowLowerScopeOverride: boolean;
}

export interface PolicyVersionRecord {
  id: string;
  policyKey: string;
  versionNumber: number;
  scope: PolicyScope;
  scopeEntityId: string | null;
  value: unknown;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED" | "ROLLED_BACK";
  changeReason: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
}

export interface PolicyExceptionRecord {
  id: string;
  policyKey: string;
  userId: string;
  contextEntityId: string | null;
  overrideValue: unknown;
  reason: string;
  expiresAt: string | null;
  isActive: boolean;
}

export interface PolicyResolutionContext {
  organizationId?: string | null;
  courseId?: string | null;
  batchId?: string | null;
  lectureId?: string | null;
  assessmentId?: string | null;
  userId?: string | null;
  at?: Date;
}

export interface ResolvedPolicy {
  policyKey: string;
  value: unknown;
  resolvedScope: PolicyScope;
  policyVersionId: string | null;
  versionNumber: number;
  isSecurityInvariant: boolean;
}

/**
 * Authoritative default platform policies per Section 10 of specification.
 * Used as deterministic fallback if no published override exists in DB.
 */
export const DEFAULT_POLICY_CATALOG: Record<string, PolicyDefinition> = {
  "assignment.max_upload_mb": {
    key: "assignment.max_upload_mb",
    category: "ASSIGNMENT",
    name: "Maximum Assignment Upload Size (MB)",
    valueType: "INTEGER",
    defaultValue: 10,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "resource.max_upload_mb": {
    key: "resource.max_upload_mb",
    category: "ASSIGNMENT",
    name: "Maximum Learning Resource Upload Size (MB)",
    valueType: "INTEGER",
    defaultValue: 20,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "quiz.passing_percentage": {
    key: "quiz.passing_percentage",
    category: "QUIZ",
    name: "Quiz Passing Percentage",
    valueType: "NUMBER",
    defaultValue: 70,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "quiz.max_attempts": {
    key: "quiz.max_attempts",
    category: "QUIZ",
    name: "Maximum Quiz Attempts",
    valueType: "INTEGER",
    defaultValue: 10,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "quiz.reset_additional_attempts": {
    key: "quiz.reset_additional_attempts",
    category: "QUIZ",
    name: "Additional Attempts After Reset",
    valueType: "INTEGER",
    defaultValue: 10,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "progression.sequential_enabled": {
    key: "progression.sequential_enabled",
    category: "PROGRESSION",
    name: "Sequential Lecture Progression",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "progression.require_assignment_submission": {
    key: "progression.require_assignment_submission",
    category: "PROGRESSION",
    name: "Require Assignment Submission",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "progression.require_teacher_assignment_approval": {
    key: "progression.require_teacher_assignment_approval",
    category: "PROGRESSION",
    name: "Require Teacher Assignment Approval",
    valueType: "BOOLEAN",
    defaultValue: false,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "progression.require_mandatory_quiz_pass": {
    key: "progression.require_mandatory_quiz_pass",
    category: "PROGRESSION",
    name: "Require Passing Mandatory Quizzes",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "progression.require_attendance": {
    key: "progression.require_attendance",
    category: "PROGRESSION",
    name: "Require Attendance for Progression",
    valueType: "BOOLEAN",
    defaultValue: false,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "attendance.qr_window_minutes": {
    key: "attendance.qr_window_minutes",
    category: "ATTENDANCE",
    name: "Live QR Attendance Window (Minutes)",
    valueType: "INTEGER",
    defaultValue: 10,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "attendance.qr_rotation_seconds": {
    key: "attendance.qr_rotation_seconds",
    category: "ATTENDANCE",
    name: "QR Code Rotation Interval (Seconds)",
    valueType: "INTEGER",
    defaultValue: 30,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "attendance.late_grace_minutes": {
    key: "attendance.late_grace_minutes",
    category: "ATTENDANCE",
    name: "Late Attendance Grace Period (Minutes)",
    valueType: "INTEGER",
    defaultValue: 15,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "certification.min_attendance_percentage": {
    key: "certification.min_attendance_percentage",
    category: "CERTIFICATION",
    name: "Minimum Certification Attendance (%)",
    valueType: "NUMBER",
    defaultValue: 75,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "certification.required_lecture_completion_percentage": {
    key: "certification.required_lecture_completion_percentage",
    category: "CERTIFICATION",
    name: "Required Lecture Completion (%)",
    valueType: "NUMBER",
    defaultValue: 100,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "certification.mandatory_quiz_pass_required": {
    key: "certification.mandatory_quiz_pass_required",
    category: "CERTIFICATION",
    name: "Require Passing Mandatory Quizzes",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "certification.require_all_mandatory_requirements": {
    key: "certification.require_all_mandatory_requirements",
    category: "CERTIFICATION",
    name: "Require All Mandatory Work Resolved",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "certification.min_assignment_completion_percentage": {
    key: "certification.min_assignment_completion_percentage",
    category: "CERTIFICATION",
    name: "Minimum Assignment Completion (%)",
    valueType: "NUMBER",
    defaultValue: 80,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "certification.min_overall_marks_percentage": {
    key: "certification.min_overall_marks_percentage",
    category: "CERTIFICATION",
    name: "Minimum Overall Certification Marks (%)",
    valueType: "NUMBER",
    defaultValue: 60,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "certification.final_project_required": {
    key: "certification.final_project_required",
    category: "CERTIFICATION",
    name: "Final Project Requirement",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "certification.university_distribution_enabled": {
    key: "certification.university_distribution_enabled",
    category: "CERTIFICATION",
    name: "University Certificate Distribution",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: false,
    allowLowerScopeOverride: true,
  },
  "registration.student_approval_required": {
    key: "registration.student_approval_required",
    category: "REGISTRATION",
    name: "Student Registration Approval",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: false,
    allowLowerScopeOverride: false,
  },
  "registration.teacher_approval_required": {
    key: "registration.teacher_approval_required",
    category: "REGISTRATION",
    name: "Teacher Registration Approval",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: false,
    allowLowerScopeOverride: false,
  },
  "registration.organization_approval_required": {
    key: "registration.organization_approval_required",
    category: "REGISTRATION",
    name: "Organization Registration Approval",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: false,
    allowLowerScopeOverride: false,
  },
  "security.password_protection_required": {
    key: "security.password_protection_required",
    category: "SECURITY_INVARIANT",
    name: "Password & Credential Protection",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: true,
    allowLowerScopeOverride: false,
  },
  "security.tenant_isolation_required": {
    key: "security.tenant_isolation_required",
    category: "SECURITY_INVARIANT",
    name: "Multi-Tenant Organization Isolation",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: true,
    allowLowerScopeOverride: false,
  },
  "security.backend_authorization_required": {
    key: "security.backend_authorization_required",
    category: "SECURITY_INVARIANT",
    name: "Backend Authorization Enforcement",
    valueType: "BOOLEAN",
    defaultValue: true,
    isSecurityInvariant: true,
    allowLowerScopeOverride: false,
  },
};

const SCOPE_PRECEDENCE: Record<PolicyScope, number> = {
  INDIVIDUAL_EXCEPTION: 1,
  ASSESSMENT: 2,
  LECTURE: 3,
  BATCH: 4,
  COURSE: 5,
  ORGANIZATION: 6,
  GLOBAL: 7,
};

export const policyPublishSchema = z.object({
  policyKey: z.string().min(1),
  scope: z.enum([
    "GLOBAL",
    "ORGANIZATION",
    "COURSE",
    "BATCH",
    "LECTURE",
    "ASSESSMENT",
  ]),
  scopeEntityId: z.string().uuid().nullable().optional(),
  value: z.union([z.number(), z.boolean(), z.string(), z.record(z.string(), z.unknown())]),
  changeReason: z.string().min(5, "Change reason must be at least 5 characters."),
});

export function validatePolicyMutation(
  definition: PolicyDefinition,
  scope: PolicyScope,
  value: unknown
): { valid: boolean; error?: string } {
  if (definition.isSecurityInvariant) {
    if (scope !== "GLOBAL") {
      return {
        valid: false,
        error: `Security invariant ${definition.key} cannot be scoped below GLOBAL.`,
      };
    }
    if (value === false) {
      return {
        valid: false,
        error: `Security invariant ${definition.key} cannot be disabled.`,
      };
    }
  }

  if (!definition.allowLowerScopeOverride && scope !== "GLOBAL") {
    return {
      valid: false,
      error: `Policy ${definition.key} does not permit lower-scope overrides.`,
    };
  }

  if (definition.valueType === "INTEGER") {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
      return { valid: false, error: `${definition.key} requires a non-negative integer.` };
    }
  } else if (definition.valueType === "NUMBER") {
    if (typeof value !== "number" || Number.isNaN(value) || value < 0) {
      return { valid: false, error: `${definition.key} requires a non-negative number.` };
    }
    if (definition.key.includes("percentage") && value > 100) {
      return { valid: false, error: `${definition.key} cannot exceed 100%.` };
    }
  } else if (definition.valueType === "BOOLEAN") {
    if (typeof value !== "boolean") {
      return { valid: false, error: `${definition.key} requires a boolean.` };
    }
  }

  return { valid: true };
}

/**
 * Deterministic policy resolver mirroring SQL resolve_effective_policy().
 * Precedence: INDIVIDUAL_EXCEPTION -> ASSESSMENT -> LECTURE -> BATCH -> COURSE -> ORGANIZATION -> GLOBAL -> default.
 */
export function resolveEffectivePolicy(
  policyKey: string,
  versions: PolicyVersionRecord[],
  exceptions: PolicyExceptionRecord[],
  context: PolicyResolutionContext = {},
  catalog: Record<string, PolicyDefinition> = DEFAULT_POLICY_CATALOG
): ResolvedPolicy {
  const definition = catalog[policyKey];
  if (!definition) {
    throw new Error(`UNKNOWN_POLICY: Policy key "${policyKey}" is not registered.`);
  }

  const nowMs = (context.at ?? new Date()).getTime();

  // Security invariants cannot be overridden by lower scopes or exceptions
  if (definition.isSecurityInvariant) {
    const globalVer = versions
      .filter(
        (v) =>
          v.policyKey === policyKey &&
          v.scope === "GLOBAL" &&
          v.status === "PUBLISHED" &&
          new Date(v.effectiveFrom).getTime() <= nowMs &&
          (!v.effectiveUntil || new Date(v.effectiveUntil).getTime() > nowMs)
      )
      .sort((a, b) => b.versionNumber - a.versionNumber)[0];

    return {
      policyKey,
      value: globalVer ? globalVer.value : definition.defaultValue,
      resolvedScope: "GLOBAL",
      policyVersionId: globalVer?.id ?? null,
      versionNumber: globalVer?.versionNumber ?? 0,
      isSecurityInvariant: true,
    };
  }

  // 1. Check active Individual Exception
  if (context.userId && definition.allowLowerScopeOverride) {
    const contextIds = new Set(
      [
        context.assessmentId,
        context.lectureId,
        context.batchId,
        context.courseId,
        context.organizationId,
      ].filter(Boolean)
    );
    const exc = exceptions.find(
      (e) =>
        e.policyKey === policyKey &&
        e.userId === context.userId &&
        e.isActive &&
        (!e.expiresAt || new Date(e.expiresAt).getTime() > nowMs) &&
        (e.contextEntityId === null || contextIds.has(e.contextEntityId))
    );
    if (exc) {
      return {
        policyKey,
        value: exc.overrideValue,
        resolvedScope: "INDIVIDUAL_EXCEPTION",
        policyVersionId: null,
        versionNumber: 0,
        isSecurityInvariant: false,
      };
    }
  }

  // 2. Match published versions according to deterministic scope hierarchy
  const matching = versions
    .filter((v) => {
      if (v.policyKey !== policyKey || v.status !== "PUBLISHED") return false;
      if (new Date(v.effectiveFrom).getTime() > nowMs) return false;
      if (v.effectiveUntil && new Date(v.effectiveUntil).getTime() <= nowMs) return false;

      switch (v.scope) {
        case "ASSESSMENT":
          return Boolean(context.assessmentId && v.scopeEntityId === context.assessmentId);
        case "LECTURE":
          return Boolean(context.lectureId && v.scopeEntityId === context.lectureId);
        case "BATCH":
          return Boolean(context.batchId && v.scopeEntityId === context.batchId);
        case "COURSE":
          return Boolean(context.courseId && v.scopeEntityId === context.courseId);
        case "ORGANIZATION":
          return Boolean(context.organizationId && v.scopeEntityId === context.organizationId);
        case "GLOBAL":
          return v.scopeEntityId === null;
        default:
          return false;
      }
    })
    .sort((a, b) => {
      const scopeDiff = SCOPE_PRECEDENCE[a.scope] - SCOPE_PRECEDENCE[b.scope];
      if (scopeDiff !== 0) return scopeDiff;
      return b.versionNumber - a.versionNumber;
    });

  if (matching[0]) {
    return {
      policyKey,
      value: matching[0].value,
      resolvedScope: matching[0].scope,
      policyVersionId: matching[0].id,
      versionNumber: matching[0].versionNumber,
      isSecurityInvariant: false,
    };
  }

  return {
    policyKey,
    value: definition.defaultValue,
    resolvedScope: "GLOBAL",
    policyVersionId: null,
    versionNumber: 0,
    isSecurityInvariant: false,
  };
}
