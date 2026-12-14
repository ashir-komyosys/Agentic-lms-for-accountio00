import type { AppRoleCode } from "@/types/domain";

export interface DemoAccountCredential {
  email: string;
  password: string;
  role: Exclude<AppRoleCode, "CUSTOM">;
  summary: string;
}

/** Development-only identities shown by the mock sign-in account picker. */
export const DEMO_ACCOUNT_CREDENTIALS: DemoAccountCredential[] = [
  { email: "superadmin@demo.accountio.test", password: "SuperAdmin@Demo2026!", role: "SUPER_ADMIN", summary: "Platform owner · all organizations" },
  { email: "admin@demo.accountio.test", password: "Admin@Demo2026!", role: "ADMIN", summary: "Accountio operations administrator" },
  { email: "admin2@demo.accountio.test", password: "Admin2@Demo2026!", role: "ADMIN", summary: "Limited operations administrator" },
  { email: "uaf@demo.accountio.test", password: "UAF@Demo2026!", role: "ORGANIZATION_COORDINATOR", summary: "UAF coordinator · quiz reset authority" },
  { email: "gcuf@demo.accountio.test", password: "GCUF@Demo2026!", role: "ORGANIZATION_COORDINATOR", summary: "GCUF coordinator · quiz reset denied" },
  { email: "fast@demo.accountio.test", password: "FAST@Demo2026!", role: "ORGANIZATION_COORDINATOR", summary: "FAST coordinator" },
  { email: "teacher1@demo.accountio.test", password: "Teacher1@Demo2026!", role: "TEACHER", summary: "Teacher · assigned AI Engineering classes" },
  { email: "teacher2@demo.accountio.test", password: "Teacher2@Demo2026!", role: "TEACHER", summary: "Teacher · assigned AI Engineering classes" },
  { email: "student1@demo.accountio.test", password: "Student1@Demo2026!", role: "STUDENT", summary: "Active student · UAF · progressing" },
  { email: "student2@demo.accountio.test", password: "Student2@Demo2026!", role: "STUDENT", summary: "Active student · UAF" },
  { email: "student3@demo.accountio.test", password: "Student3@Demo2026!", role: "STUDENT", summary: "Active student · UAF" },
  { email: "pending@demo.accountio.test", password: "Pending@Demo2026!", role: "STUDENT", summary: "Pending approval · application workflow" },
  { email: "quizlocked@demo.accountio.test", password: "QuizLocked@Demo2026!", role: "STUDENT", summary: "Quiz attempts exhausted · reset request pending" },
  { email: "completed@demo.accountio.test", password: "Completed@Demo2026!", role: "STUDENT", summary: "Completed learning path · certificate review" },
  { email: "suspended@demo.accountio.test", password: "Suspended@Demo2026!", role: "STUDENT", summary: "Suspended account · access status workflow" },
];

const credentialsByEmail = new Map(
  DEMO_ACCOUNT_CREDENTIALS.map((credential) => [credential.email, credential])
);

export function getDemoCredential(email: string) {
  return credentialsByEmail.get(email.trim().toLowerCase()) ?? null;
}

export function getDemoPassword(email: string) {
  return getDemoCredential(email)?.password ?? process.env.DEV_DEMO_PASSWORD ?? "AccountioDev#2026!";
}
