export interface RegisteredPermission {
  key: string;
  label: string;
  categoryId: string;
  description: string;
  sensitive?: boolean;
  protectedOwnerOnly?: boolean;
}

export interface PermissionCategoryDef {
  id: string;
  title: string;
  subtitle: string;
}

export const PERMISSION_CATEGORIES: PermissionCategoryDef[] = [
  { id: "users", title: "User management", subtitle: "Provision, approve, edit, suspend, and archive accounts." },
  { id: "roles", title: "Role management", subtitle: "Assign roles, manage custom roles, and inspect role scopes." },
  { id: "organizations", title: "Organization management", subtitle: "Create, edit, approve, and manage institutions." },
  { id: "courses", title: "Course management", subtitle: "Create, view, publish, and maintain master courses." },
  { id: "curriculum", title: "Curriculum management", subtitle: "Author and organize sequential modules and lectures." },
  { id: "batches", title: "Batch management", subtitle: "Create cohorts and allocate partner institutions." },
  { id: "enrollments", title: "Enrollment management", subtitle: "Enroll and manage student cohort rosters." },
  { id: "teachers", title: "Teacher assignment", subtitle: "Manage teacher profiles, approvals, and batch assignments." },
  { id: "assignments", title: "Assignment management", subtitle: "Create, publish, and configure coursework deliverables." },
  { id: "submissions", title: "Submission management", subtitle: "Download, review, and grade student submissions." },
  { id: "quizzes", title: "Quiz management", subtitle: "Author quizzes, grade attempts, and approve attempt resets." },
  { id: "attendance", title: "Attendance management", subtitle: "Run live QR sessions and perform audited corrections." },
  { id: "timetable", title: "Timetable management", subtitle: "Schedule recurring classes and review reschedule requests." },
  { id: "resources", title: "Learning resources", subtitle: "Upload and govern private lecture resources." },
  { id: "research", title: "Research management", subtitle: "Manage AI Munshi & OfficeSight tasks, reviews, and usage." },
  { id: "ai", title: "AI management", subtitle: "Use and configure Munshi Tutor assistants." },
  { id: "reports", title: "Reports and exports", subtitle: "Preview and export scoped or platform-wide datasets." },
  { id: "certificates", title: "Certificate management", subtitle: "Recommend, prepare, issue, and distribute credentials." },
  { id: "comms", title: "Announcements and support", subtitle: "Publish announcements, moderate discussions, and handle tickets." },
  { id: "governance", title: "Policies and system governance", subtitle: "Configure policies, permissions, audit logs, and system rules." },
];

export const REGISTERED_PERMISSIONS: RegisteredPermission[] = [
  // 1. User management
  { key: "users.manage", label: "Manage user accounts", categoryId: "users", description: "Manage user accounts, suspensions, and recovery.", sensitive: true },
  { key: "users.delete", label: "Permanently delete user accounts", categoryId: "users", description: "Permanently delete or bulk-delete non-Super-Admin accounts.", sensitive: true },
  { key: "users.approve", label: "Approve user applications", categoryId: "users", description: "Review and approve pending user applications.", sensitive: true },
  { key: "admins.manage", label: "Manage Admin accounts", categoryId: "users", description: "Provision and manage Accountio Admin accounts.", sensitive: true },
  { key: "students.approve", label: "Approve student applications", categoryId: "users", description: "Approve or reject student registration requests." },
  { key: "students.manage", label: "Manage student records", categoryId: "users", description: "View and manage student profiles and status." },

  // 2. Role management
  { key: "roles.manage", label: "Manage custom roles", categoryId: "roles", description: "Create custom roles and modify role permissions.", sensitive: true },
  { key: "permissions.simulate", label: "Simulate effective permissions", categoryId: "roles", description: "Run read-only permission simulations." },

  // 3. Organization management
  { key: "organizations.create", label: "Create organizations", categoryId: "organizations", description: "Onboard new universities and partner institutes.", sensitive: true },
  { key: "organizations.approve", label: "Approve organization applications", categoryId: "organizations", description: "Approve or reject organization applications.", sensitive: true },
  { key: "organizations.manage", label: "Edit & configure organizations", categoryId: "organizations", description: "Edit, suspend, archive, and configure organizations.", sensitive: true },
  { key: "organizations.delete", label: "Permanently delete organizations", categoryId: "organizations", description: "Permanently delete archived, unused organizations.", sensitive: true },
  { key: "organizations.permissions.manage", label: "Manage organization permissions", categoryId: "organizations", description: "Configure institution-level permission grants.", sensitive: true },

  // 4. Course management
  { key: "courses.read", label: "View courses & roadmap", categoryId: "courses", description: "View enrolled courses and learning roadmap." },
  { key: "courses.create", label: "Create & edit courses", categoryId: "courses", description: "Create and edit master courses." },
  { key: "courses.publish", label: "Publish & archive courses", categoryId: "courses", description: "Publish, restore, or archive courses and lectures." },

  // 5. Curriculum management
  { key: "curriculum.manage", label: "Manage modules & lectures", categoryId: "curriculum", description: "Create, order, and update course modules and lectures." },

  // 6. Batch management
  { key: "batches.manage", label: "Manage batches & allocations", categoryId: "batches", description: "Create batches and assign partner institutions." },

  // 7. Enrollment management
  { key: "enrollments.manage", label: "Manage student enrollments", categoryId: "enrollments", description: "Enroll students into batches and courses." },

  // 8. Teacher assignment
  { key: "teachers.approve", label: "Approve teacher applications", categoryId: "teachers", description: "Approve or reject teacher registration applications.", sensitive: true },
  { key: "teachers.manage", label: "Manage teachers & assignments", categoryId: "teachers", description: "Manage teacher profiles and batch assignments." },

  // 9. Assignment management
  { key: "assignments.create", label: "Create & publish assignments", categoryId: "assignments", description: "Create assignments, deliverables, and grading rubrics." },
  { key: "assignments.submit", label: "Submit coursework", categoryId: "assignments", description: "Save drafts and submit assignment deliverables." },

  // 10. Submission management
  { key: "assignments.grade", label: "Grade submissions & revisions", categoryId: "submissions", description: "Grade student submissions and request revisions." },
  { key: "submissions.download", label: "Download student submissions", categoryId: "submissions", description: "Download individual or bulk student deliverables." },

  // 11. Quiz management
  { key: "quizzes.create", label: "Create & publish quizzes", categoryId: "quizzes", description: "Manage question banks and publish quizzes." },
  { key: "quizzes.settings.manage", label: "Manage quiz time, pass & retry limits", categoryId: "quizzes", description: "Edit quiz time limit, passing percentage, and retry limits." },
  { key: "quizzes.grade", label: "Grade subjective quizzes", categoryId: "quizzes", description: "Grade written quiz responses." },
  { key: "quizzes.reset.approve", label: "Approve or grant quiz resets", categoryId: "quizzes", description: "Reset failed quizzes or approve student attempt reset requests.", sensitive: true },

  // 12. Attendance management
  { key: "attendance.start", label: "Start live QR attendance", categoryId: "attendance", description: "Start and close live dynamic QR attendance sessions." },
  { key: "attendance.duration.customize", label: "Customize QR session duration", categoryId: "attendance", description: "Set custom duration minutes when starting a live QR attendance session." },
  { key: "attendance.correct", label: "Manual mark & correct attendance", categoryId: "attendance", description: "Manually mark enrolled students (e.g. Late) or perform audited attendance corrections.", sensitive: true },

  // 13. Timetable management
  { key: "schedules.manage", label: "Manage class schedules", categoryId: "timetable", description: "Create, update, and review class timetables." },

  // 14. Learning resources
  { key: "resources.manage", label: "Manage learning resources", categoryId: "resources", description: "Upload and organize private lecture resources." },

  // 15. Research management
  { key: "research.manage", label: "Manage research tasks", categoryId: "research", description: "Create and assign research project tasks." },
  { key: "research.recommend", label: "Recommend work for research", categoryId: "research", description: "Recommend student coursework for research review." },
  { key: "research.review", label: "Technical review of research", categoryId: "research", description: "Conduct technical review of research contributions." },
  { key: "research.approve", label: "Approve research contributions", categoryId: "research", description: "Approve research contributions and authorize usage.", sensitive: true },
  { key: "research.usage.authorize", label: "Authorize research dataset use", categoryId: "research", description: "Grant or revoke separate dataset usage authorization.", sensitive: true },
  { key: "research.contribute", label: "Submit research contributions", categoryId: "research", description: "Submit annotated datasets and artifacts to research tasks." },
  { key: "portfolios.review", label: "Review student portfolios", categoryId: "research", description: "Inspect and review student research portfolios." },
  { key: "group_projects.view", label: "View group projects", categoryId: "research", description: "View assigned group projects." },
  { key: "group_projects.manage", label: "Manage group projects", categoryId: "research", description: "Allocate and manage capstone teams." },
  { key: "group_projects.grade", label: "Grade group projects", categoryId: "research", description: "Grade capstone team deliverables." },

  // 16. AI management
  { key: "agents.execute", label: "Use Munshi Tutor", categoryId: "ai", description: "Invoke role-scoped Munshi Tutor assistants." },
  { key: "agents.configure", label: "Configure AI providers & limits", categoryId: "ai", description: "Configure AI providers, budgets, and agent tools.", sensitive: true },

  // 17. Reports and exports
  { key: "reports.export", label: "Export scoped reports", categoryId: "reports", description: "Preview and export authorized academic reports." },
  { key: "reports.export.platform", label: "Export platform-wide reports", categoryId: "reports", description: "Generate full platform-wide dataset exports.", sensitive: true },

  // 18. Certificate management
  { key: "certificates.templates.manage", label: "Upload & configure certificate templates", categoryId: "certificates", description: "Upload Certificate and Internship Letter designs and set field positions.", sensitive: true },
  { key: "certificates.recommend", label: "Recommend for certification", categoryId: "certificates", description: "Recommend eligible students for certification." },
  { key: "certificates.prepare", label: "Prepare certificates", categoryId: "certificates", description: "Prepare certificate eligibility and records.", sensitive: true },
  { key: "certificates.issue", label: "Issue & revoke certificates", categoryId: "certificates", description: "Officially approve, issue, or revoke certificates.", sensitive: true },
  { key: "certificates.distribute", label: "Distribute certificates", categoryId: "certificates", description: "Download allocated certificates and record distribution." },

  // 19. Announcements and support
  { key: "announcements.manage", label: "Manage announcements", categoryId: "comms", description: "Create, schedule, and publish announcements." },
  { key: "announcements.publish", label: "Publish batch announcements", categoryId: "comms", description: "Send announcements and notifications to assigned batches." },
  { key: "support.manage", label: "Manage support tickets", categoryId: "comms", description: "Triage and reply to support tickets." },
  { key: "discussions.view", label: "View course discussions", categoryId: "comms", description: "Read course discussion threads." },
  { key: "discussions.moderate", label: "Moderate discussions", categoryId: "comms", description: "Pin, lock, and moderate course discussions." },

  // 20. Policies and system governance (Protected owner invariants cannot be delegated recklessly)
  { key: "permissions.manage", label: "Manage user permission overrides", categoryId: "governance", description: "Grant or revoke individual permission overrides.", sensitive: true, protectedOwnerOnly: true },
  { key: "policies.manage", label: "Manage centralized policies", categoryId: "governance", description: "Create, publish, and roll back policy versions.", sensitive: true, protectedOwnerOnly: true },
  { key: "policies.exception.grant", label: "Grant academic policy exceptions", categoryId: "governance", description: "Approve individual progression exceptions.", sensitive: true },
  { key: "progression.override", label: "Override lecture progression lock", categoryId: "governance", description: "Unlock sequential lectures for specific students.", sensitive: true },
  { key: "audit_logs.view", label: "View immutable audit logs", categoryId: "governance", description: "Inspect immutable security and compliance audit logs.", sensitive: true },
  { key: "settings.manage", label: "Manage platform settings", categoryId: "governance", description: "Configure platform security and system settings.", sensitive: true, protectedOwnerOnly: true },
];

export const ALL_REGISTERED_PERMISSION_KEYS = REGISTERED_PERMISSIONS.map((p) => p.key);
export const PROTECTED_OWNER_PERMISSION_KEYS = new Set(
  REGISTERED_PERMISSIONS.filter((p) => p.protectedOwnerOnly).map((p) => p.key)
);
