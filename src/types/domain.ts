export type AppRoleCode =
  | "SUPER_ADMIN"
  | "ADMIN"
  | "ORGANIZATION_COORDINATOR"
  | "TEACHER"
  | "STUDENT"
  | "CUSTOM";

export type AccountStatus =
  | "PENDING_EMAIL"
  | "PENDING_APPROVAL"
  | "INFO_REQUESTED"
  | "ACTIVE"
  | "SUSPENDED"
  | "REJECTED"
  | "ARCHIVED";

export type OrganizationStatus =
  | "PENDING_APPROVAL"
  | "INFO_REQUESTED"
  | "ACTIVE"
  | "SUSPENDED"
  | "REJECTED"
  | "ARCHIVED";

export type ApprovalStatus =
  | "PENDING"
  | "INFO_REQUESTED"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED";

export type PolicyScope =
  | "GLOBAL"
  | "ORGANIZATION"
  | "COURSE"
  | "BATCH"
  | "LECTURE"
  | "ASSESSMENT"
  | "INDIVIDUAL_EXCEPTION";

export interface AuthenticatedContext {
  userId: string;
  email: string;
  fullName: string;
  primaryRole: AppRoleCode;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  mfaEnabled: boolean;
  activeRole: AppRoleCode;
  activeOrganizationId: string | null;
  assignedRoles: Array<{
    roleCode: AppRoleCode;
    roleName: string;
    organizationId: string | null;
    organizationName: string | null;
  }>;
}
