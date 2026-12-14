import crypto from "node:crypto";
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

type Row = Record<string, unknown>;
type Envelope = { version: number; updatedAt?: string; store: Row };

const currentStoreVersion = 17;
const orderedEntities = [
  "organizations", "users", "userSettings", "roles", "customRoles", "memberships", "policies", "courses", "modules", "lectures",
  "batches", "teacherAssignments", "enrollments", "scheduledClasses", "learningResources", "assignments", "submissions",
  "questions", "quizzes", "quizAttempts", "attendanceSessions", "attendanceRecords", "researchProjects", "researchTasks",
  "researchContributions", "researchReviews", "certificates", "certificateCorrections", "portfolios", "portfolioArtifacts", "announcements",
  "supportTickets", "supportTicketMessages", "notifications", "auditLogs",
  "discussionTopics", "discussionReplies", "discussionReports", "groupProjects", "projectGroups",
  "projectTasks", "projectResources", "projectContributions", "groupProjectSubmissions", "groupProjectIndividualScores",
];

const relationRules: Array<{ entity: string; field: string; target: string; nullable?: boolean; array?: boolean }> = [
  { entity: "users", field: "organizationId", target: "organizations", nullable: true },
  { entity: "userSettings", field: "userId", target: "users" },
  { entity: "courses", field: "organizationId", target: "organizations", nullable: true },
  { entity: "modules", field: "courseId", target: "courses" },
  { entity: "lectures", field: "moduleId", target: "modules" },
  { entity: "batches", field: "courseId", target: "courses" },
  { entity: "batches", field: "organizationIds", target: "organizations", array: true },
  { entity: "batches", field: "teacherIds", target: "users", array: true },
  { entity: "enrollments", field: "batchId", target: "batches" },
  { entity: "enrollments", field: "courseId", target: "courses" },
  { entity: "enrollments", field: "studentId", target: "users" },
  { entity: "enrollments", field: "organizationId", target: "organizations", nullable: true },
  { entity: "scheduledClasses", field: "batchId", target: "batches" },
  { entity: "scheduledClasses", field: "courseId", target: "courses" },
  { entity: "scheduledClasses", field: "teacherId", target: "users" },
  { entity: "assignments", field: "courseId", target: "courses" },
  { entity: "assignments", field: "batchId", target: "batches" },
  { entity: "submissions", field: "assignmentId", target: "assignments" },
  { entity: "submissions", field: "studentId", target: "users" },
  { entity: "questions", field: "courseId", target: "courses" },
  { entity: "quizzes", field: "courseId", target: "courses" },
  { entity: "quizAttempts", field: "quizId", target: "quizzes" },
  { entity: "quizAttempts", field: "studentId", target: "users" },
  { entity: "attendanceSessions", field: "batchId", target: "batches" },
  { entity: "attendanceSessions", field: "courseId", target: "courses" },
  { entity: "attendanceSessions", field: "teacherId", target: "users" },
  { entity: "attendanceRecords", field: "sessionId", target: "attendanceSessions" },
  { entity: "attendanceRecords", field: "studentId", target: "users" },
  { entity: "certificates", field: "reissuedFromId", target: "certificates", nullable: true },
  { entity: "certificateCorrections", field: "certificateId", target: "certificates" },
  { entity: "certificateCorrections", field: "requestedBy", target: "users" },
  { entity: "certificateCorrections", field: "reviewedBy", target: "users", nullable: true },
  { entity: "portfolios", field: "studentId", target: "users" },
  { entity: "portfolios", field: "courseId", target: "courses", nullable: true },
  { entity: "portfolioArtifacts", field: "portfolioId", target: "portfolios" },
  { entity: "portfolioArtifacts", field: "uploadedBy", target: "users" },
  { entity: "supportTickets", field: "requesterId", target: "users" },
  { entity: "supportTickets", field: "assignedTo", target: "users", nullable: true },
  { entity: "supportTicketMessages", field: "ticketId", target: "supportTickets" },
  { entity: "supportTicketMessages", field: "authorId", target: "users" },
  { entity: "notifications", field: "recipientUserId", target: "users" },
  { entity: "discussionTopics", field: "organizationId", target: "organizations" },
  { entity: "discussionTopics", field: "courseId", target: "courses" },
  { entity: "discussionTopics", field: "batchId", target: "batches", nullable: true },
  { entity: "discussionTopics", field: "lectureId", target: "lectures", nullable: true },
  { entity: "discussionTopics", field: "authorId", target: "users" },
  { entity: "discussionReplies", field: "topicId", target: "discussionTopics" },
  { entity: "discussionReplies", field: "authorId", target: "users" },
  { entity: "discussionReports", field: "topicId", target: "discussionTopics" },
  { entity: "discussionReports", field: "replyId", target: "discussionReplies", nullable: true },
  { entity: "discussionReports", field: "reportedBy", target: "users" },
  { entity: "groupProjects", field: "courseId", target: "courses" },
  { entity: "groupProjects", field: "batchId", target: "batches" },
  { entity: "groupProjects", field: "organizationIds", target: "organizations", array: true },
  { entity: "groupProjects", field: "teacherId", target: "users" },
  { entity: "projectGroups", field: "projectId", target: "groupProjects" },
  { entity: "projectGroups", field: "leaderUserId", target: "users" },
  { entity: "projectGroups", field: "memberUserIds", target: "users", array: true },
  { entity: "projectTasks", field: "projectId", target: "groupProjects" },
  { entity: "projectTasks", field: "groupId", target: "projectGroups" },
  { entity: "projectTasks", field: "assignedTo", target: "users" },
  { entity: "projectTasks", field: "createdBy", target: "users" },
  { entity: "projectResources", field: "projectId", target: "groupProjects" },
  { entity: "projectResources", field: "groupId", target: "projectGroups" },
  { entity: "projectResources", field: "createdBy", target: "users" },
  { entity: "projectContributions", field: "projectId", target: "groupProjects" },
  { entity: "projectContributions", field: "groupId", target: "projectGroups" },
  { entity: "projectContributions", field: "userId", target: "users" },
  { entity: "groupProjectSubmissions", field: "projectId", target: "groupProjects" },
  { entity: "groupProjectSubmissions", field: "groupId", target: "projectGroups" },
  { entity: "groupProjectSubmissions", field: "submittedBy", target: "users" },
  { entity: "groupProjectSubmissions", field: "gradedBy", target: "users", nullable: true },
  { entity: "groupProjectIndividualScores", field: "submissionId", target: "groupProjectSubmissions" },
  { entity: "groupProjectIndividualScores", field: "projectId", target: "groupProjects" },
  { entity: "groupProjectIndividualScores", field: "groupId", target: "projectGroups" },
  { entity: "groupProjectIndividualScores", field: "studentId", target: "users" },
  { entity: "groupProjectIndividualScores", field: "gradedBy", target: "users" },
];

function rows(store: Row, entity: string): Row[] {
  if (entity === "groupProjectIndividualScores") {
    return rows(store, "groupProjectSubmissions").flatMap((submission) => {
      const scores = submission.individualScores;
      if (!scores || typeof scores !== "object" || Array.isArray(scores)) return [];
      return Object.entries(scores as Row).map(([studentId, score]) => ({
        id: `${String(submission.id)}:${studentId}`,
        submissionId: submission.id,
        projectId: submission.projectId,
        groupId: submission.groupId,
        studentId,
        score,
        gradedBy: submission.gradedBy,
        gradedAt: submission.gradedAt,
      }));
    });
  }
  const value = store[entity];
  return Array.isArray(value) ? value.filter((row): row is Row => !!row && typeof row === "object" && !Array.isArray(row)) : [];
}

function idSet(store: Row, entity: string) {
  return new Set(rows(store, entity).map((item) => item.id).filter((id): id is string => typeof id === "string"));
}

function checkRelations(store: Row) {
  const failures: Array<{ entity: string; index: number; field: string; target: string }> = [];
  const sets = new Map<string, Set<string>>();
  for (const rule of relationRules) {
    if (!sets.has(rule.target)) sets.set(rule.target, idSet(store, rule.target));
    const targetIds = sets.get(rule.target)!;
    rows(store, rule.entity).forEach((item, index) => {
      const value = item[rule.field];
      if (rule.array) {
        if (!Array.isArray(value)) {
          failures.push({ entity: rule.entity, index, field: rule.field, target: rule.target });
          return;
        }
        for (const id of value) if (typeof id !== "string" || !targetIds.has(id)) failures.push({ entity: rule.entity, index, field: rule.field, target: rule.target });
        return;
      }
      if ((value === null || value === undefined || value === "") && rule.nullable) return;
      if (typeof value !== "string" || !targetIds.has(value)) failures.push({ entity: rule.entity, index, field: rule.field, target: rule.target });
    });
  }
  return failures;
}

function checkGroupProjectInvariants(store: Row) {
  const failures: Array<{ entity: string; id: string | null; rule: string }> = [];
  const users = new Map(rows(store, "users").map((item) => [String(item.id), item]));
  const projects = new Map(rows(store, "groupProjects").map((item) => [String(item.id), item]));
  const groups = new Map(rows(store, "projectGroups").map((item) => [String(item.id), item]));
  const groupMembers = new Map<string, Set<string>>();
  const allocated = new Set<string>();

  for (const group of groups.values()) {
    const groupId = String(group.id);
    const project = projects.get(String(group.projectId));
    if (!project) continue;
    const members = Array.isArray(group.memberUserIds) ? group.memberUserIds.filter((id): id is string => typeof id === "string") : [];
    const memberSet = new Set(members);
    groupMembers.set(groupId, memberSet);
    if (members.length !== memberSet.size) failures.push({ entity: "projectGroups", id: groupId, rule: "member_ids_unique" });
    if (typeof group.leaderUserId !== "string" || !memberSet.has(group.leaderUserId)) failures.push({ entity: "projectGroups", id: groupId, rule: "leader_is_member" });
    if (members.length > Number(project.groupSize)) failures.push({ entity: "projectGroups", id: groupId, rule: "group_size_limit" });
    const teamOrganizationIds = new Set<string | null>();
    for (const userId of members) {
      const allocationKey = `${project.id}:${userId}`;
      if (allocated.has(allocationKey)) failures.push({ entity: "projectGroups", id: groupId, rule: "student_allocated_once_per_project" });
      allocated.add(allocationKey);
      const user = users.get(userId);
      const enrollment = rows(store, "enrollments").find((candidate) => candidate.studentId === userId && candidate.batchId === project.batchId && candidate.courseId === project.courseId && candidate.status === "ACTIVE");
      const rawOrganizationId = enrollment?.organizationId ?? user?.organizationId ?? null;
      const organizationId = typeof rawOrganizationId === "string" ? rawOrganizationId : null;
      teamOrganizationIds.add(organizationId);
      const projectOrganizations = Array.isArray(project.organizationIds) ? project.organizationIds : [];
      if (!enrollment || typeof organizationId !== "string" || !projectOrganizations.includes(organizationId)) {
        failures.push({ entity: "projectGroups", id: groupId, rule: "member_has_scoped_active_enrollment" });
      }
    }
    if (teamOrganizationIds.size > 1) failures.push({ entity: "projectGroups", id: groupId, rule: "members_share_organization_scope" });
  }

  for (const task of rows(store, "projectTasks")) {
    if (groups.get(String(task.groupId))?.projectId !== task.projectId || !groupMembers.get(String(task.groupId))?.has(String(task.assignedTo))) {
      failures.push({ entity: "projectTasks", id: typeof task.id === "string" ? task.id : null, rule: "task_assignee_belongs_to_group" });
    }
  }
  for (const entity of ["projectResources", "projectContributions", "groupProjectSubmissions"]) {
    for (const item of rows(store, entity)) {
      if (groups.get(String(item.groupId))?.projectId !== item.projectId) {
        failures.push({ entity, id: typeof item.id === "string" ? item.id : null, rule: "record_group_matches_project" });
      }
    }
  }
  for (const contribution of rows(store, "projectContributions")) {
    if (!groupMembers.get(String(contribution.groupId))?.has(String(contribution.userId))) {
      failures.push({ entity: "projectContributions", id: typeof contribution.id === "string" ? contribution.id : null, rule: "contributor_belongs_to_group" });
    }
  }
  for (const submission of rows(store, "groupProjectSubmissions")) {
    const project = projects.get(String(submission.projectId));
    const groupId = String(submission.groupId);
    if (!groupMembers.get(groupId)?.has(String(submission.submittedBy))) {
      failures.push({ entity: "groupProjectSubmissions", id: typeof submission.id === "string" ? submission.id : null, rule: "submitter_belongs_to_group" });
    }
    const scores = submission.individualScores;
    if (scores && typeof scores === "object" && !Array.isArray(scores)) {
      for (const [userId, score] of Object.entries(scores as Row)) {
        if (!groupMembers.get(groupId)?.has(userId) || typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > Number(project?.maxMarks)) {
          failures.push({ entity: "groupProjectSubmissions", id: typeof submission.id === "string" ? submission.id : null, rule: "individual_score_belongs_to_group_and_maximum" });
        }
        if (project?.individualMarks !== true) failures.push({ entity: "groupProjectSubmissions", id: typeof submission.id === "string" ? submission.id : null, rule: "individual_scores_enabled" });
      }
    }
  }
  return failures;
}

function collectStorageKeys(value: unknown, found: Set<string>) {
  if (Array.isArray(value)) {
    for (const item of value) collectStorageKeys(item, found);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Row)) {
    if (key === "storageKey" && typeof child === "string") found.add(child);
    else collectStorageKeys(child, found);
  }
}

async function walkFiles(root: string, directory: string, output: string[]): Promise<void> {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) await walkFiles(root, absolutePath, output);
    else if (entry.isFile()) output.push(path.relative(root, absolutePath).split(path.sep).join("/"));
  }
}

async function hashFile(absolutePath: string) {
  const bytes = await readFile(absolutePath);
  return { sizeBytes: (await stat(absolutePath)).size, sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
}

function stripCredentialFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripCredentialFields);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value as Row)
    .filter(([key]) => !/(password|secret|credential|access.?token|refresh.?token|signing.?key)/i.test(key))
    .map(([key, child]) => [key, stripCredentialFields(child)]));
}

export async function runDemoMigrationDryRun(options: { snapshot?: boolean } = {}) {
  const projectRoot = process.cwd();
  const dataRoot = path.join(projectRoot, ".data");
  const sourcePath = path.join(dataRoot, "demo-store.json");
  const envelope = JSON.parse(await readFile(sourcePath, "utf8")) as Partial<Envelope>;
  if (!Number.isInteger(envelope.version) || !envelope.store || typeof envelope.store !== "object") {
    throw new Error("The persistent demo store has an unsupported envelope. No data was changed.");
  }
  const store = envelope.store as Row;
  const entityCounts = Object.fromEntries(orderedEntities.map((entity) => [entity, rows(store, entity).length]));
  const relationFailures = checkRelations(store);
  const domainFailures = checkGroupProjectInvariants(store);
  const referencedKeys = new Set<string>();
  collectStorageKeys(store, referencedKeys);

  const fileRoots = ["resources", "research-artifacts", "portfolio-artifacts"];
  const paths: string[] = [];
  for (const rootName of fileRoots) await walkFiles(dataRoot, path.join(dataRoot, rootName), paths);
  paths.sort();
  const files = await Promise.all(paths.map(async (relativePath) => {
    const info = await hashFile(path.join(dataRoot, relativePath));
    const storageKey = path.basename(relativePath);
    return { path: `.data/${relativePath}`, ...info, referencedByStore: referencedKeys.has(storageKey) };
  }));
  const missingFiles = [...referencedKeys].filter((key) => !files.some((file) => path.basename(file.path) === key));
  const hashGroups = new Map<string, number>();
  for (const file of files) hashGroups.set(file.sha256, (hashGroups.get(file.sha256) ?? 0) + 1);
  const duplicateFileGroups = [...hashGroups.values()].filter((count) => count > 1).length;
  const warnings = [
    "No Supabase connection, database import, or Storage upload is attempted by this utility.",
    "Demo passwords and secrets are excluded from snapshots and are never eligible for Auth migration.",
    "Learning-resource NOTE/URL/version scope still needs production schema parity with the local model.",
    "Supabase Auth identities must be provisioned separately; production notification, AI, and scheduled-job delivery are not included.",
  ];
  if (envelope.version !== currentStoreVersion) warnings.unshift(`Source store version ${envelope.version} differs from current version ${currentStoreVersion}; load and migrate it in the app before snapshotting.`);
  if (missingFiles.length) warnings.push(`${missingFiles.length} referenced local artifact file(s) are missing from the scanned private storage roots.`);
  if (duplicateFileGroups) warnings.push(`${duplicateFileGroups} duplicate SHA-256 file group(s) were found.`);

  const generatedAt = new Date().toISOString();
  const identityEntities = ["organizations", "users", "courses", "batches", "enrollments", "portfolios", "portfolioArtifacts", "researchProjects", "researchContributions", "certificates", "groupProjects", "projectGroups", "projectTasks", "projectResources", "projectContributions", "groupProjectSubmissions"];
  const migrationManifest = {
    format: "accountio-local-migration-manifest-v1",
    generatedAt,
    sourceStoreVersion: envelope.version,
    plannedTarget: "explicitly-approved-isolated-supabase-project-only",
    importExecuted: false,
    authenticationPasswordsIncluded: false,
    importOrder: orderedEntities,
    idMappings: identityEntities.flatMap((entity) => rows(store, entity)
      .filter((item) => typeof item.id === "string")
      .map((item) => ({ entity, sourceId: item.id, plannedTargetId: item.id })))
      .concat(rows(store, "userSettings")
        .filter((item) => typeof item.userId === "string")
        .map((item) => ({ entity: "userSettings", sourceId: item.userId, plannedTargetId: item.userId, targetTables: ["user_profiles", "user_preferences", "user_notification_preferences"] }))),
    recordCounts: entityCounts,
    files,
  };
  const report = {
    format: "accountio-local-migration-dry-run-v1",
    generatedAt,
    status: envelope.version === currentStoreVersion && relationFailures.length === 0 && domainFailures.length === 0 && missingFiles.length === 0 ? "READY_FOR_TARGET_REVIEW" : "REVIEW_REQUIRED",
    source: { path: ".data/demo-store.json", version: envelope.version, currentVersion: currentStoreVersion },
    recordCounts: entityCounts,
    relationshipChecks: { checkedRules: relationRules.length, failures: relationFailures.slice(0, 100), failureCount: relationFailures.length },
    domainChecks: { checkedRules: 7, failures: domainFailures.slice(0, 100), failureCount: domainFailures.length },
    files: { count: files.length, totalBytes: files.reduce((sum, file) => sum + file.sizeBytes, 0), referencedCount: files.filter((file) => file.referencedByStore).length, missingReferences: missingFiles, duplicateHashGroups: duplicateFileGroups },
    warnings,
    safety: { databaseConnected: false, rowsImported: 0, storageObjectsUploaded: 0, demoCredentialsMigrated: false, externalEffects: false },
  };

  const outputRoot = path.join(dataRoot, "migration");
  await mkdir(outputRoot, { recursive: true });
  const reportPath = path.join(outputRoot, "dry-run-report.json");
  const manifestPath = path.join(outputRoot, "migration-manifest.json");
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  await writeFile(manifestPath, `${JSON.stringify(migrationManifest, null, 2)}\n`, "utf8");

  let snapshotPath: string | null = null;
  if (options.snapshot) {
    const snapshotDir = path.join(dataRoot, "migration-snapshots", generatedAt.replace(/[:.]/g, "-"));
    await mkdir(snapshotDir, { recursive: true });
    snapshotPath = path.join(snapshotDir, "demo-store.snapshot.json");
    const sanitized = { ...envelope, store: stripCredentialFields(store) };
    await writeFile(snapshotPath, `${JSON.stringify(sanitized, null, 2)}\n`, "utf8");
    await copyFile(reportPath, path.join(snapshotDir, "dry-run-report.json"));
    await copyFile(manifestPath, path.join(snapshotDir, "migration-manifest.json"));
  }

  return {
    reportPath: path.relative(projectRoot, reportPath),
    manifestPath: path.relative(projectRoot, manifestPath),
    snapshotPath: snapshotPath ? path.relative(projectRoot, snapshotPath) : null,
    report,
  };
}

async function main() {
  const result = await runDemoMigrationDryRun({ snapshot: process.argv.includes("--snapshot") });
  const counts = Object.entries(result.report.recordCounts as Record<string, number>).filter(([, count]) => count > 0).map(([name, count]) => `${name}=${count}`).join(", ");
  process.stdout.write(`Offline migration dry run: ${result.report.status}\n`);
  process.stdout.write(`Store version: ${(result.report.source as { version: number }).version}; relationships with errors: ${(result.report.relationshipChecks as { failureCount: number }).failureCount}\n`);
  process.stdout.write(`Records: ${counts}\n`);
  process.stdout.write(`Files: ${(result.report.files as { count: number }).count}; missing references: ${(result.report.files as { missingReferences: string[] }).missingReferences.length}\n`);
  process.stdout.write(`Report: ${result.reportPath}\nManifest: ${result.manifestPath}\n`);
  if (result.snapshotPath) process.stdout.write(`Sanitized snapshot: ${result.snapshotPath}\n`);
  process.stdout.write("No database connection or import was performed.\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : "Migration dry run failed."}\n`);
    process.exitCode = 1;
  });
}
