import type { AccountStatus, AppRoleCode, ApprovalStatus, OrganizationStatus, PolicyScope } from "@/types/domain";
import type { PolicyExceptionRecord, PolicyVersionRecord } from "@/lib/policy/engine";

export interface DemoUser {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  primaryRole: AppRoleCode;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  organizationId: string | null;
  rollNumber?: string;
  department?: string;
  semester?: string;
}

export interface DemoUserSettings {
  userId: string;
  displayName: string;
  biography: string;
  theme: "light" | "dark" | "system";
  preferredLocale: "en" | "ur" | "roman-ur";
  sidebarCollapsed: boolean;
  reducedMotion: boolean;
  notifications: {
    announcements: boolean;
    academicReminders: boolean;
    attendanceUpdates: boolean;
    gradeUpdates: boolean;
    researchUpdates: boolean;
    supportUpdates: boolean;
    simulatedEmail: boolean;
  };
  updatedAt: string;
}

export interface DemoOrganization {
  id: string;
  name: string;
  slug: string;
  shortCode: string;
  organizationType: "UNIVERSITY" | "COLLEGE" | "INSTITUTE" | "ACADEMY" | "CORPORATE";
  city: string;
  status: OrganizationStatus;
  permissions: Record<string, "ALLOW" | "DENY">;
}

export interface DemoCourse {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  durationWeeks: number;
  totalSessions: number;
  trainingHours: number;
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
  isFree: boolean;
  feeAmountPkr: number;
  versionNumber: number;
}

export interface DemoModule {
  id: string;
  courseId: string;
  moduleNumber: number;
  title: string;
  weekStart: number;
  weekEnd: number;
}

export interface DemoLectureResource {
  id: string;
  lectureId: string;
  resourceType: "VIDEO" | "PDF" | "SLIDES" | "CODE" | "NOTEBOOK" | "DATASET" | "LINK";
  title: string;
  urlOrPath: string;
  isRequired: boolean;
}

export interface DemoLecture {
  id: string;
  courseId: string;
  moduleId: string;
  lectureNumber: number;
  weekNumber: number;
  title: string;
  summary: string;
  contentMarkdown: string;
  durationMinutes: number;
  prerequisiteLectureId: string | null;
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
  resources: DemoLectureResource[];
}

export interface DemoBatch {
  id: string;
  courseId: string;
  code: string;
  name: string;
  isMultiOrganization: boolean;
  organizationIds: string[];
  teacherIds: string[];
  startDate: string;
  endDate: string;
  status: "PLANNED" | "ACTIVE" | "COMPLETED" | "ARCHIVED";
}

export interface DemoEnrollment {
  id: string;
  batchId: string;
  courseId: string;
  studentId: string;
  organizationId: string | null;
  status: "PENDING" | "ACTIVE" | "COMPLETED" | "DROPPED";
}

export interface DemoScheduledClass {
  id: string;
  batchId: string;
  courseId: string;
  lectureId: string;
  teacherId: string;
  title: string;
  sessionDate: string;
  startsAt: string;
  endsAt: string;
  deliveryMode: "IN_PERSON" | "HYBRID" | "ONLINE";
  classroomLocation: string;
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
}

export interface DemoScheduleChangeRequest {
  id: string;
  classId: string;
  requestedBy: string;
  requestedStartsAt: string;
  requestedEndsAt: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  requestedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  decisionReason: string | null;
}

export interface DemoLearningResourceVersion {
  version: number;
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  createdAt: string;
  createdBy: string;
}

export interface DemoLearningResource {
  id: string;
  courseId: string;
  resourceType: "FILE" | "URL" | "NOTE";
  resourceUrl: string | null;
  noteContent: string | null;
  entityType: "COURSE" | "MODULE" | "WEEK" | "LECTURE" | "ASSIGNMENT";
  entityId: string;
  weekNumber: number | null;
  lectureId: string | null;
  assignmentId: string | null;
  category: string;
  description: string;
  ownerId: string;
  publicationStatus: "DRAFT" | "PUBLISHED";
  allowDownload?: boolean;
  isArchived: boolean;
  currentVersion: number;
  versions: DemoLearningResourceVersion[];
  createdAt: string;
  updatedAt: string;
}

export interface DemoAttendanceSession {
  id: string;
  scheduledClassId: string | null;
  batchId: string;
  courseId: string;
  lectureId: string | null;
  teacherId: string;
  sessionCode: string;
  status: "ACTIVE" | "CLOSED" | "CANCELLED";
  windowMinutes: number;
  rotationSeconds: number;
  lateGraceMinutes: number;
  startedAt: string;
  expiresAt: string;
  closedAt: string | null;
}

export interface DemoAttendanceRecord {
  id: string;
  sessionId: string;
  studentId: string;
  organizationId: string | null;
  status: "PRESENT" | "LATE" | "ABSENT" | "EXCUSED" | "MANUAL_PRESENT";
  checkedInAt: string | null;
  checkInMethod: "QR_SCAN" | "MANUAL" | "SYSTEM_FINALIZED";
  correctionReason?: string;
}

export interface DemoDeliverableSpec {
  id: string;
  fieldKey: string;
  label: string;
  allowedExtensions: string[];
  maxFileSizeMb: number;
  isRequired: boolean;
}

export interface DemoAssignment {
  id: string;
  courseId: string;
  lectureId: string;
  batchId: string;
  title: string;
  assignmentType: string;
  instructionsMarkdown: string;
  maxMarks: number;
  dueAt: string;
  isMandatory: boolean;
  referenceFiles: Array<{ name: string; sizeLabel: string; sizeBytes?: number; contentDataUrl?: string }>;
  deliverables: DemoDeliverableSpec[];
  status?: "DRAFT" | "PUBLISHED";
  allowLateSubmissions?: boolean;
  allowResubmission?: boolean;
  rubricCriteria?: Array<{ id: string; criterion: string; maxScore: number }>;
}

export interface DemoSubmissionVersion {
  versionNumber: number;
  submittedAt: string;
  isDraft: boolean;
  notes: string;
  files: Array<{ fieldKey: string; fileName: string; sizeBytes: number; contentDataUrl?: string }>;
}

export interface DemoSubmission {
  id: string;
  assignmentId: string;
  batchId: string;
  studentId: string;
  organizationId: string | null;
  status: "DRAFT" | "SUBMITTED" | "REVISION_REQUESTED" | "GRADED";
  currentVersion: number;
  versions: DemoSubmissionVersion[];
  score: number | null;
  maxMarks: number;
  feedback: string | null;
  rubricBreakdown: Array<{ criterion: string; score: number; maxScore: number }>;
  gradedBy: string | null;
  gradedAt: string | null;
}

export interface DemoQuestion {
  id: string;
  courseId: string;
  topic: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  questionType: "SINGLE_MCQ" | "MULTIPLE_MCQ" | "TRUE_FALSE" | "NUMERICAL" | "SHORT_ANSWER" | "SUBJECTIVE" | "CODING";
  prompt: string;
  marks: number;
  options: Array<{ key: string; text: string; isCorrect: boolean }>;
  correctAnswer: string;
  explanation: string;
  learningObjective?: string;
  reviewStatus: "APPROVED" | "PENDING_REVIEW";
  status?: "ACTIVE" | "ARCHIVED";
}

export interface DemoQuiz {
  id: string;
  courseId: string;
  lectureId: string;
  title: string;
  isMandatory: boolean;
  timeLimitMinutes: number;
  questionIds: string[];
  batchId?: string | null;
  status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  instructions?: string;
  maxMarks?: number;
  passingPercentage?: number;
  attemptLimit?: number;
}

export interface DemoQuizAttempt {
  id: string;
  quizId: string;
  studentId: string;
  organizationId: string | null;
  attemptNumber: number;
  status: "IN_PROGRESS" | "GRADED" | "SUBMITTED";
  totalMarks: number;
  earnedMarks: number;
  scorePercentage: number;
  passingPercentageSnapshot: number;
  passed: boolean;
  startedAt: string;
  submittedAt: string | null;
  answers: Record<string, string>;
  teacherFeedback?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
}

export interface DemoQuizResetRequest {
  id: string;
  quizId: string;
  studentId: string;
  organizationId: string | null;
  courseId: string;
  bestScorePercentage: number;
  lifetimeAttemptsAtRequest: number;
  reason: string;
  status: ApprovalStatus;
  additionalAttemptsGranted: number | null;
  reviewedBy: string | null;
  decisionReason: string | null;
  createdAt: string;
}

export interface DemoApprovalRequest {
  id: string;
  requestCode: string;
  requestType:
    | "ORGANIZATION_APPLICATION"
    | "TEACHER_APPLICATION"
    | "STUDENT_APPLICATION"
    | "QUIZ_RESET"
    | "PROGRESSION_EXCEPTION"
    | "ATTENDANCE_CORRECTION"
    | "CERTIFICATE_CORRECTION"
    | "SUPPORT_TICKET";
  applicantUserId: string;
  organizationId: string | null;
  targetEntityId: string;
  title: string;
  reason: string;
  status: ApprovalStatus;
  assignedReviewerRole: AppRoleCode;
  decisionReason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  version: number;
  createdAt: string;
}

export interface DemoResearchProject {
  id: string;
  slug: string;
  name: string;
  domain: string;
  description: string;
  governanceNotes: string;
}

export interface DemoResearchTask {
  id: string;
  projectId: string;
  organizationId: string;
  title: string;
  description: string;
  dueAt: string | null;
  status: "OPEN" | "CLOSED";
  createdBy: string;
  reviewerIds: string[];
  createdAt: string;
}

export interface DemoResearchContribution {
  id: string;
  projectId: string;
  taskId: string | null;
  contributorId: string;
  organizationId: string | null;
  assignmentId: string | null;
  title: string;
  datasetVersion: string;
  annotationFormat: string;
  evaluationMetrics: Record<string, string | number>;
  reviewStatus: "RECOMMENDED" | "UNDER_TECHNICAL_REVIEW" | "CHANGES_REQUESTED" | "APPROVED" | "REJECTED" | "ARCHIVED";
  usageAuthorized: boolean;
  usageAuthorizationScope: string | null;
  usageAuthorizedBy: string | null;
  usageAuthorizedAt: string | null;
  termsAccepted: boolean;
  versionNumber: number;
  artifactIds: string[];
  technicalNotes: string | null;
  reviewedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DemoResearchReview {
  id: string;
  contributionId: string;
  reviewerId: string;
  decision: "UNDER_TECHNICAL_REVIEW" | "CHANGES_REQUESTED" | "APPROVED" | "REJECTED";
  technicalNotes: string;
  createdAt: string;
}

export interface DemoResearchContributionVersion {
  id: string;
  contributionId: string;
  versionNumber: number;
  title: string;
  datasetVersion: string;
  annotationFormat: string;
  evaluationMetrics: Record<string, string | number>;
  artifactIds: string[];
  submittedBy: string;
  termsAccepted: boolean;
  createdAt: string;
}

export interface DemoResearchArtifact {
  id: string;
  contributionId: string;
  versionNumber: number;
  fileName: string;
  storageKey: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}

export interface DemoAgentSession {
  id: string;
  ownerUserId: string;
  roleCode: AppRoleCode;
  organizationId: string | null;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface DemoAgentMessage {
  id: string;
  sessionId: string;
  sender: "USER" | "ASSISTANT" | "TOOL";
  content: string;
  attachments: Array<{ fileName: string; sizeBytes: number }>;
  createdAt: string;
}

export interface DemoAgentToolExecution {
  id: string;
  sessionId: string;
  requesterId: string;
  toolName: string;
  requiredPermission: string;
  organizationId: string | null;
  proposedAction: string;
  status: "PENDING_CONFIRMATION" | "DRAFT_SAVED" | "DENIED";
  requiresHumanConfirmation: boolean;
  confirmedByUser: boolean | null;
  resultSummary: Record<string, unknown>;
  createdAt: string;
  decidedAt: string | null;
}

export interface DemoCertificate {
  id: string;
  verificationCode: string;
  studentId: string;
  organizationId: string | null;
  courseId: string;
  batchId: string;
  studentNameSnapshot: string;
  organizationNameSnapshot: string | null;
  courseTitleSnapshot: string;
  durationLabel: string;
  trainingHours: number;
  completionDate: string;
  status: "ELIGIBLE" | "RECOMMENDED" | "PREPARED" | "ISSUED" | "ALLOCATED" | "DISTRIBUTED" | "REVOKED";
  distributionMode: "SOFT_COPY" | "HARD_COPY" | "BOTH" | null;
  issuedAt: string | null;
  releasedToStudentAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  reissuedFromId?: string | null;
  recommendationReason?: string | null;
  eligibilitySnapshot?: {
    calculatedAt: string;
    policyVersionIds: string[];
    requirements: Array<{ key: string; label: string; current: string | number; required: string | number; passed: boolean; applicable: boolean }>;
    exceptionReason: string | null;
  };
}

export interface DemoCertificateCorrection {
  id: string;
  certificateId: string;
  requestedBy: string;
  requestedChanges: Partial<Pick<DemoCertificate, "studentNameSnapshot" | "organizationNameSnapshot" | "courseTitleSnapshot">>;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface DemoExportJob {
  id: string;
  requestedBy: string;
  requestedRole: AppRoleCode;
  organizationId: string | null;
  exportType: string;
  format: "PDF" | "XLSX" | "CSV" | "ZIP";
  status: "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED";
  fileName: string;
  createdAt: string;
  expiresAt: string;
}

export interface DemoAuditLog {
  id: string;
  actorUserId: string | null;
  actorRole: AppRoleCode | null;
  organizationId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: "SUCCESS" | "DENIED" | "ERROR";
  details: Record<string, unknown>;
  createdAt: string;
}

export interface DemoNotification {
  id: string;
  recipientUserId: string;
  category: string;
  title: string;
  body: string;
  actionUrl?: string | null;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface DemoAnnouncement {
  id: string;
  authorId: string;
  organizationId: string | null;
  courseId: string | null;
  batchId: string | null;
  title: string;
  body: string;
  targetScope: "PLATFORM" | "ORGANIZATION" | "COURSE" | "BATCH";
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
  scheduledAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DemoSupportTicket {
  id: string;
  ticketCode: string;
  requesterId: string;
  organizationId: string | null;
  category: "ACADEMIC" | "TECHNICAL" | "ATTENDANCE" | "QUIZ_ISSUE" | "CERTIFICATE" | "BILLING" | "OTHER";
  subject: string;
  description: string;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  status: "OPEN" | "IN_PROGRESS" | "WAITING_USER" | "RESOLVED" | "CLOSED";
  assignedTo: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DemoSupportTicketMessage {
  id: string;
  ticketId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface DemoDiscussionTopic {
  id: string;
  organizationId: string;
  courseId: string;
  batchId: string | null;
  lectureId: string | null;
  authorId: string;
  title: string;
  body: string;
  status: "OPEN" | "RESOLVED" | "ARCHIVED";
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DemoDiscussionReply {
  id: string;
  topicId: string;
  authorId: string;
  body: string;
  isInstructorResponse: boolean;
  isHidden: boolean;
  createdAt: string;
}

export interface DemoDiscussionReport {
  id: string;
  topicId: string;
  replyId: string | null;
  reportedBy: string;
  reason: string;
  status: "OPEN" | "DISMISSED" | "ACTIONED";
  reviewedBy: string | null;
  reviewedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
}

export interface DemoPortfolioItem {
  id: string;
  studentId: string;
  courseId: string;
  title: string;
  summary: string;
  verifiedSkills: string[];
  repositoryUrl: string;
  isApproved: boolean;
  reviewStatus: "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  visibility: "PRIVATE" | "ORGANIZATION" | "PUBLIC";
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DemoPortfolioArtifact {
  id: string;
  portfolioId: string;
  fileName: string;
  storageKey: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}

export interface DemoGroupProject {
  id: string;
  courseId: string;
  batchId: string;
  organizationIds: string[];
  teacherId: string;
  title: string;
  instructions: string;
  dueAt: string;
  maxMarks: number;
  groupSize: number;
  allowLateSubmission: boolean;
  individualMarks: boolean;
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  createdAt: string;
  updatedAt: string;
}

export interface DemoProjectGroup {
  id: string;
  projectId: string;
  name: string;
  leaderUserId: string;
  memberUserIds: string[];
}

export interface DemoProjectTask {
  id: string;
  projectId: string;
  groupId: string;
  title: string;
  assignedTo: string;
  status: "TODO" | "IN_PROGRESS" | "DONE";
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface DemoProjectResource {
  id: string;
  projectId: string;
  groupId: string;
  title: string;
  kind: "LINK" | "NOTE";
  url: string | null;
  note: string | null;
  createdBy: string;
  createdAt: string;
}

export interface DemoProjectContribution {
  id: string;
  projectId: string;
  groupId: string;
  userId: string;
  summary: string;
  artifactUrl: string | null;
  createdAt: string;
}

export interface DemoGroupProjectSubmission {
  id: string;
  projectId: string;
  groupId: string;
  submittedBy: string;
  summary: string;
  artifactUrl: string | null;
  submittedAt: string;
  status: "SUBMITTED" | "REVISION_REQUESTED" | "GRADED";
  score: number | null;
  individualScores: Record<string, number>;
  feedback: string | null;
  gradedBy: string | null;
  gradedAt: string | null;
}

export interface DemoFinancialRecord {
  id: string;
  organizationId: string | null;
  studentId: string | null;
  courseId: string | null;
  recordType: "COURSE_FEE" | "SCHOLARSHIP" | "FEE_WAIVER" | "INVOICE";
  amountPkr: number;
  status: "PENDING" | "PAID" | "WAIVED";
  invoiceNumber: string;
  notes: string;
}

export interface DemoStore {
  users: DemoUser[];
  userSettings: DemoUserSettings[];
  organizations: DemoOrganization[];
  courses: DemoCourse[];
  modules: DemoModule[];
  lectures: DemoLecture[];
  batches: DemoBatch[];
  enrollments: DemoEnrollment[];
  scheduledClasses: DemoScheduledClass[];
  scheduleChangeRequests: DemoScheduleChangeRequest[];
  learningResources: DemoLearningResource[];
  attendanceSessions: DemoAttendanceSession[];
  attendanceRecords: DemoAttendanceRecord[];
  assignments: DemoAssignment[];
  submissions: DemoSubmission[];
  questions: DemoQuestion[];
  quizzes: DemoQuiz[];
  quizAttempts: DemoQuizAttempt[];
  quizAttemptGrants: Array<{ quizId: string; studentId: string; grantedAttempts: number; reason: string }>;
  quizResetRequests: DemoQuizResetRequest[];
  policyVersions: PolicyVersionRecord[];
  policyExceptions: PolicyExceptionRecord[];
  approvalRequests: DemoApprovalRequest[];
  researchProjects: DemoResearchProject[];
  researchTasks: DemoResearchTask[];
  researchContributions: DemoResearchContribution[];
  researchReviews: DemoResearchReview[];
  researchContributionVersions: DemoResearchContributionVersion[];
  researchArtifacts: DemoResearchArtifact[];
  aiAgentSessions: DemoAgentSession[];
  aiAgentMessages: DemoAgentMessage[];
  aiToolExecutions: DemoAgentToolExecution[];
  certificates: DemoCertificate[];
  certificateCorrections: DemoCertificateCorrection[];
  exportJobs: DemoExportJob[];
  auditLogs: DemoAuditLog[];
  notifications: DemoNotification[];
  announcements: DemoAnnouncement[];
  supportTickets: DemoSupportTicket[];
  supportTicketMessages: DemoSupportTicketMessage[];
  discussionTopics: DemoDiscussionTopic[];
  discussionReplies: DemoDiscussionReply[];
  discussionReports: DemoDiscussionReport[];
  portfolios: DemoPortfolioItem[];
  portfolioArtifacts: DemoPortfolioArtifact[];
  groupProjects: DemoGroupProject[];
  projectGroups: DemoProjectGroup[];
  projectTasks: DemoProjectTask[];
  projectResources: DemoProjectResource[];
  projectContributions: DemoProjectContribution[];
  groupProjectSubmissions: DemoGroupProjectSubmission[];
  financialRecords: DemoFinancialRecord[];
  userPermissionOverrides: Array<{
    userId: string;
    permissionKey: string;
    organizationId: string | null;
    effect: "ALLOW" | "DENY";
    expiresAt: string | null;
  }>;
  permissionHistory: Array<{
    id: string;
    actorUserId: string;
    targetUserId: string;
    permissionKey: string;
    organizationId: string | null;
    effect: "ALLOW" | "DENY" | "INHERIT";
    expiresAt: string | null;
    reason: string;
    createdAt: string;
  }>;
  rolePermissionOverrides: Array<{
    roleCode: AppRoleCode;
    organizationId: string | null;
    permissionKey: string;
    effect: "ALLOW" | "DENY";
    expiresAt: string | null;
  }>;
  rolePermissionHistory: Array<{
    id: string;
    actorUserId: string;
    roleCode: AppRoleCode;
    organizationId: string | null;
    permissionKey: string;
    effect: "ALLOW" | "DENY" | "INHERIT";
    reason: string;
    createdAt: string;
  }>;
  customRoles: DemoCustomRole[];
  customRoleAssignments: DemoCustomRoleAssignment[];
  customRoleHistory: DemoCustomRoleHistory[];
  permissionTemplates: DemoPermissionTemplate[];
  permissionChangeSets: DemoPermissionChangeSet[];
  activityCompletedLectureIds: Record<string, string[]>; // studentId -> lectureIds
  policyScopeOverridesNote?: PolicyScope;
}

export type DemoCustomRoleBase = Exclude<AppRoleCode, "SUPER_ADMIN" | "CUSTOM">;

export interface DemoCustomRole {
  id: string;
  code: string;
  name: string;
  description: string;
  baseRole: DemoCustomRoleBase;
  permissions: string[];
  deniedPermissions: string[];
  isArchived: boolean;
  archivedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface DemoCustomRoleAssignment {
  id: string;
  customRoleId: string;
  userId: string;
  organizationId: string;
  assignedBy: string;
  startsAt: string;
  expiresAt: string | null;
  reason: string;
  assignedAt: string;
  revokedAt: string | null;
  revokedBy: string | null;
  revocationReason: string | null;
}

export interface DemoCustomRoleHistory {
  id: string;
  customRoleId: string;
  assignmentId: string | null;
  actorUserId: string;
  targetUserId: string | null;
  organizationId: string | null;
  action: "CREATED" | "UPDATED" | "DUPLICATED" | "ARCHIVED" | "RESTORED" | "ASSIGNED" | "REVOKED";
  reason: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface DemoPermissionTemplate {
  id: string;
  name: string;
  description: string;
  roleCode: Exclude<AppRoleCode, "SUPER_ADMIN">;
  organizationId: string | null;
  rules: Array<{ permissionKey: string; effect: "ALLOW" | "DENY" | "INHERIT" }>;
  isArchived: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface DemoPermissionChangeSet {
  id: string;
  templateId: string;
  roleCode: Exclude<AppRoleCode, "SUPER_ADMIN">;
  organizationId: string | null;
  affectedPermissionKeys: string[];
  beforeOverrides: Array<{ roleCode: AppRoleCode; organizationId: string | null; permissionKey: string; effect: "ALLOW" | "DENY"; expiresAt: string | null }>;
  appliedOverrides: Array<{ roleCode: AppRoleCode; organizationId: string | null; permissionKey: string; effect: "ALLOW" | "DENY"; expiresAt: string | null }>;
  actorUserId: string;
  reason: string;
  createdAt: string;
  rolledBackAt: string | null;
  rolledBackBy: string | null;
}
