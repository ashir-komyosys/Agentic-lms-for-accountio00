import crypto from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getServerEnv, isDemoAccountsEnabled, isMockDataEnabled, resolveBackendMode } from "@/lib/env";
import { evaluatePermission, type AuthorizationSubject } from "@/lib/rbac/engine";
import { resolveEffectivePolicy } from "@/lib/policy/engine";
import { evaluateLectureUnlock } from "@/lib/progression/engine";
import type { AppRoleCode } from "@/types/domain";
import type {
  DemoAssignment,
  DemoBatch,
  DemoCertificate,
  DemoCourse,
  DemoLecture,
  DemoModule,
  DemoOrganization,
  DemoQuestion,
  DemoQuiz,
  DemoQuizAttempt,
  DemoResearchContribution,
  DemoScheduleChangeRequest,
  DemoLearningResource,
  DemoStore,
  DemoSubmission,
  DemoUser,
  DemoUserSettings,
} from "./types";

const DEMO_ORG_IDS = {
  UAF: "11111111-1111-4111-8111-111111111101",
  GCUF: "11111111-1111-4111-8111-111111111102",
  FAST: "11111111-1111-4111-8111-111111111103",
};

const DEMO_USER_IDS = {
  SUPER_ADMIN: "22222222-2222-4222-8222-222222222201",
  ADMIN_1: "22222222-2222-4222-8222-222222222202",
  ADMIN_2: "22222222-2222-4222-8222-222222222203",
  COORD_UAF: "22222222-2222-4222-8222-222222222204",
  COORD_GCUF: "22222222-2222-4222-8222-222222222205",
  COORD_FAST: "22222222-2222-4222-8222-222222222206",
  TEACHER_1: "22222222-2222-4222-8222-222222222211",
  TEACHER_2: "22222222-2222-4222-8222-222222222212",
  TEACHER_3: "22222222-2222-4222-8222-222222222213",
  TEACHER_4: "22222222-2222-4222-8222-222222222214",
  TEACHER_5: "22222222-2222-4222-8222-222222222215",
  STUDENT_AHMED: "33333333-3333-4333-8333-333333330001",
  STUDENT_ALI: "33333333-3333-4333-8333-333333330036",
  STUDENT_SUSPENDED: "33333333-3333-4333-8333-333333339999",
};

function createDefaultUserSettings(user: DemoUser, now = new Date().toISOString()): DemoUserSettings {
  return {
    userId: user.id,
    displayName: user.fullName,
    biography: "",
    theme: "light",
    preferredLocale: "en",
    sidebarCollapsed: false,
    reducedMotion: false,
    notifications: {
      announcements: true,
      academicReminders: true,
      attendanceUpdates: true,
      gradeUpdates: true,
      researchUpdates: true,
      supportUpdates: true,
      simulatedEmail: false,
    },
    updatedAt: now,
  };
}

function buildDemoProjectGroups(projectId: string, students: Array<{ id: string; organizationId: string | null }>) {
  const cohorts = new Map<string, Array<{ id: string; organizationId: string | null }>>();
  for (const student of students) {
    const key = student.organizationId ?? "unassigned";
    cohorts.set(key, [...(cohorts.get(key) ?? []), student]);
  }
  const teams: Array<Array<{ id: string; organizationId: string | null }>> = [];
  for (const cohort of cohorts.values()) {
    const count = Math.ceil(cohort.length / 4);
    const balancedSize = Math.ceil(cohort.length / count);
    for (let index = 0; index < cohort.length; index += balancedSize) teams.push(cohort.slice(index, index + balancedSize));
  }
  return teams.map((members, index) => ({
    id: `fbfbfbfb-fbfb-4bfb-8bfb-${String(index + 1).padStart(12, "0")}`,
    projectId,
    name: `Capstone Team ${index + 1}`,
    leaderUserId: members[0].id,
    memberUserIds: members.map((member) => member.id),
  }));
}

const ROLE_DEFAULT_PERMS: Record<AppRoleCode, string[]> = {
  SUPER_ADMIN: ["*"],
  ADMIN: [
    "organizations.approve",
    "organizations.manage",
    "users.approve",
    "teachers.approve",
    "teachers.manage",
    "students.approve",
    "students.manage",
    "courses.create",
    "courses.publish",
    "batches.manage",
    "enrollments.manage",
    "schedules.manage",
    "resources.manage",
    "attendance.correct",
    "assignments.create",
    "assignments.grade",
    "submissions.download",
    "quizzes.create",
    "quizzes.grade",
    "quizzes.reset.approve",
    "reports.export",
    "certificates.prepare",
    "certificates.recommend",
    "research.manage",
    "research.review",
    "research.usage.authorize",
    "portfolios.review",
    "group_projects.view",
    "group_projects.manage",
    "group_projects.grade",
    "discussions.view",
    "discussions.create",
    "discussions.reply",
    "discussions.moderate",
    "discussions.report",
    "support.manage",
    "announcements.manage",
    "agents.execute",
  ],
  ORGANIZATION_COORDINATOR: [
    "students.approve",
    "students.manage",
    "reports.export",
    "certificates.distribute",
    "portfolios.review",
    "group_projects.view",
    "discussions.view",
    "discussions.create",
    "discussions.reply",
    "discussions.moderate",
    "discussions.report",
    "research.manage",
    "research.review",
    "support.manage",
    "announcements.manage",
    "agents.execute",
  ],
  TEACHER: [
    "courses.publish",
    "schedules.manage",
    "resources.manage",
    "attendance.start",
    "assignments.create",
    "assignments.grade",
    "submissions.download",
    "quizzes.create",
    "quizzes.grade",
    "reports.export",
    "certificates.recommend",
    "announcements.publish",
    "research.recommend",
    "research.review",
    "portfolios.review",
    "group_projects.view",
    "group_projects.manage",
    "group_projects.grade",
    "discussions.view",
    "discussions.create",
    "discussions.reply",
    "discussions.moderate",
    "discussions.report",
    "agents.execute",
  ],
  STUDENT: ["courses.read", "reports.export", "research.contribute", "portfolios.manage", "group_projects.view", "group_projects.contribute", "discussions.view", "discussions.create", "discussions.reply", "discussions.report", "agents.execute"],
  CUSTOM: [],
};

export const DEMO_PERMISSION_KEYS = [...new Set([
  ...Object.values(ROLE_DEFAULT_PERMS).flat(),
  "permissions.manage", "policies.manage", "research.recommend", "system.settings.manage",
])].filter((key) => key !== "*");

const FIRST_NAMES = [
  "Ahmed", "Ali", "Ayesha", "Fatima", "Hamza", "Zainab", "Bilal", "Hira", "Usman", "Mariam",
  "Saad", "Noor", "Hassan", "Sana", "Omar", "Iqra", "Talha", "Amna", "Faisal", "Maham",
];
const LAST_NAMES = [
  "Raza", "Tariq", "Khan", "Zafar", "Iqbal", "Siddiqui", "Mahmood", "Cheema", "Bajwa", "Qureshi",
];

function createInitialDemoStore(): DemoStore {
  const organizations: DemoOrganization[] = [
    {
      id: DEMO_ORG_IDS.UAF,
      name: "University of Agriculture Faisalabad (DCS PARS)",
      slug: "uaf-dcs-pars",
      shortCode: "UAF",
      organizationType: "UNIVERSITY",
      city: "Faisalabad",
      status: "ACTIVE",
      permissions: {
        "students.approve": "ALLOW",
        "quizzes.reset.approve": "ALLOW",
        "certificates.distribute": "ALLOW",
        "reports.export": "ALLOW",
      },
    },
    {
      id: DEMO_ORG_IDS.GCUF,
      name: "Government College University Faisalabad",
      slug: "gcuf-cs",
      shortCode: "GCUF",
      organizationType: "UNIVERSITY",
      city: "Faisalabad",
      status: "ACTIVE",
      permissions: {
        "students.approve": "ALLOW",
        "quizzes.reset.approve": "DENY",
        "certificates.distribute": "ALLOW",
        "reports.export": "ALLOW",
      },
    },
    {
      id: DEMO_ORG_IDS.FAST,
      name: "FAST National University of Computer & Emerging Sciences",
      slug: "fast-nuces-cfd",
      shortCode: "FAST",
      organizationType: "UNIVERSITY",
      city: "Chiniot-Faisalabad",
      status: "ACTIVE",
      permissions: {
        "students.approve": "ALLOW",
        "quizzes.reset.approve": "DENY",
        "certificates.distribute": "ALLOW",
        "reports.export": "ALLOW",
      },
    },
  ];

  const users: DemoUser[] = [
    {
      id: DEMO_USER_IDS.SUPER_ADMIN,
      email: "superadmin@demo.accountio.test",
      fullName: "Dr. Tariq Mehmood",
      phone: "+92 300 8400001",
      primaryRole: "SUPER_ADMIN",
      accountStatus: "ACTIVE",
      emailVerified: true,
      organizationId: null,
    },
    {
      id: DEMO_USER_IDS.ADMIN_1,
      email: "admin@demo.accountio.test",
      fullName: "Sanaullah Khan",
      phone: "+92 300 8400002",
      primaryRole: "ADMIN",
      accountStatus: "ACTIVE",
      emailVerified: true,
      organizationId: null,
    },
    {
      id: DEMO_USER_IDS.ADMIN_2,
      email: "admin2@demo.accountio.test",
      fullName: "Mehwish Aslam",
      phone: "+92 300 8400003",
      primaryRole: "ADMIN",
      accountStatus: "ACTIVE",
      emailVerified: true,
      organizationId: null,
    },
    {
      id: DEMO_USER_IDS.COORD_UAF,
      email: "uaf@demo.accountio.test",
      fullName: "Dr. Kamran Siddiqui (UAF)",
      phone: "+92 300 8400011",
      primaryRole: "ORGANIZATION_COORDINATOR",
      accountStatus: "ACTIVE",
      emailVerified: true,
      organizationId: DEMO_ORG_IDS.UAF,
    },
    {
      id: DEMO_USER_IDS.COORD_GCUF,
      email: "gcuf@demo.accountio.test",
      fullName: "Prof. Nadia Qureshi (GCUF)",
      phone: "+92 300 8400012",
      primaryRole: "ORGANIZATION_COORDINATOR",
      accountStatus: "ACTIVE",
      emailVerified: true,
      organizationId: DEMO_ORG_IDS.GCUF,
    },
    {
      id: DEMO_USER_IDS.COORD_FAST,
      email: "fast@demo.accountio.test",
      fullName: "Dr. Salman Cheema (FAST)",
      phone: "+92 300 8400013",
      primaryRole: "ORGANIZATION_COORDINATOR",
      accountStatus: "ACTIVE",
      emailVerified: true,
      organizationId: DEMO_ORG_IDS.FAST,
    },
    {
      id: DEMO_USER_IDS.TEACHER_1,
      email: "teacher1@demo.accountio.test",
      fullName: "Dr. Bilal Qureshi",
      phone: "+92 300 8400021",
      primaryRole: "TEACHER",
      accountStatus: "ACTIVE",
      emailVerified: true,
      organizationId: null,
    },
    {
      id: DEMO_USER_IDS.TEACHER_2,
      email: "teacher2@demo.accountio.test",
      fullName: "Engr. Hira Fatima",
      phone: "+92 300 8400022",
      primaryRole: "TEACHER",
      accountStatus: "ACTIVE",
      emailVerified: true,
      organizationId: null,
    },
    {
      id: DEMO_USER_IDS.TEACHER_3,
      email: "teacher3@demo.accountio.local",
      fullName: "Dr. Usman Bajwa",
      phone: "+92 300 8400023",
      primaryRole: "TEACHER",
      accountStatus: "ACTIVE",
      emailVerified: true,
      organizationId: null,
    },
    {
      id: DEMO_USER_IDS.TEACHER_4,
      email: "teacher4@demo.accountio.local",
      fullName: "Ayesha Zafar",
      phone: "+92 300 8400024",
      primaryRole: "TEACHER",
      accountStatus: "ACTIVE",
      emailVerified: true,
      organizationId: null,
    },
    {
      id: DEMO_USER_IDS.TEACHER_5,
      email: "teacher5@demo.accountio.local",
      fullName: "Hamza Mahmood",
      phone: "+92 300 8400025",
      primaryRole: "TEACHER",
      accountStatus: "ACTIVE",
      emailVerified: true,
      organizationId: null,
    },
  ];

  // Add 80 Pakistani students
  for (let i = 1; i <= 80; i++) {
    const orgCode = i <= 35 ? "UAF" : i <= 65 ? "GCUF" : "FAST";
    const orgId = DEMO_ORG_IDS[orgCode];
    const id =
      i === 1
        ? DEMO_USER_IDS.STUDENT_AHMED
        : i === 36
        ? DEMO_USER_IDS.STUDENT_ALI
        : `33333333-3333-4333-8333-33333333${String(i).padStart(4, "0")}`;
    const fname = i === 1 ? "Ahmed" : i === 36 ? "Ali" : FIRST_NAMES[i % FIRST_NAMES.length];
    const lname = i === 1 ? "Raza" : i === 36 ? "Tariq" : LAST_NAMES[i % LAST_NAMES.length];
    const email =
      i === 1
        ? "student1@demo.accountio.test"
        : i === 36
        ? "quizlocked@demo.accountio.test"
        : i === 2
        ? "student2@demo.accountio.test"
        : i === 3
        ? "student3@demo.accountio.test"
        : i === 4
        ? "completed@demo.accountio.test"
        : i === 77
        ? "pending@demo.accountio.test"
        : `student${String(i).padStart(2, "0")}@demo.accountio.local`;
    const isPending = i > 76;

    users.push({
      id,
      email,
      fullName: `${fname} ${lname}`,
      phone: `+92 301 ${String(1000000 + i)}`,
      primaryRole: "STUDENT",
      accountStatus: isPending ? "PENDING_APPROVAL" : "ACTIVE",
      emailVerified: true,
      organizationId: orgId,
      rollNumber: `2026-${orgCode}-${1000 + i}`,
      department: i % 2 === 0 ? "BS Computer Science" : "BS Software Engineering",
      semester: "6th",
    });
  }

  users.push({
    id: DEMO_USER_IDS.STUDENT_SUSPENDED,
    email: "suspended@demo.accountio.test",
    fullName: "Samina Demo (Suspended Student)",
    phone: "+92 300 8400099",
    primaryRole: "STUDENT",
    accountStatus: "SUSPENDED",
    emailVerified: true,
    organizationId: DEMO_ORG_IDS.FAST,
    rollNumber: "2026-FAST-1099",
    department: "BS Computer Science",
    semester: "6th",
  });

  const course1Id = "44444444-4444-4444-8444-444444444401";
  const course2Id = "44444444-4444-4444-8444-444444444402";
  const courses: DemoCourse[] = [
    {
      id: course1Id,
      slug: "applied-ai-ml-engineering",
      title: "Applied AI & Machine Learning Engineering",
      subtitle: "6-Month Cohort Program · Accountio AI Academy",
      description:
        "Comprehensive 24-week engineering program covering Python data pipelines, classical ML, deep learning, Urdu/English OCR, computer vision, and agentic systems.",
      durationWeeks: 24,
      totalSessions: 48,
      trainingHours: 144,
      status: "PUBLISHED",
      isFree: true,
      feeAmountPkr: 0,
      versionNumber: 1,
    },
    {
      id: course2Id,
      slug: "generative-ai-agentic-systems",
      title: "Generative AI & Agentic Systems",
      subtitle: "12-Week Specialization",
      description:
        "Tool-calling architectures, RAG evaluation, prompt-injection defense, and multi-agent orchestration.",
      durationWeeks: 12,
      totalSessions: 24,
      trainingHours: 72,
      status: "PUBLISHED",
      isFree: true,
      feeAmountPkr: 0,
      versionNumber: 1,
    },
  ];

  const moduleTitles = [
    "Module 1: Python & Engineering Foundations",
    "Module 2: Data Engineering & Annotation Pipelines",
    "Module 3: Classical Machine Learning & Evaluation",
    "Module 4: Deep Learning & Computer Vision",
    "Module 5: Natural Language Processing & OCR",
    "Module 6: Agentic AI Systems & Capstone Delivery",
  ];
  const modules: DemoModule[] = moduleTitles.map((title, idx) => ({
    id: `55555555-5555-4555-8555-55555555550${idx + 1}`,
    courseId: course1Id,
    moduleNumber: idx + 1,
    title,
    weekStart: idx * 4 + 1,
    weekEnd: (idx + 1) * 4,
  }));

  const lectureTopicNames = [
    "Python Tooling, Virtual Environments & Git Workflows",
    "NumPy Vectorization & Numerical Computing",
    "Pandas Data Wrangling & Cleaning Pipelines",
    "Exploratory Data Analysis & Quality Audits",
    "Dataset Design, Annotation Schemas & Labeling QA",
    "SQL & Analytical Storage for ML Engineers",
    "Probability, Linear Algebra & Optimization Intuition",
    "Supervised Learning: Linear & Logistic Models",
    "Decision Trees, Ensembles & Gradient Boosting",
    "Model Evaluation, Cross-Validation & Calibration",
    "Feature Engineering & Pipeline Serialization",
    "Experiment Tracking & Reproducible Baselines",
  ];

  const lectures: DemoLecture[] = [];
  for (let i = 1; i <= 48; i++) {
    const modIndex = Math.floor((i - 1) / 8);
    const id = `66666666-6666-4666-8666-66666666${String(i).padStart(4, "0")}`;
    const prevId = i > 1 ? `66666666-6666-4666-8666-66666666${String(i - 1).padStart(4, "0")}` : null;
    const title =
      lectureTopicNames[i - 1] ?? `Applied AI Engineering Session ${String(i).padStart(2, "0")}`;

    lectures.push({
      id,
      courseId: course1Id,
      moduleId: modules[modIndex].id,
      lectureNumber: i,
      weekNumber: Math.ceil(i / 2),
      title,
      summary: `Week ${Math.ceil(i / 2)} hands-on session covering ${title.toLowerCase()}.`,
      contentMarkdown: `### Learning Objectives\n- Understand core principles of **${title}**\n- Complete practical notebook exercises\n- Pass mandatory assessment checks to unlock the next session.`,
      durationMinutes: 180,
      prerequisiteLectureId: prevId,
      status: "PUBLISHED",
      resources: [
        {
          id: `res-${i}-1`,
          lectureId: id,
          resourceType: "SLIDES",
          title: `Lecture ${String(i).padStart(2, "0")} Slides.pdf`,
          urlOrPath: `lecture-materials/course-1/lecture-${i}-slides.pdf`,
          isRequired: true,
        },
        {
          id: `res-${i}-2`,
          lectureId: id,
          resourceType: "NOTEBOOK",
          title: `Lab_${String(i).padStart(2, "0")}_Notebook.ipynb`,
          urlOrPath: `lecture-materials/course-1/lab-${i}.ipynb`,
          isRequired: false,
        },
      ],
    });
  }

  const batch1Id = "77777777-7777-4777-8777-777777777701";
  const batches: DemoBatch[] = [
    {
      id: batch1Id,
      courseId: course1Id,
      code: "AI-ENG-B01",
      name: "AI Engineering Batch 01 (UAF · GCUF · FAST)",
      isMultiOrganization: true,
      organizationIds: [DEMO_ORG_IDS.UAF, DEMO_ORG_IDS.GCUF, DEMO_ORG_IDS.FAST],
      teacherIds: [DEMO_USER_IDS.TEACHER_1, DEMO_USER_IDS.TEACHER_2],
      startDate: "2026-09-01",
      endDate: "2027-02-28",
      status: "ACTIVE",
    },
  ];

  const activeStudents = users.filter((u) => u.primaryRole === "STUDENT" && u.accountStatus === "ACTIVE");
  const demoGroupProjectId = "fafafafa-fafa-4afa-8afa-fafafafafafa";
  const demoProjectGroups = buildDemoProjectGroups(demoGroupProjectId, activeStudents);
  const firstDemoProjectGroup = demoProjectGroups[0];
  const firstDemoProjectMemberId = firstDemoProjectGroup?.memberUserIds[0];
  const enrollments = activeStudents.map((s, idx) => ({
    id: `88888888-8888-4888-8888-88888888${String(idx + 1).padStart(4, "0")}`,
    batchId: batch1Id,
    courseId: course1Id,
    studentId: s.id,
    organizationId: s.organizationId,
    status: "ACTIVE" as const,
  }));

  const now = new Date();
  const inTwoHours = new Date(now.getTime() + 2 * 3600_000);
  const scheduledClasses = [
    {
      id: "99999999-9999-4999-8999-999999999901",
      batchId: batch1Id,
      courseId: course1Id,
      lectureId: lectures[2].id,
      teacherId: DEMO_USER_IDS.TEACHER_1,
      title: "Lecture 03: Pandas Data Wrangling & Cleaning Pipelines",
      sessionDate: now.toISOString().slice(0, 10),
      startsAt: now.toISOString(),
      endsAt: inTwoHours.toISOString(),
      deliveryMode: "IN_PERSON" as const,
      classroomLocation: "Accountio AI Lab · Block B",
      status: "IN_PROGRESS" as const,
    },
    {
      id: "99999999-9999-4999-8999-999999999902",
      batchId: batch1Id,
      courseId: course1Id,
      lectureId: lectures[3].id,
      teacherId: DEMO_USER_IDS.TEACHER_1,
      title: "Lecture 04: Exploratory Data Analysis & Quality Audits",
      sessionDate: new Date(now.getTime() + 2 * 86400_000).toISOString().slice(0, 10),
      startsAt: new Date(now.getTime() + 2 * 86400_000).toISOString(),
      endsAt: new Date(now.getTime() + 2 * 86400_000 + 2 * 3600_000).toISOString(),
      deliveryMode: "HYBRID" as const,
      classroomLocation: "Accountio AI Lab · Block B",
      status: "SCHEDULED" as const,
    },
  ];

  const activeSessionId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01";
  const attendanceSessions = [
    {
      id: activeSessionId,
      scheduledClassId: scheduledClasses[0].id,
      batchId: batch1Id,
      courseId: course1Id,
      lectureId: lectures[2].id,
      teacherId: DEMO_USER_IDS.TEACHER_1,
      sessionCode: "ATT-AIENG-03",
      status: "ACTIVE" as const,
      windowMinutes: 10,
      rotationSeconds: 30,
      lateGraceMinutes: 15,
      startedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 10 * 60_000).toISOString(),
      closedAt: null,
    },
  ];

  const attendanceRecords = activeStudents.slice(0, 20).map((s, idx) => ({
    id: `att-rec-${idx + 1}`,
    sessionId: activeSessionId,
    studentId: s.id,
    organizationId: s.organizationId,
    status: (idx % 7 === 0 ? "LATE" : "PRESENT") as "PRESENT" | "LATE",
    checkedInAt: now.toISOString(),
    checkInMethod: "QR_SCAN" as const,
  }));

  const assignment1Id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01";
  const assignment3Id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb03";
  const assignments: DemoAssignment[] = [
    {
      id: assignment1Id,
      courseId: course1Id,
      lectureId: lectures[0].id,
      batchId: batch1Id,
      title: "Environment Setup & Git Verification",
      assignmentType: "PROGRAMMING",
      instructionsMarkdown: "Configure Python 3.12 environment and submit environment verification report.",
      maxMarks: 100,
      dueAt: new Date(now.getTime() - 5 * 86400_000).toISOString(),
      isMandatory: true,
      referenceFiles: [{ name: "setup_checklist.pdf", sizeLabel: "240 KB" }],
      deliverables: [
        {
          id: "deliv-1-1",
          fieldKey: "env_report",
          label: "Environment Report (PDF)",
          allowedExtensions: ["pdf"],
          maxFileSizeMb: 10,
          isRequired: true,
        },
      ],
    },
    {
      id: assignment3Id,
      courseId: course1Id,
      lectureId: lectures[2].id,
      batchId: batch1Id,
      title: "Ledger Dataset Cleaning & Annotation Pipeline",
      assignmentType: "DATA_ANNOTATION",
      instructionsMarkdown:
        "Clean the provided ledger samples and submit structured annotations, quality report, and cleaned archive.",
      maxMarks: 100,
      dueAt: new Date(now.getTime() + 4 * 86400_000).toISOString(),
      isMandatory: true,
      referenceFiles: [
        { name: "ledger_images.zip", sizeLabel: "18.4 MB" },
        { name: "annotation_guidelines.pdf", sizeLabel: "1.1 MB" },
      ],
      deliverables: [
        {
          id: "deliv-3-1",
          fieldKey: "annotations_json",
          label: "annotations.json",
          allowedExtensions: ["json", "jsonl"],
          maxFileSizeMb: 25,
          isRequired: true,
        },
        {
          id: "deliv-3-2",
          fieldKey: "quality_report",
          label: "quality_report.xlsx",
          allowedExtensions: ["xlsx", "csv"],
          maxFileSizeMb: 15,
          isRequired: true,
        },
        {
          id: "deliv-3-3",
          fieldKey: "completed_dataset",
          label: "completed_dataset.zip",
          allowedExtensions: ["zip"],
          maxFileSizeMb: 100,
          isRequired: true,
        },
      ],
    },
  ];

  const submissions: DemoSubmission[] = [
    {
      id: "sub-ahmed-a3",
      assignmentId: assignment3Id,
      batchId: batch1Id,
      studentId: DEMO_USER_IDS.STUDENT_AHMED,
      organizationId: DEMO_ORG_IDS.UAF,
      status: "GRADED",
      currentVersion: 1,
      versions: [
        {
          versionNumber: 1,
          submittedAt: new Date(now.getTime() - 86400_000).toISOString(),
          isDraft: false,
          notes: "Completed all Urdu receipt annotations and validation checks.",
          files: [
            { fieldKey: "annotations_json", fileName: "annotations.json", sizeBytes: 420_512 },
            { fieldKey: "quality_report", fileName: "quality_report.xlsx", sizeBytes: 128_400 },
            { fieldKey: "completed_dataset", fileName: "completed_dataset.zip", sizeBytes: 8_420_000 },
          ],
        },
      ],
      score: 92,
      maxMarks: 100,
      feedback: "Clean schema validation and high inter-annotator consistency. Recommended for AI Munshi technical review.",
      rubricBreakdown: [
        { criterion: "Annotation Accuracy", score: 46, maxScore: 50 },
        { criterion: "Quality Report Completeness", score: 46, maxScore: 50 },
      ],
      gradedBy: DEMO_USER_IDS.TEACHER_1,
      gradedAt: new Date(now.getTime() - 43200_000).toISOString(),
    },
    {
      id: "sub-ali-a3",
      assignmentId: assignment3Id,
      batchId: batch1Id,
      studentId: DEMO_USER_IDS.STUDENT_ALI,
      organizationId: DEMO_ORG_IDS.GCUF,
      status: "SUBMITTED",
      currentVersion: 1,
      versions: [
        {
          versionNumber: 1,
          submittedAt: new Date(now.getTime() - 3600_000).toISOString(),
          isDraft: false,
          notes: "Initial submission for Lecture 03 assignment.",
          files: [
            { fieldKey: "annotations_json", fileName: "annotations.json", sizeBytes: 310_200 },
            { fieldKey: "quality_report", fileName: "quality_report.xlsx", sizeBytes: 98_100 },
            { fieldKey: "completed_dataset", fileName: "completed_dataset.zip", sizeBytes: 6_210_000 },
          ],
        },
      ],
      score: null,
      maxMarks: 100,
      feedback: null,
      rubricBreakdown: [],
      gradedBy: null,
      gradedAt: null,
    },
  ];

  const completedStudentId = users.find((user) => user.email === "completed@demo.accountio.test")!.id;
  submissions.push(
    {
      id: "sub-completed-a1",
      assignmentId: assignment1Id,
      batchId: batch1Id,
      studentId: completedStudentId,
      organizationId: DEMO_ORG_IDS.UAF,
      status: "GRADED",
      currentVersion: 1,
      versions: [{ versionNumber: 1, submittedAt: new Date(now.getTime() - 30 * 86400_000).toISOString(), isDraft: false, notes: "Completed environment setup and submitted the verification report.", files: [{ fieldKey: "env_report", fileName: "environment-report.pdf", sizeBytes: 240_000 }] }],
      score: 94,
      maxMarks: 100,
      feedback: "All required setup checks were completed.",
      rubricBreakdown: [{ criterion: "Environment verification", score: 47, maxScore: 50 }, { criterion: "Reproducibility notes", score: 47, maxScore: 50 }],
      gradedBy: DEMO_USER_IDS.TEACHER_1,
      gradedAt: new Date(now.getTime() - 29 * 86400_000).toISOString(),
    },
    {
      id: "sub-completed-a3",
      assignmentId: assignment3Id,
      batchId: batch1Id,
      studentId: completedStudentId,
      organizationId: DEMO_ORG_IDS.UAF,
      status: "GRADED",
      currentVersion: 1,
      versions: [{ versionNumber: 1, submittedAt: new Date(now.getTime() - 24 * 86400_000).toISOString(), isDraft: false, notes: "Submitted the cleaned dataset and validation report.", files: [{ fieldKey: "annotations_json", fileName: "annotations.json", sizeBytes: 420_512 }, { fieldKey: "quality_report", fileName: "quality_report.xlsx", sizeBytes: 128_400 }, { fieldKey: "completed_dataset", fileName: "completed_dataset.zip", sizeBytes: 8_420_000 }] }],
      score: 96,
      maxMarks: 100,
      feedback: "Excellent annotation quality and validation coverage.",
      rubricBreakdown: [{ criterion: "Annotation accuracy", score: 48, maxScore: 50 }, { criterion: "Validation report", score: 48, maxScore: 50 }],
      gradedBy: DEMO_USER_IDS.TEACHER_1,
      gradedAt: new Date(now.getTime() - 23 * 86400_000).toISOString(),
    }
  );

  const questions: DemoQuestion[] = [
    {
      id: "q-1",
      courseId: course1Id,
      topic: "Pandas Pipelines",
      difficulty: "EASY",
      questionType: "SINGLE_MCQ",
      prompt: "Which Pandas method prevents silent chained-assignment warnings when filtering and modifying columns?",
      marks: 25,
      options: [
        { key: "A", text: "df.loc[mask, col] = val", isCorrect: true },
        { key: "B", text: "df[mask][col] = val", isCorrect: false },
        { key: "C", text: "df.append(val)", isCorrect: false },
        { key: "D", text: "df.iteritems()", isCorrect: false },
      ],
      correctAnswer: "A",
      explanation: ".loc performs explicit single-step indexing without creating an intermediate copy.",
      reviewStatus: "APPROVED",
    },
    {
      id: "q-2",
      courseId: course1Id,
      topic: "Data Integrity",
      difficulty: "MEDIUM",
      questionType: "TRUE_FALSE",
      prompt: "Data leakage occurs when test-set statistics are included during training normalization.",
      marks: 25,
      options: [
        { key: "TRUE", text: "True", isCorrect: true },
        { key: "FALSE", text: "False", isCorrect: false },
      ],
      correctAnswer: "TRUE",
      explanation: "Scalers and imputers must always be fit strictly on training splits.",
      reviewStatus: "APPROVED",
    },
    {
      id: "q-3",
      courseId: course1Id,
      topic: "Annotation QA",
      difficulty: "MEDIUM",
      questionType: "SINGLE_MCQ",
      prompt: "Which file format preserves nested bounding-box coordinates and UTF-8 Urdu metadata cleanly?",
      marks: 25,
      options: [
        { key: "A", text: "JSONL / JSON", isCorrect: true },
        { key: "B", text: "BMP", isCorrect: false },
        { key: "C", text: "WAV", isCorrect: false },
        { key: "D", text: "INI", isCorrect: false },
      ],
      correctAnswer: "A",
      explanation: "JSON / JSONL natively supports UTF-8 text and structured hierarchical annotations.",
      reviewStatus: "APPROVED",
    },
    {
      id: "q-4",
      courseId: course1Id,
      topic: "Missing Values",
      difficulty: "HARD",
      questionType: "NUMERICAL",
      prompt: "If a dataset of 200 invoices has 30 missing tax fields, what is the missing percentage?",
      marks: 25,
      options: [],
      correctAnswer: "15",
      explanation: "30 / 200 * 100 = 15%.",
      reviewStatus: "APPROVED",
    },
  ];

  const quiz3Id = "cccccccc-cccc-4ccc-8ccc-cccccccccc03";
  const quizzes: DemoQuiz[] = [
    {
      id: quiz3Id,
      courseId: course1Id,
      lectureId: lectures[2].id,
      title: "Lecture 03 Assessment — Data Wrangling & Annotation QA",
      isMandatory: true,
      timeLimitMinutes: 20,
      questionIds: ["q-1", "q-2", "q-3", "q-4"],
    },
  ];

  // Ahmed passed with 85% (Lecture 04 unlocked). Ali failed 10 attempts (best 65%, Lecture 04 locked, pending reset).
  const quizAttempts: DemoQuizAttempt[] = [
    {
      id: "qa-ahmed-1",
      quizId: quiz3Id,
      studentId: DEMO_USER_IDS.STUDENT_AHMED,
      organizationId: DEMO_ORG_IDS.UAF,
      attemptNumber: 1,
      status: "GRADED",
      totalMarks: 100,
      earnedMarks: 85,
      scorePercentage: 85,
      passingPercentageSnapshot: 70,
      passed: true,
      startedAt: new Date(now.getTime() - 7200_000).toISOString(),
      submittedAt: new Date(now.getTime() - 6900_000).toISOString(),
      answers: { "q-1": "A", "q-2": "TRUE", "q-3": "A", "q-4": "15" },
    },
  ];

  for (let attempt = 1; attempt <= 10; attempt++) {
    const score = attempt === 7 ? 65 : 50 + (attempt % 3) * 5;
    quizAttempts.push({
      id: `qa-ali-${attempt}`,
      quizId: quiz3Id,
      studentId: DEMO_USER_IDS.STUDENT_ALI,
      organizationId: DEMO_ORG_IDS.GCUF,
      attemptNumber: attempt,
      status: "GRADED",
      totalMarks: 100,
      earnedMarks: score,
      scorePercentage: score,
      passingPercentageSnapshot: 70,
      passed: false,
      startedAt: new Date(now.getTime() - (12 - attempt) * 3600_000).toISOString(),
      submittedAt: new Date(now.getTime() - (12 - attempt) * 3600_000 + 600_000).toISOString(),
      answers: { "q-1": "A", "q-2": "FALSE", "q-3": "A", "q-4": "20" },
    });
  }

  quizAttempts.push({
    id: "qa-completed-1",
    quizId: quiz3Id,
    studentId: users.find((user) => user.email === "completed@demo.accountio.test")!.id,
    organizationId: DEMO_ORG_IDS.UAF,
    attemptNumber: 1,
    status: "GRADED",
    totalMarks: 100,
    earnedMarks: 94,
    scorePercentage: 94,
    passingPercentageSnapshot: 70,
    passed: true,
    startedAt: new Date(now.getTime() - 22 * 86400_000).toISOString(),
    submittedAt: new Date(now.getTime() - 22 * 86400_000 + 600_000).toISOString(),
    answers: { "q-1": "A", "q-2": "TRUE", "q-3": "A", "q-4": "15" },
  });

  const quizResetRequests = [
    {
      id: "qrr-ali-1",
      quizId: quiz3Id,
      studentId: DEMO_USER_IDS.STUDENT_ALI,
      organizationId: DEMO_ORG_IDS.GCUF,
      courseId: course1Id,
      bestScorePercentage: 65,
      lifetimeAttemptsAtRequest: 10,
      reason: "Reviewed data leakage concepts and completed extra practice exercises; requesting reset.",
      status: "PENDING" as const,
      additionalAttemptsGranted: null,
      reviewedBy: null,
      decisionReason: null,
      createdAt: new Date(now.getTime() - 1800_000).toISOString(),
    },
  ];

  const approvalRequests = [
    {
      id: "apr-qrr-ali",
      requestCode: "REQ-QRR-001",
      requestType: "QUIZ_RESET" as const,
      applicantUserId: DEMO_USER_IDS.STUDENT_ALI,
      organizationId: DEMO_ORG_IDS.GCUF,
      targetEntityId: "qrr-ali-1",
      title: "Quiz Reset Request — Ali Tariq (GCUF) · Lecture 03 Assessment",
      reason: "Exhausted 10/10 attempts (best 65%). GCUF lacks quiz reset permission; requires Accountio Admin/Super Admin.",
      status: "PENDING" as const,
      assignedReviewerRole: "ADMIN" as const,
      decisionReason: null,
      decidedBy: null,
      decidedAt: null,
      version: 1,
      createdAt: new Date(now.getTime() - 1800_000).toISOString(),
    },
    {
      id: "apr-stu-77",
      requestCode: "REQ-STU-077",
      requestType: "STUDENT_APPLICATION" as const,
      applicantUserId: users.find((user) => user.email === "pending@demo.accountio.test")!.id,
      organizationId: DEMO_ORG_IDS.FAST,
      targetEntityId: users.find((user) => user.email === "pending@demo.accountio.test")!.id,
      title: `Student Application — ${users.find((user) => user.email === "pending@demo.accountio.test")!.fullName} (FAST)`,
      reason: "Email verified; awaiting institutional affiliation verification.",
      status: "PENDING" as const,
      assignedReviewerRole: "ORGANIZATION_COORDINATOR" as const,
      decisionReason: null,
      decidedBy: null,
      decidedAt: null,
      version: 1,
      createdAt: new Date(now.getTime() - 7200_000).toISOString(),
    },
  ];

  const researchProjects = [
    {
      id: "rp-ai-munshi",
      slug: "ai-munshi",
      name: "AI Munshi",
      domain: "Document AI & Multilingual Accounting NLP",
      description:
        "Urdu handwriting recognition, OCR, receipt/invoice extraction, accounting datasets, and speech datasets.",
      governanceNotes: "Requires technical review and explicit contributor authorization before model training.",
    },
    {
      id: "rp-officesight",
      slug: "officesight",
      name: "OfficeSight",
      domain: "Computer Vision & Spatial Analytics",
      description:
        "Authorized image/video datasets, person detection, observable postures, and aggregate occupancy evaluation.",
      governanceNotes: "Authorized data only. Never infer employee focus, emotions, intentions, or productivity.",
    },
  ];

  const researchTasks = [
    {
      id: "rt-ai-munshi-uaf",
      projectId: "rp-ai-munshi",
      organizationId: DEMO_ORG_IDS.UAF,
      title: "Review bilingual retail receipt annotations",
      description: "Validate Urdu and English receipt text and field labels against the annotation guide. Use only the synthetic sample set provided for this task.",
      dueAt: new Date(now.getTime() + 7 * 86400_000).toISOString(),
      status: "OPEN" as const,
      createdBy: DEMO_USER_IDS.ADMIN_1,
      reviewerIds: [DEMO_USER_IDS.TEACHER_1],
      createdAt: new Date(now.getTime() - 3 * 86400_000).toISOString(),
    },
    {
      id: "rt-officesight-gcuf",
      projectId: "rp-officesight",
      organizationId: DEMO_ORG_IDS.GCUF,
      title: "Audit aggregate occupancy labels",
      description: "Review anonymized occupancy labels and report dataset quality issues. Do not infer identity, attention, emotion, intent, or productivity.",
      dueAt: new Date(now.getTime() + 10 * 86400_000).toISOString(),
      status: "OPEN" as const,
      createdBy: DEMO_USER_IDS.ADMIN_1,
      reviewerIds: [DEMO_USER_IDS.TEACHER_2],
      createdAt: new Date(now.getTime() - 2 * 86400_000).toISOString(),
    },
    {
      id: "rt-ai-munshi-speech-uaf",
      projectId: "rp-ai-munshi",
      organizationId: DEMO_ORG_IDS.UAF,
      title: "Check short Urdu speech transcripts",
      description: "Compare short synthetic speech samples with the supplied Urdu transcript and flag uncertain words for supervisor review.",
      dueAt: new Date(now.getTime() + 14 * 86400_000).toISOString(),
      status: "OPEN" as const,
      createdBy: DEMO_USER_IDS.ADMIN_1,
      reviewerIds: [DEMO_USER_IDS.TEACHER_1],
      createdAt: new Date(now.getTime() - 86400_000).toISOString(),
    },
  ];

  const researchContributions: DemoResearchContribution[] = [
    {
      id: "rc-1",
      projectId: "rp-ai-munshi",
      taskId: "rt-ai-munshi-uaf",
      contributorId: DEMO_USER_IDS.STUDENT_AHMED,
      organizationId: DEMO_ORG_IDS.UAF,
      assignmentId: assignment3Id,
      title: "Faisalabad Bilingual Retail Ledger Annotations v1.2",
      datasetVersion: "v1.2.0",
      annotationFormat: "COCO-JSON + UTF-8 Urdu Transcripts",
      evaluationMetrics: { cer: 0.042, fieldF1: 0.94, sampleCount: 420 },
      reviewStatus: "APPROVED" as const,
      usageAuthorized: true,
      usageAuthorizationScope: "Synthetic demo evaluation for the AI Munshi OCR benchmark.",
      usageAuthorizedBy: DEMO_USER_IDS.SUPER_ADMIN,
      usageAuthorizedAt: new Date(now.getTime() - 23000_000).toISOString(),
      termsAccepted: true,
      versionNumber: 1,
      artifactIds: [],
      technicalNotes: "Verified clean bounding boxes and valid Urdu Nastaliq ground truth.",
      reviewedBy: DEMO_USER_IDS.SUPER_ADMIN,
      createdAt: new Date(now.getTime() - 25000_000).toISOString(),
      updatedAt: new Date(now.getTime() - 25000_000).toISOString(),
    },
    {
      id: "rc-2",
      projectId: "rp-officesight",
      taskId: "rt-officesight-gcuf",
      contributorId: DEMO_USER_IDS.STUDENT_ALI,
      organizationId: DEMO_ORG_IDS.GCUF,
      assignmentId: null,
      title: "Classroom Aggregate Occupancy Benchmark (Anonymized)",
      datasetVersion: "v1.0.0",
      annotationFormat: "YOLO-v8 Keypoints (Aggregate Only)",
      evaluationMetrics: { mAP50: 0.89, sampleCount: 180 },
      reviewStatus: "UNDER_TECHNICAL_REVIEW" as const,
      usageAuthorized: false,
      usageAuthorizationScope: null,
      usageAuthorizedBy: null,
      usageAuthorizedAt: null,
      termsAccepted: false,
      versionNumber: 1,
      artifactIds: [],
      technicalNotes: "Pending privacy compliance check.",
      reviewedBy: null,
      createdAt: new Date(now.getTime() - 10000_000).toISOString(),
      updatedAt: new Date(now.getTime() - 10000_000).toISOString(),
    },
  ];

  const researchReviews: DemoStore["researchReviews"] = [
    { id: "rr-1", contributionId: "rc-1", reviewerId: DEMO_USER_IDS.SUPER_ADMIN, decision: "APPROVED", technicalNotes: "Verified labels and synthetic-data provenance. Usage approval remains a separately recorded decision.", createdAt: new Date(now.getTime() - 24000_000).toISOString() },
    { id: "rr-2", contributionId: "rc-2", reviewerId: DEMO_USER_IDS.TEACHER_2, decision: "UNDER_TECHNICAL_REVIEW", technicalNotes: "Checking privacy and aggregate-only labeling requirements.", createdAt: new Date(now.getTime() - 9000_000).toISOString() },
  ];
  const researchContributionVersions: DemoStore["researchContributionVersions"] = researchContributions.map((contribution) => ({
    id: `${contribution.id}-v1`, contributionId: contribution.id, versionNumber: 1, title: contribution.title,
    datasetVersion: contribution.datasetVersion, annotationFormat: contribution.annotationFormat,
    evaluationMetrics: { ...contribution.evaluationMetrics }, artifactIds: [], submittedBy: contribution.contributorId,
    termsAccepted: contribution.termsAccepted, createdAt: contribution.createdAt,
  }));

  const certificates: DemoCertificate[] = [
    {
      id: "cert-dev-0001",
      verificationCode: "ACC-CERT-DEV0001",
      studentId: users.find((user) => user.email === "completed@demo.accountio.test")!.id,
      organizationId: DEMO_ORG_IDS.UAF,
      courseId: course1Id,
      batchId: batch1Id,
      studentNameSnapshot: "Hamza Iqbal",
      organizationNameSnapshot: "University of Agriculture Faisalabad (DCS PARS)",
      courseTitleSnapshot: "Applied AI & Machine Learning Engineering",
      durationLabel: "6 Months (24 Weeks)",
      trainingHours: 144,
      completionDate: "2026-12-01",
      status: "DISTRIBUTED",
      distributionMode: "BOTH",
      issuedAt: new Date(now.getTime() - 86400_000).toISOString(),
      releasedToStudentAt: new Date(now.getTime() - 43200_000).toISOString(),
      revokedAt: null,
      revocationReason: null,
    },
    {
      id: "cert-dev-0002",
      verificationCode: "ACC-CERT-DEV0002",
      studentId: DEMO_USER_IDS.STUDENT_ALI,
      organizationId: DEMO_ORG_IDS.GCUF,
      courseId: course1Id,
      batchId: batch1Id,
      studentNameSnapshot: "Ali Tariq",
      organizationNameSnapshot: "Government College University Faisalabad",
      courseTitleSnapshot: "Applied AI & Machine Learning Engineering",
      durationLabel: "6 Months (24 Weeks)",
      trainingHours: 144,
      completionDate: "2026-12-01",
      status: "ELIGIBLE",
      distributionMode: null,
      issuedAt: null,
      releasedToStudentAt: null,
      revokedAt: null,
      revocationReason: null,
    },
  ];

  const activityCompletedLectureIds: Record<string, string[]> = {
    [DEMO_USER_IDS.STUDENT_AHMED]: [lectures[0].id, lectures[1].id, lectures[2].id],
    [DEMO_USER_IDS.STUDENT_ALI]: [lectures[0].id, lectures[1].id, lectures[2].id],
    [users.find((user) => user.email === "completed@demo.accountio.test")!.id]: lectures.map((lecture) => lecture.id),
  };

  return {
    users,
    userSettings: users.map((user) => createDefaultUserSettings(user, now.toISOString())),
    organizations,
    courses,
    modules,
    lectures,
    batches,
    enrollments,
    scheduledClasses,
    scheduleChangeRequests: [] as DemoScheduleChangeRequest[],
    learningResources: [] as DemoLearningResource[],
    attendanceSessions,
    attendanceRecords,
    assignments,
    submissions,
    questions,
    quizzes,
    quizAttempts,
    quizAttemptGrants: [
      { quizId: quiz3Id, studentId: DEMO_USER_IDS.STUDENT_AHMED, grantedAttempts: 10, reason: "Initial policy (10 attempts)" },
      { quizId: quiz3Id, studentId: DEMO_USER_IDS.STUDENT_ALI, grantedAttempts: 10, reason: "Initial policy (10 attempts)" },
    ],
    quizResetRequests,
    policyVersions: [],
    policyExceptions: [],
    approvalRequests,
    researchProjects,
    researchTasks,
    researchContributions,
    researchReviews,
    researchContributionVersions,
    researchArtifacts: [],
    aiAgentSessions: [],
    aiAgentMessages: [],
    aiToolExecutions: [],
    certificates,
    certificateCorrections: [],
    exportJobs: [
      {
        id: "exp-1",
        requestedBy: DEMO_USER_IDS.ADMIN_1,
        requestedRole: "ADMIN",
        organizationId: null,
        exportType: "FULL_PLATFORM_ZIP",
        format: "ZIP",
        status: "COMPLETED",
        fileName: "Accountio_Export_Batch01.zip",
        createdAt: new Date(now.getTime() - 3600_000).toISOString(),
        expiresAt: new Date(now.getTime() + 86400_000).toISOString(),
      },
    ],
    auditLogs: [
      {
        id: "aud-1",
        actorUserId: DEMO_USER_IDS.SUPER_ADMIN,
        actorRole: "SUPER_ADMIN",
        organizationId: DEMO_ORG_IDS.UAF,
        action: "ORGANIZATION_PERMISSION_UPDATED",
        resourceType: "organization_permissions",
        resourceId: DEMO_ORG_IDS.UAF,
        outcome: "SUCCESS",
        details: { permission: "quizzes.reset.approve", effect: "ALLOW" },
        createdAt: new Date(now.getTime() - 10800_000).toISOString(),
      },
      {
        id: "aud-2",
        actorUserId: DEMO_USER_IDS.SUPER_ADMIN,
        actorRole: "SUPER_ADMIN",
        organizationId: DEMO_ORG_IDS.GCUF,
        action: "ORGANIZATION_PERMISSION_UPDATED",
        resourceType: "organization_permissions",
        resourceId: DEMO_ORG_IDS.GCUF,
        outcome: "SUCCESS",
        details: { permission: "quizzes.reset.approve", effect: "DENY" },
        createdAt: new Date(now.getTime() - 10700_000).toISOString(),
      },
    ],
    notifications: [
      {
        id: "notif-1",
        recipientUserId: DEMO_USER_IDS.STUDENT_ALI,
        category: "ACADEMIC_RECOVERY",
        title: "Quiz Attempts Exhausted on Lecture 03 Assessment",
        body: "You have used 10/10 attempts (best score 65%). Your reset request is under Accountio Admin review.",
        actionUrl: "/dashboard/student/quizzes",
        isRead: false,
        readAt: null,
        createdAt: new Date(now.getTime() - 1800_000).toISOString(),
      },
      {
        id: "notif-2",
        recipientUserId: DEMO_USER_IDS.STUDENT_AHMED,
        category: "PROGRESSION",
        title: "Lecture 04 Unlocked",
        body: "You passed Lecture 03 Assessment with 85% and submitted your assignment.",
        actionUrl: "/dashboard/student/learning-path",
        isRead: false,
        readAt: null,
        createdAt: new Date(now.getTime() - 6800_000).toISOString(),
      },
    ],
    announcements: [
      {
        id: "ann-welcome-2026",
        authorId: DEMO_USER_IDS.SUPER_ADMIN,
        organizationId: null,
        courseId: null,
        batchId: null,
        title: "Welcome to the Accountio learning community",
        body: "Your learning workspace brings classes, assessments, attendance and support together. Open your course roadmap to continue.",
        targetScope: "PLATFORM",
        status: "PUBLISHED",
        scheduledAt: null,
        publishedAt: new Date(now.getTime() - 2 * 86400_000).toISOString(),
        createdAt: new Date(now.getTime() - 2 * 86400_000).toISOString(),
        updatedAt: new Date(now.getTime() - 2 * 86400_000).toISOString(),
      },
    ],
    discussionTopics: [
      {
        id: "dddddddd-dddd-4ddd-8ddd-dddddddddd01",
        organizationId: DEMO_ORG_IDS.UAF,
        courseId: course1Id,
        batchId: batch1Id,
        lectureId: lectures[2].id,
        authorId: DEMO_USER_IDS.STUDENT_AHMED,
        title: "How should we validate OCR results across Urdu and English receipts?",
        body: "I have a first-pass extraction working. Which validation checks should I add before comparing the model output with the reference labels?",
        status: "OPEN",
        isPinned: false,
        createdAt: new Date(now.getTime() - 5 * 3600_000).toISOString(),
        updatedAt: new Date(now.getTime() - 2 * 3600_000).toISOString(),
      },
    ],
    discussionReplies: [
      {
        id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01",
        topicId: "dddddddd-dddd-4ddd-8ddd-dddddddddd01",
        authorId: DEMO_USER_IDS.TEACHER_1,
        body: "Compare normalized text and field-level precision/recall separately. Keep a small error review set so you can inspect failures by script and field type.",
        isInstructorResponse: true,
        isHidden: false,
        createdAt: new Date(now.getTime() - 2 * 3600_000).toISOString(),
      },
    ],
    discussionReports: [],
    groupProjects: [
      {
        id: demoGroupProjectId,
        courseId: course1Id,
        batchId: batch1Id,
        organizationIds: [...batches[0].organizationIds],
        teacherId: DEMO_USER_IDS.TEACHER_1,
        title: "Bilingual Receipt OCR Capstone",
        instructions: "Build and evaluate a bilingual OCR workflow using only the synthetic receipts supplied in the course resources. Record data handling choices, field-level evaluation, and individual contributions. Do not upload real receipts or personal records.",
        dueAt: new Date(now.getTime() + 21 * 86400_000).toISOString(),
        maxMarks: 100,
        groupSize: 4,
        allowLateSubmission: false,
        individualMarks: true,
        status: "PUBLISHED",
        createdAt: new Date(now.getTime() - 3 * 86400_000).toISOString(),
        updatedAt: new Date(now.getTime() - 3 * 86400_000).toISOString(),
      },
    ],
    projectGroups: demoProjectGroups,
    projectTasks: firstDemoProjectGroup && firstDemoProjectMemberId ? [{ id: "fcfcfcfc-fcfc-4cfc-8cfc-fcfcfcfcfc01", projectId: demoGroupProjectId, groupId: firstDemoProjectGroup.id, title: "Review OCR field-level precision", assignedTo: firstDemoProjectMemberId, status: "IN_PROGRESS", createdBy: DEMO_USER_IDS.TEACHER_1, createdAt: new Date(now.getTime() - 2 * 86400_000).toISOString(), updatedAt: new Date(now.getTime() - 3600_000).toISOString() }] : [],
    projectResources: firstDemoProjectGroup ? [{ id: "fdfdfdfd-fdfd-4dfd-8dfd-fdfdfdfdfd01", projectId: demoGroupProjectId, groupId: firstDemoProjectGroup.id, title: "Demo data handling reminder", kind: "NOTE", url: null, note: "Use synthetic course samples only. Do not upload real receipts, student records, or personal information.", createdBy: DEMO_USER_IDS.TEACHER_1, createdAt: new Date(now.getTime() - 3 * 86400_000).toISOString() }] : [],
    projectContributions: firstDemoProjectGroup && firstDemoProjectMemberId ? [{ id: "fefefefe-fefe-4efe-8efe-fefefefefe01", projectId: demoGroupProjectId, groupId: firstDemoProjectGroup.id, userId: firstDemoProjectMemberId, summary: "Prepared an evaluation checklist for comparing normalized text and extracted fields.", artifactUrl: null, createdAt: new Date(now.getTime() - 90 * 60_000).toISOString() }] : [],
    groupProjectSubmissions: firstDemoProjectGroup && firstDemoProjectMemberId ? [{ id: "ffffffff-ffff-4fff-8fff-fffffffff001", projectId: demoGroupProjectId, groupId: firstDemoProjectGroup.id, submittedBy: firstDemoProjectMemberId, summary: "Initial team prototype with a documented field-level evaluation plan and error review checklist.", artifactUrl: null, submittedAt: new Date(now.getTime() - 30 * 60_000).toISOString(), status: "SUBMITTED", score: null, individualScores: {}, feedback: null, gradedBy: null, gradedAt: null }] : [],
    supportTickets: [
      {
        id: "sup-1",
        ticketCode: "SUP-2026-01",
        requesterId: DEMO_USER_IDS.STUDENT_ALI,
        organizationId: DEMO_ORG_IDS.GCUF,
        category: "QUIZ_ISSUE",
        subject: "Need revision resources for Lecture 03 Data Leakage",
        description: "Looking for guided Urdu/English examples before my reset attempts.",
        priority: "NORMAL",
        status: "OPEN",
        assignedTo: null,
        createdAt: new Date(now.getTime() - 3600_000).toISOString(),
        updatedAt: new Date(now.getTime() - 3600_000).toISOString(),
      },
    ],
    supportTicketMessages: [],
    portfolios: [
      {
        id: "port-1",
        studentId: DEMO_USER_IDS.STUDENT_AHMED,
        courseId: course1Id,
        title: "Bilingual Urdu Receipt OCR & Ledger Validator",
        summary: "Structured annotation pipeline achieving 94% field extraction F1 on retail invoices.",
        verifiedSkills: ["Python", "Data Annotation QA", "OCR Pipelines"],
        repositoryUrl: "https://github.com/accountio-demo/urdu-ledger-ocr",
        isApproved: true,
        reviewStatus: "APPROVED",
        visibility: "PRIVATE",
        reviewedBy: DEMO_USER_IDS.TEACHER_1,
        reviewedAt: new Date(now.getTime() - 86400_000).toISOString(),
        reviewNotes: "Reviewed in the Accountio demo workspace.",
        createdAt: new Date(now.getTime() - 2 * 86400_000).toISOString(),
        updatedAt: new Date(now.getTime() - 86400_000).toISOString(),
      },
    ],
    portfolioArtifacts: [],
    financialRecords: [
      {
        id: "fin-1",
        organizationId: DEMO_ORG_IDS.UAF,
        studentId: DEMO_USER_IDS.STUDENT_AHMED,
        courseId: course1Id,
        recordType: "SCHOLARSHIP",
        amountPkr: 0,
        status: "WAIVED",
        invoiceNumber: "INV-ACC-2026-0001",
        notes: "100% Accountio AI Academy Cohort Scholarship (Free Cohort).",
      },
    ],
    userPermissionOverrides: [],
    permissionHistory: [],
    rolePermissionOverrides: [],
    rolePermissionHistory: [],
    customRoles: [],
    customRoleAssignments: [],
    customRoleHistory: [],
    permissionTemplates: [],
    permissionChangeSets: [],
    activityCompletedLectureIds,
  };
}

const DEMO_STORE_VERSION = 17;
const globalForDemo = globalThis as unknown as {
  __accountioDemoStore?: DemoStore;
  __accountioDemoPersistenceTimer?: ReturnType<typeof setTimeout>;
  __accountioDemoExitHookAttached?: boolean;
};

function demoStoreFilePath() {
  const isolatedTestStore = process.env.NODE_ENV === "test" || process.env.ACCOUNTIO_DEMO_DATA_TEST === "true";
  const testStoreKey = process.env.ACCOUNTIO_DEMO_TEST_STORE_KEY ?? String(process.pid);
  const fileName = isolatedTestStore ? `demo-store.test-${testStoreKey}.json` : "demo-store.json";
  return path.join(process.cwd(), ".data", fileName);
}

function persistDemoStoreNow() {
  if (process.env.NODE_ENV === "production" || !isMockDataEnabled()) return;
  const store = globalForDemo.__accountioDemoStore;
  if (!store) return;

  const filePath = demoStoreFilePath();
  const directory = path.dirname(filePath);
  mkdirSync(directory, { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  writeFileSync(
    temporaryPath,
    JSON.stringify({ version: DEMO_STORE_VERSION, updatedAt: new Date().toISOString(), store }, null, 2),
    "utf8"
  );
  renameSync(temporaryPath, filePath);
}

function queueDemoStorePersistence() {
  if (process.env.NODE_ENV === "production" || !isMockDataEnabled()) return;
  if (globalForDemo.__accountioDemoPersistenceTimer) return;
  globalForDemo.__accountioDemoPersistenceTimer = setTimeout(() => {
    globalForDemo.__accountioDemoPersistenceTimer = undefined;
    persistDemoStoreNow();
  }, 0);
}

function loadPersistedDemoStore(): DemoStore | null {
  if (process.env.NODE_ENV === "production" || !isMockDataEnabled()) return null;
  const filePath = demoStoreFilePath();
  if (!existsSync(filePath)) return null;

  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as {
    version?: number;
    store?: DemoStore;
  };
  if (!parsed.store || typeof parsed.store !== "object" || ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, DEMO_STORE_VERSION].includes(parsed.version ?? 0)) {
    throw new Error(
      `Unsupported Accountio demo data version in ${filePath}. Preserve the file and add a migration before loading it.`
    );
  }
  if ((parsed.version ?? 0) < DEMO_STORE_VERSION) {
    const previous = parsed.store as DemoStore;
    previous.userSettings ??= [];
    for (const user of previous.users) {
      const current = previous.userSettings.find((settings) => settings.userId === user.id);
      if (!current) {
        previous.userSettings.push(createDefaultUserSettings(user));
        continue;
      }
      const defaults = createDefaultUserSettings(user, current.updatedAt ?? new Date().toISOString());
      current.displayName ??= defaults.displayName;
      current.biography ??= defaults.biography;
      current.theme ??= defaults.theme;
      current.preferredLocale ??= defaults.preferredLocale;
      current.sidebarCollapsed ??= defaults.sidebarCollapsed;
      current.reducedMotion ??= defaults.reducedMotion;
      current.notifications ??= defaults.notifications;
      current.updatedAt ??= defaults.updatedAt;
    }
    previous.permissionHistory ??= [];
    previous.userPermissionOverrides ??= [];
    for (const entry of previous.permissionHistory) entry.reason ??= "Migrated from an earlier local demo data version.";
    for (const override of previous.userPermissionOverrides) override.expiresAt ??= null;
    if ((parsed.version ?? 0) < 3) {
      previous.rolePermissionOverrides ??= [];
      previous.rolePermissionHistory ??= [];
    }
    previous.scheduleChangeRequests ??= [];
    previous.learningResources ??= [];
    previous.permissionTemplates ??= [];
    previous.permissionChangeSets ??= [];
    previous.customRoles ??= [];
    previous.customRoleAssignments ??= [];
    previous.customRoleHistory ??= [];
    previous.supportTicketMessages ??= [];
    previous.discussionTopics ??= [];
    previous.discussionReplies ??= [];
    previous.discussionReports ??= [];
    previous.portfolioArtifacts ??= [];
    previous.groupProjects ??= [];
    previous.projectGroups ??= [];
    previous.projectTasks ??= [];
    previous.projectResources ??= [];
    previous.projectContributions ??= [];
    previous.groupProjectSubmissions ??= [];
    if (previous.groupProjects.length === 0) {
      const batch = previous.batches.find((item) => item.status === "ACTIVE");
      const course = batch && previous.courses.find((item) => item.id === batch.courseId);
      const teacherId = batch?.teacherIds.find((id) => previous.users.some((user) => user.id === id && user.accountStatus === "ACTIVE"));
      const students = batch ? previous.enrollments.filter((item) => item.batchId === batch.id && item.status === "ACTIVE").flatMap((item) => {
        const user = previous.users.find((candidate) => candidate.id === item.studentId && candidate.accountStatus === "ACTIVE");
        return user ? [{ id: user.id, organizationId: item.organizationId ?? user.organizationId }] : [];
      }) : [];
      if (batch && course && teacherId && students.length > 0) {
        const projectId = "fafafafa-fafa-4afa-8afa-fafafafafafa";
        const createdAt = new Date().toISOString();
        previous.groupProjects.push({ id: projectId, courseId: course.id, batchId: batch.id, organizationIds: [...batch.organizationIds], teacherId, title: "Bilingual Receipt OCR Capstone", instructions: "Use synthetic course examples only. Record field-level evaluation and each person's contribution. Do not upload real receipts or personal records.", dueAt: new Date(Date.now() + 21 * 86400_000).toISOString(), maxMarks: 100, groupSize: 4, allowLateSubmission: false, individualMarks: true, status: "PUBLISHED", createdAt, updatedAt: createdAt });
        const groups = buildDemoProjectGroups(projectId, students);
        previous.projectGroups.push(...groups);
        const firstGroup = groups[0];
        const firstMemberId = firstGroup?.memberUserIds[0];
        if (firstGroup && firstMemberId) {
          previous.projectTasks.push({ id: crypto.randomUUID(), projectId, groupId: firstGroup.id, title: "Review OCR field-level precision", assignedTo: firstMemberId, status: "IN_PROGRESS", createdBy: teacherId, createdAt, updatedAt: createdAt });
          previous.projectResources.push({ id: crypto.randomUUID(), projectId, groupId: firstGroup.id, title: "Synthetic data handling reminder", kind: "NOTE", url: null, note: "Use synthetic course samples only. Do not upload real receipts, student records, or personal information.", createdBy: teacherId, createdAt });
          previous.projectContributions.push({ id: crypto.randomUUID(), projectId, groupId: firstGroup.id, userId: firstMemberId, summary: "Prepared an evaluation checklist for comparing normalized text and extracted fields.", artifactUrl: null, createdAt });
          previous.groupProjectSubmissions.push({ id: crypto.randomUUID(), projectId, groupId: firstGroup.id, submittedBy: firstMemberId, summary: "Initial team prototype with a documented field-level evaluation plan and error review checklist.", artifactUrl: null, submittedAt: createdAt, status: "SUBMITTED", score: null, individualScores: {}, feedback: null, gradedBy: null, gradedAt: null });
        }
      }
    }
    for (const portfolio of previous.portfolios ?? []) {
      portfolio.reviewStatus ??= portfolio.isApproved ? "APPROVED" : "DRAFT";
      portfolio.visibility ??= "PRIVATE";
      portfolio.reviewedBy ??= null;
      portfolio.reviewedAt ??= null;
      portfolio.reviewNotes ??= null;
      portfolio.createdAt ??= new Date().toISOString();
      portfolio.updatedAt ??= portfolio.createdAt;
    }
    previous.announcements ??= [];
    for (const ticket of previous.supportTickets ?? []) {
      ticket.priority ??= "NORMAL";
      ticket.assignedTo ??= null;
      ticket.updatedAt ??= ticket.createdAt;
    }
    previous.researchTasks ??= [];
    previous.researchReviews ??= [];
    previous.researchContributionVersions ??= [];
    previous.researchArtifacts ??= [];
    previous.aiAgentSessions ??= [];
    previous.aiAgentMessages ??= [];
    previous.aiToolExecutions ??= [];
    previous.certificateCorrections ??= [];
    for (const certificate of previous.certificates ?? []) certificate.reissuedFromId ??= null;
    for (const resource of previous.learningResources) {
      resource.resourceType ??= "FILE";
      resource.resourceUrl ??= null;
      resource.noteContent ??= null;
    }
    for (const execution of previous.aiToolExecutions) {
      const legacyExecution = execution as { status: string };
      if (legacyExecution.status === "EXECUTED" && execution.resultSummary.draftOnly === true) legacyExecution.status = "DRAFT_SAVED";
    }
    if (previous.researchTasks.length === 0 && previous.researchProjects.length > 0) {
      const migratedAt = new Date().toISOString();
      previous.researchTasks.push(
        { id: "rt-ai-munshi-uaf", projectId: "rp-ai-munshi", organizationId: DEMO_ORG_IDS.UAF, title: "Review bilingual retail receipt annotations", description: "Validate Urdu and English receipt text and field labels against the annotation guide. Use only the synthetic sample set provided for this task.", dueAt: null, status: "OPEN", createdBy: DEMO_USER_IDS.ADMIN_1, reviewerIds: [DEMO_USER_IDS.TEACHER_1], createdAt: migratedAt },
        { id: "rt-officesight-gcuf", projectId: "rp-officesight", organizationId: DEMO_ORG_IDS.GCUF, title: "Audit aggregate occupancy labels", description: "Review anonymized occupancy labels and report dataset quality issues. Do not infer identity, attention, emotion, intent, or productivity.", dueAt: null, status: "OPEN", createdBy: DEMO_USER_IDS.ADMIN_1, reviewerIds: [DEMO_USER_IDS.TEACHER_2], createdAt: migratedAt },
        { id: "rt-ai-munshi-speech-uaf", projectId: "rp-ai-munshi", organizationId: DEMO_ORG_IDS.UAF, title: "Check short Urdu speech transcripts", description: "Compare short synthetic speech samples with the supplied Urdu transcript and flag uncertain words for supervisor review.", dueAt: null, status: "OPEN", createdBy: DEMO_USER_IDS.ADMIN_1, reviewerIds: [DEMO_USER_IDS.TEACHER_1], createdAt: migratedAt },
      );
    }
    for (const contribution of previous.researchContributions ?? []) {
      contribution.taskId ??= null;
      contribution.usageAuthorizationScope ??= null;
      contribution.usageAuthorizedBy ??= contribution.usageAuthorized ? contribution.reviewedBy : null;
      contribution.usageAuthorizedAt ??= contribution.usageAuthorized ? contribution.createdAt : null;
      contribution.termsAccepted ??= false;
      contribution.versionNumber ??= 1;
      contribution.artifactIds ??= [];
      contribution.updatedAt ??= contribution.createdAt;
      if (contribution.id === "rc-1") {
        contribution.taskId ??= "rt-ai-munshi-uaf";
        contribution.termsAccepted = true;
      }
      if (contribution.id === "rc-2") contribution.taskId ??= "rt-officesight-gcuf";
    }
    if (previous.researchContributionVersions.length === 0) {
      previous.researchContributionVersions.push(...previous.researchContributions.map((contribution) => ({
        id: `${contribution.id}-v1`, contributionId: contribution.id, versionNumber: contribution.versionNumber,
        title: contribution.title, datasetVersion: contribution.datasetVersion, annotationFormat: contribution.annotationFormat,
        evaluationMetrics: { ...contribution.evaluationMetrics }, artifactIds: [...contribution.artifactIds],
        submittedBy: contribution.contributorId, termsAccepted: contribution.termsAccepted, createdAt: contribution.createdAt,
      })));
    }
    if (previous.researchReviews.length === 0) {
      previous.researchReviews.push(...previous.researchContributions.filter((contribution) => contribution.reviewedBy).map((contribution) => ({
        id: `${contribution.id}-legacy-review`, contributionId: contribution.id, reviewerId: contribution.reviewedBy!,
        decision: (contribution.reviewStatus === "CHANGES_REQUESTED" || contribution.reviewStatus === "APPROVED" || contribution.reviewStatus === "REJECTED" ? contribution.reviewStatus : "UNDER_TECHNICAL_REVIEW") as DemoStore["researchReviews"][number]["decision"],
        technicalNotes: contribution.technicalNotes ?? "Legacy demonstration review record.", createdAt: contribution.updatedAt,
      })));
    }
    parsed.version = DEMO_STORE_VERSION;
    const migrationPath = `${filePath}.${process.pid}.migration.tmp`;
    writeFileSync(migrationPath, JSON.stringify({ ...parsed, updatedAt: new Date().toISOString() }, null, 2), "utf8");
    renameSync(migrationPath, filePath);
  }
  return parsed.store;
}

function withDemoStorePersistence<T extends object>(value: T, cache = new WeakMap<object, object>()): T {
  if (value === null || typeof value !== "object") return value;
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) return value;
  const cached = cache.get(value);
  if (cached) return cached as T;

  const proxy = new Proxy(value, {
    get(target, property, receiver) {
      const nested = Reflect.get(target, property, receiver);
      return nested !== null && typeof nested === "object"
        ? withDemoStorePersistence(nested as object, cache)
        : nested;
    },
    set(target, property, nextValue, receiver) {
      const previous = Reflect.get(target, property, receiver);
      const updated = Reflect.set(target, property, nextValue, receiver);
      if (updated && previous !== nextValue) queueDemoStorePersistence();
      return updated;
    },
    deleteProperty(target, property) {
      const existed = Reflect.has(target, property);
      const deleted = Reflect.deleteProperty(target, property);
      if (deleted && existed) queueDemoStorePersistence();
      return deleted;
    },
  });
  cache.set(value, proxy);
  return proxy;
}

export function flushDemoStorePersistence() {
  if (globalForDemo.__accountioDemoPersistenceTimer) {
    clearTimeout(globalForDemo.__accountioDemoPersistenceTimer);
    globalForDemo.__accountioDemoPersistenceTimer = undefined;
  }
  persistDemoStoreNow();
}

export function isDemoModeRuntimeActive(): boolean {
  const env = getServerEnv();
  return env.NODE_ENV !== "production" && resolveBackendMode(env) === "demo" && isMockDataEnabled(env);
}

export function isDemoAccountSelectorVisible(): boolean {
  if (process.env.NODE_ENV === "production") {
    return false;
  }
  return isDemoAccountsEnabled();
}

export function getDemoStore(): DemoStore {
  if (process.env.NODE_ENV === "production") {
    throw new Error("SECURITY_BLOCK: Demo store is forbidden in production.");
  }
  if (!globalForDemo.__accountioDemoStore) {
    if (!globalForDemo.__accountioDemoExitHookAttached) {
      process.once("exit", persistDemoStoreNow);
      globalForDemo.__accountioDemoExitHookAttached = true;
    }
    const persisted = loadPersistedDemoStore();
    globalForDemo.__accountioDemoStore = withDemoStorePersistence(persisted ?? createInitialDemoStore());
    if (!persisted) persistDemoStoreNow();
  }
  return globalForDemo.__accountioDemoStore;
}

export function getOrCreateDemoUserSettings(store: DemoStore, userId: string): DemoUserSettings | null {
  const user = store.users.find((candidate) => candidate.id === userId);
  if (!user) return null;
  let settings = store.userSettings.find((candidate) => candidate.userId === userId);
  if (!settings) {
    settings = createDefaultUserSettings(user);
    store.userSettings.push(settings);
  }
  return settings;
}

export function resetDemoStore(): DemoStore {
  if (process.env.NODE_ENV === "production") {
    throw new Error("SECURITY_BLOCK: Demo store cannot be reset in production.");
  }
  globalForDemo.__accountioDemoStore = withDemoStorePersistence(createInitialDemoStore());
  persistDemoStoreNow();
  return globalForDemo.__accountioDemoStore;
}

export function buildDemoAuthorizationSubject(
  store: DemoStore,
  user: DemoUser
): AuthorizationSubject {
  const org = user.organizationId
    ? store.organizations.find((o) => o.id === user.organizationId)
    : null;
  const organizationActive = !user.organizationId || org?.status === "ACTIVE";

  const orgPermissions = org && organizationActive
    ? Object.entries(org.permissions).map(([permissionKey, effect]) => ({
        permissionKey,
        organizationId: org.id,
        effect,
      }))
    : [];

  const userOverrides = (organizationActive ? store.userPermissionOverrides : [])
    .filter((o) => o.userId === user.id)
    .map((o) => ({
      permissionKey: o.permissionKey,
      organizationId: o.organizationId,
      effect: o.effect,
      expiresAt: o.expiresAt,
    }));

  const roleOverrides = store.rolePermissionOverrides.filter((item) =>
    item.roleCode === user.primaryRole &&
    (item.organizationId === null || item.organizationId === user.organizationId) &&
    (!item.expiresAt || new Date(item.expiresAt).getTime() > Date.now())
  );
  const roleAllows = organizationActive ? roleOverrides.filter((item) => item.effect === "ALLOW").map((item) => item.permissionKey) : [];
  const roleDenies = roleOverrides.filter((item) => item.effect === "DENY").map((item) => item.permissionKey);
  const basePermissions = (ROLE_DEFAULT_PERMS[user.primaryRole] ?? []).filter((key) => !roleDenies.includes(key));

  const userOrganizationIds = new Set(getDemoUserOrganizationIds(store, user));
  const now = Date.now();
  const customRoleGrants = store.customRoleAssignments.flatMap((assignment) => {
    if (assignment.userId !== user.id || assignment.revokedAt || !userOrganizationIds.has(assignment.organizationId)) return [];
    const startsAt = new Date(assignment.startsAt).getTime();
    const expiresAt = assignment.expiresAt ? new Date(assignment.expiresAt).getTime() : null;
    if (!Number.isFinite(startsAt) || startsAt > now || (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= now))) return [];
    const role = store.customRoles.find((candidate) => candidate.id === assignment.customRoleId && !candidate.isArchived);
    const orgForGrant = store.organizations.find((candidate) => candidate.id === assignment.organizationId && candidate.status === "ACTIVE");
    if (!role || !orgForGrant || role.baseRole !== user.primaryRole) return [];
    return [{
      roleCode: role.baseRole,
      roleName: role.name,
      customRoleId: role.id,
      organizationId: assignment.organizationId,
      permissions: role.permissions,
      deniedPermissions: role.deniedPermissions,
    }];
  });

  return {
    userId: user.id,
    accountStatus: organizationActive ? user.accountStatus : "SUSPENDED",
    emailVerified: user.emailVerified,
    roleGrants: [
      {
        roleCode: user.primaryRole,
        organizationId: user.organizationId,
        permissions: organizationActive ? [...new Set([...basePermissions, ...roleAllows])] : [],
        deniedPermissions: organizationActive ? roleDenies : [...DEMO_PERMISSION_KEYS],
      },
      ...customRoleGrants,
    ],
    activeOrgMemberships: user.organizationId && organizationActive ? [user.organizationId] : [],
    organizationPermissions: orgPermissions,
    userOverrides,
  };
}

export function getDemoUserOrganizationIds(store: DemoStore, user: DemoUser): string[] {
  const ids = new Set<string>();
  if (user.organizationId) ids.add(user.organizationId);

  if (user.primaryRole === "TEACHER") {
    for (const batch of store.batches) {
      if (batch.teacherIds.includes(user.id) && batch.status !== "ARCHIVED") {
        batch.organizationIds.forEach((id) => ids.add(id));
      }
    }
  }

  if (user.primaryRole === "STUDENT") {
    for (const enrollment of store.enrollments) {
      if (enrollment.studentId !== user.id || !["ACTIVE", "COMPLETED"].includes(enrollment.status)) continue;
      if (enrollment.organizationId) ids.add(enrollment.organizationId);
      else store.batches.find((batch) => batch.id === enrollment.batchId)?.organizationIds.forEach((id) => ids.add(id));
    }
  }

  return [...ids].filter((id) => store.organizations.some((organization) => organization.id === id && organization.status === "ACTIVE"));
}

export function getDemoAssignedCustomRoles(store: DemoStore, user: DemoUser) {
  const activeOrganizationIds = new Set(getDemoUserOrganizationIds(store, user));
  const now = Date.now();
  return store.customRoleAssignments.flatMap((assignment) => {
    if (assignment.userId !== user.id || assignment.revokedAt || !activeOrganizationIds.has(assignment.organizationId)) return [];
    const startsAt = new Date(assignment.startsAt).getTime();
    const expiresAt = assignment.expiresAt ? new Date(assignment.expiresAt).getTime() : null;
    if (!Number.isFinite(startsAt) || startsAt > now || (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= now))) return [];
    const role = store.customRoles.find((candidate) => candidate.id === assignment.customRoleId && !candidate.isArchived && candidate.baseRole === user.primaryRole);
    const organization = store.organizations.find((candidate) => candidate.id === assignment.organizationId && candidate.status === "ACTIVE");
    if (!role || !organization) return [];
    return [{ roleCode: role.baseRole, roleName: role.name, customRoleId: role.id, organizationId: organization.id, organizationName: organization.name }];
  });
}

export function evaluateDemoLectureProgression(
  store: DemoStore,
  studentId: string,
  courseId: string
) {
  const student = store.users.find((u) => u.id === studentId);
  const courseLectures = store.lectures
    .filter((l) => l.courseId === courseId)
    .sort((a, b) => a.lectureNumber - b.lectureNumber);

  const passingPct = Number(
    resolveEffectivePolicy("quiz.passing_percentage", store.policyVersions, store.policyExceptions, {
      organizationId: student?.organizationId,
      courseId,
      userId: studentId,
    }).value
  );
  const sequentialEnabled = Boolean(
    resolveEffectivePolicy("progression.sequential_enabled", store.policyVersions, store.policyExceptions, {
      organizationId: student?.organizationId,
      courseId,
      userId: studentId,
    }).value
  );
  const requireAssignmentSubmission = Boolean(
    resolveEffectivePolicy("progression.require_assignment_submission", store.policyVersions, store.policyExceptions, {
      organizationId: student?.organizationId,
      courseId,
      userId: studentId,
    }).value
  );
  const requireTeacherAssignmentApproval = Boolean(
    resolveEffectivePolicy(
      "progression.require_teacher_assignment_approval",
      store.policyVersions,
      store.policyExceptions,
      { organizationId: student?.organizationId, courseId, userId: studentId }
    ).value
  );
  const requireMandatoryQuizPass = Boolean(
    resolveEffectivePolicy("progression.require_mandatory_quiz_pass", store.policyVersions, store.policyExceptions, {
      organizationId: student?.organizationId,
      courseId,
      userId: studentId,
    }).value
  );
  const requireAttendance = Boolean(
    resolveEffectivePolicy("progression.require_attendance", store.policyVersions, store.policyExceptions, {
      organizationId: student?.organizationId,
      courseId,
      userId: studentId,
    }).value
  );

  const completedActivitySet = new Set(store.activityCompletedLectureIds[studentId] ?? []);

  return courseLectures.map((lecture, idx) => {
    const prev = idx > 0 ? courseLectures[idx - 1] : null;
    let prevMeta = null;

    if (prev) {
      const prevAssignments = store.assignments.filter((a) => a.lectureId === prev.id && a.isMandatory);
      const prevQuizzes = store.quizzes.filter((q) => q.lectureId === prev.id && q.isMandatory);

      const assignmentSubmitted =
        prevAssignments.length === 0 ||
        prevAssignments.every((a) =>
          store.submissions.some(
            (s) => s.assignmentId === a.id && s.studentId === studentId && s.status !== "DRAFT"
          )
        );

      const assignmentTeacherApproved =
        prevAssignments.length === 0 ||
        prevAssignments.every((a) =>
          store.submissions.some(
            (s) => s.assignmentId === a.id && s.studentId === studentId && s.status === "GRADED"
          )
        );

      let quizPassed = true;
      let bestQuizScorePct: number | null = null;
      if (prevQuizzes.length > 0) {
        for (const q of prevQuizzes) {
          const attempts = store.quizAttempts.filter(
            (qa) => qa.quizId === q.id && qa.studentId === studentId
          );
          if (attempts.length > 0) {
            bestQuizScorePct = Math.max(...attempts.map((a) => a.scorePercentage));
          }
          if (!attempts.some((a) => a.scorePercentage >= passingPct)) {
            quizPassed = false;
          }
        }
      }

      prevMeta = {
        lectureId: prev.id,
        lectureNumber: prev.lectureNumber,
        title: prev.title,
        activitiesCompleted: completedActivitySet.has(prev.id) || prev.lectureNumber <= 2,
        hasMandatoryAssignment: prevAssignments.length > 0,
        assignmentSubmitted,
        assignmentTeacherApproved,
        hasMandatoryQuiz: prevQuizzes.length > 0,
        quizPassed,
        bestQuizScorePct,
        attendanceSatisfied: true,
      };
    }

    const evaluation = evaluateLectureUnlock(
      {
        lectureId: lecture.id,
        lectureNumber: lecture.lectureNumber,
        title: lecture.title,
        status: lecture.status,
        prerequisiteLecture: prevMeta,
        hasAuthorizedProgressionException: false,
      },
      {
        sequentialEnabled,
        requireAssignmentSubmission,
        requireTeacherAssignmentApproval,
        requireMandatoryQuizPass,
        requireAttendance,
        quizPassingPercentage: passingPct,
      }
    );

    const isCompleted = completedActivitySet.has(lecture.id);

    return {
      lecture,
      unlocked: evaluation.unlocked,
      lockReasons: evaluation.lockReasons,
      isCompleted,
    };
  });
}

export function appendDemoAuditLog(
  store: DemoStore,
  params: {
    actorUserId: string | null;
    actorRole: AppRoleCode | null;
    organizationId?: string | null;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    outcome?: "SUCCESS" | "DENIED" | "ERROR";
    details?: Record<string, unknown>;
  }
) {
  store.auditLogs.unshift({
    id: `aud-${crypto.randomBytes(4).toString("hex")}`,
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    organizationId: params.organizationId ?? null,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId ?? null,
    outcome: params.outcome ?? "SUCCESS",
    details: params.details ?? {},
    createdAt: new Date().toISOString(),
  });
}

export function authorizeDemoUser(
  store: DemoStore,
  user: DemoUser,
  permissionKey: string,
  organizationId: string | null = null,
  extra?: { teacherBatchAssigned?: boolean; studentEnrolled?: boolean }
) {
  const subject = buildDemoAuthorizationSubject(store, user);
  return evaluatePermission(subject, permissionKey, {
    organizationId,
    teacherBatchAssigned: extra?.teacherBatchAssigned,
    studentEnrolled: extra?.studentEnrolled,
  });
}
