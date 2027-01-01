import React from "react";
import {
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CheckSquare,
  ClipboardList,
  Download,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { NavGroup } from "@/components/layout/AppShell";

export const SUPER_ADMIN_NAV: NavGroup[] = [
  {
    title: "",
    items: [
      { label: "Dashboard", href: "/dashboard/super-admin", icon: <LayoutDashboard className="h-4 w-4" /> },
    ],
  },
  {
    title: "People & Access",
    items: [
      { label: "Users", href: "/dashboard/super-admin/users", icon: <Users className="h-4 w-4" /> },
      { label: "Approvals", href: "/dashboard/super-admin/users?tab=approvals", icon: <CheckSquare className="h-4 w-4" />, permissionKey: "students.approve" },
      { label: "Organizations", href: "/dashboard/super-admin/organizations", icon: <Building2 className="h-4 w-4" />, permissionKey: "organizations.manage" },
      { label: "Roles & Permissions", href: "/dashboard/super-admin/permissions", icon: <ShieldCheck className="h-4 w-4" />, permissionKey: "permissions.manage" },
    ],
  },
  {
    title: "Academics",
    items: [
      { label: "Courses & Curriculum", href: "/dashboard/super-admin/academics", icon: <GraduationCap className="h-4 w-4" /> },
      { label: "Timetable & Schedules", href: "/dashboard/super-admin/schedules", icon: <Calendar className="h-4 w-4" />, permissionKey: "schedules.manage" },
      { label: "Attendance", href: "/dashboard/super-admin/attendance", icon: <ClipboardList className="h-4 w-4" />, permissionKey: "attendance.correct" },
      { label: "Resources", href: "/dashboard/super-admin/resources", icon: <BookOpen className="h-4 w-4" />, permissionKey: "resources.manage" },
    ],
  },
  {
    title: "Credentials & AI",
    items: [
      { label: "Certificates & Letters", href: "/dashboard/super-admin/certificates", icon: <Award className="h-4 w-4" />, permissionKey: "certificates.prepare" },
      { label: "Research & AI", href: "/dashboard/super-admin/research", icon: <FlaskConical className="h-4 w-4" />, permissionKey: "research.manage" },
      { label: "Reports", href: "/dashboard/super-admin/reports", icon: <BarChart3 className="h-4 w-4" />, permissionKey: "reports.export" },
    ],
  },
  {
    title: "Governance",
    items: [
      { label: "Announcements & Alerts", href: "/dashboard/super-admin/announcements", icon: <Megaphone className="h-4 w-4" /> },
      { label: "Policies & Audit", href: "/dashboard/super-admin/settings", icon: <Settings className="h-4 w-4" /> },
      { label: "Support", href: "/dashboard/super-admin/support", icon: <LifeBuoy className="h-4 w-4" /> },
    ],
  },
];

export const SECONDARY_ROUTE_PERMISSIONS: Record<string, string> = {
  "/dashboard/super-admin/organizations": "organizations.manage",
  "/dashboard/super-admin/permissions": "permissions.manage",
  "/dashboard/super-admin/permissions/roles": "permissions.manage",
  "/dashboard/super-admin/permissions/templates": "permissions.manage",
  "/dashboard/super-admin/policies": "policies.manage",
  "/dashboard/super-admin/schedules": "schedules.manage",
  "/dashboard/super-admin/resources": "resources.manage",
  "/dashboard/super-admin/attendance": "attendance.correct",
  "/dashboard/super-admin/certificates": "certificates.prepare",
  "/dashboard/super-admin/ai": "agents.execute",
  "/dashboard/super-admin/discussions": "discussions.view",
  "/dashboard/super-admin/group-projects": "group_projects.view",
  "/dashboard/super-admin/portfolio": "portfolios.review",
};

export const ADMIN_NAV: NavGroup[] = [
  {
    title: "",
    items: [
      { label: "Dashboard", href: "/dashboard/admin", icon: <LayoutDashboard className="h-4 w-4" /> },
    ],
  },
  {
    title: "People & Orgs",
    items: [
      { label: "Users & Approvals", href: "/dashboard/admin/users", icon: <Users className="h-4 w-4" /> },
      { label: "Organizations", href: "/dashboard/admin/organizations", icon: <Building2 className="h-4 w-4" />, permissionKey: "organizations.manage" },
    ],
  },
  {
    title: "Academics",
    items: [
      { label: "Courses & Batches", href: "/dashboard/admin/academics", icon: <BookOpen className="h-4 w-4" /> },
      { label: "Grading & Quizzes", href: "/dashboard/admin/academics?tab=assignments", icon: <ClipboardList className="h-4 w-4" /> },
      { label: "Timetable & Attendance", href: "/dashboard/admin/attendance", icon: <Calendar className="h-4 w-4" /> },
      { label: "Resources", href: "/dashboard/admin/resources", icon: <GraduationCap className="h-4 w-4" /> },
    ],
  },
  {
    title: "Credentials & AI",
    items: [
      { label: "Certificates & Letters", href: "/dashboard/admin/certificates", icon: <Award className="h-4 w-4" /> },
      { label: "Reports & Exports", href: "/dashboard/admin/reports", icon: <BarChart3 className="h-4 w-4" /> },
      { label: "Research & Collaboration", href: "/dashboard/admin/research", icon: <FlaskConical className="h-4 w-4" /> },
    ],
  },
  {
    title: "Communication",
    items: [
      { label: "Announcements & Alerts", href: "/dashboard/admin/announcements", icon: <Megaphone className="h-4 w-4" /> },
      { label: "Support", href: "/dashboard/admin/support", icon: <LifeBuoy className="h-4 w-4" /> },
    ],
  },
];

export const ADMIN_ROUTE_GROUPS: Record<string, string> = {
  "/dashboard/admin/users": "/dashboard/admin/users",
  "/dashboard/admin/action-center": "/dashboard/admin/users",
  "/dashboard/admin/organizations": "/dashboard/admin/organizations",
  "/dashboard/admin/academics": "/dashboard/admin/academics",
  "/dashboard/admin/attendance": "/dashboard/admin/attendance",
  "/dashboard/admin/schedules": "/dashboard/admin/attendance",
  "/dashboard/admin/resources": "/dashboard/admin/resources",
  "/dashboard/admin/research": "/dashboard/admin/research",
  "/dashboard/admin/discussions": "/dashboard/admin/research",
  "/dashboard/admin/group-projects": "/dashboard/admin/research",
  "/dashboard/admin/portfolio": "/dashboard/admin/research",
  "/dashboard/admin/reports": "/dashboard/admin/reports",
  "/dashboard/admin/certificates": "/dashboard/admin/certificates",
  "/dashboard/admin/announcements": "/dashboard/admin/announcements",
  "/dashboard/admin/support": "/dashboard/admin/support",
};

export const ORG_NAV: NavGroup[] = [
  {
    title: "",
    items: [
      { label: "Dashboard", href: "/dashboard/organization", icon: <LayoutDashboard className="h-4 w-4" /> },
      { label: "Students & Approvals", href: "/dashboard/organization/students", icon: <Users className="h-4 w-4" /> },
      { label: "Academic Progress", href: "/dashboard/organization/academics", icon: <BarChart3 className="h-4 w-4" /> },
      { label: "Reports & Certificates", href: "/dashboard/organization/reports", icon: <Download className="h-4 w-4" /> },
      { label: "Settings & Support", href: "/dashboard/organization/settings", icon: <Settings className="h-4 w-4" /> },
    ],
  },
];

export const ORG_ROUTE_GROUPS: Record<string, string> = {
  "/dashboard/organization/students": "/dashboard/organization/students",
  "/dashboard/admin/action-center": "/dashboard/organization/students",
  "/dashboard/organization/academics": "/dashboard/organization/academics",
  "/dashboard/organization/attendance": "/dashboard/organization/academics",
  "/dashboard/organization/schedules": "/dashboard/organization/academics",
  "/dashboard/organization/resources": "/dashboard/organization/academics",
  "/dashboard/organization/research": "/dashboard/organization/academics",
  "/dashboard/organization/discussions": "/dashboard/organization/academics",
  "/dashboard/organization/group-projects": "/dashboard/organization/academics",
  "/dashboard/organization/portfolio": "/dashboard/organization/academics",
  "/dashboard/organization/reports": "/dashboard/organization/reports",
  "/dashboard/organization/certificates": "/dashboard/organization/reports",
  "/dashboard/organization/settings": "/dashboard/organization/settings",
  "/dashboard/organization/support": "/dashboard/organization/settings",
  "/dashboard/organization/announcements": "/dashboard/organization",
  "/dashboard/organization/notifications": "/dashboard/organization",
};

export const TEACHER_NAV: NavGroup[] = [
  {
    title: "",
    items: [
      { label: "Dashboard", href: "/dashboard/teacher", icon: <LayoutDashboard className="h-4 w-4" /> },
      { label: "My Courses", href: "/dashboard/teacher/courses", icon: <BookOpen className="h-4 w-4" /> },
      { label: "Coursework & Grading", href: "/dashboard/teacher/assignments", icon: <ClipboardList className="h-4 w-4" />, permissionKey: "assignments.grade" },
      { label: "Schedule & Attendance", href: "/dashboard/teacher/attendance", icon: <Calendar className="h-4 w-4" /> },
      { label: "Students & Outcomes", href: "/dashboard/teacher/reports", icon: <BarChart3 className="h-4 w-4" /> },
    ],
  },
];

export const TEACHER_ROUTE_GROUPS: Record<string, string> = {
  "/dashboard/teacher/courses": "/dashboard/teacher/courses",
  "/dashboard/teacher/resources": "/dashboard/teacher/courses",
  "/dashboard/teacher/discussions": "/dashboard/teacher/courses",
  "/dashboard/teacher/group-projects": "/dashboard/teacher/courses",
  "/dashboard/teacher/assignments": "/dashboard/teacher/assignments",
  "/dashboard/teacher/quizzes": "/dashboard/teacher/assignments",
  "/dashboard/teacher/attendance": "/dashboard/teacher/attendance",
  "/dashboard/teacher/schedules": "/dashboard/teacher/attendance",
  "/dashboard/teacher/reports": "/dashboard/teacher/reports",
  "/dashboard/teacher/certificates": "/dashboard/teacher/reports",
  "/dashboard/teacher/research": "/dashboard/teacher/reports",
  "/dashboard/teacher/portfolio": "/dashboard/teacher/reports",
  "/dashboard/teacher/announcements": "/dashboard/teacher/reports",
};

export const STUDENT_NAV: NavGroup[] = [
  {
    title: "",
    items: [
      { label: "Dashboard", href: "/dashboard/student", icon: <LayoutDashboard className="h-4 w-4" /> },
      { label: "My Learning", href: "/dashboard/student/learning-path", icon: <BookOpen className="h-4 w-4" />, permissionKey: "courses.read" },
      { label: "Assessments", href: "/dashboard/student/assessments", icon: <ClipboardList className="h-4 w-4" /> },
      { label: "Schedule & Attendance", href: "/dashboard/student/schedule-attendance", icon: <Calendar className="h-4 w-4" /> },
      { label: "My Projects", href: "/dashboard/student/projects", icon: <FolderKanban className="h-4 w-4" /> },
      { label: "My Progress", href: "/dashboard/student/progress", icon: <BarChart3 className="h-4 w-4" /> },
    ],
  },
];

export const STUDENT_ROUTE_GROUPS: Record<string, string> = {
  "/dashboard/student/learning-path": "/dashboard/student/learning-path",
  "/dashboard/student/resources": "/dashboard/student/learning-path",
  "/dashboard/student/discussions": "/dashboard/student/learning-path",
  "/dashboard/student/assessments": "/dashboard/student/assessments",
  "/dashboard/student/assignments": "/dashboard/student/assessments",
  "/dashboard/student/quizzes": "/dashboard/student/assessments",
  "/dashboard/student/schedule-attendance": "/dashboard/student/schedule-attendance",
  "/dashboard/student/schedules": "/dashboard/student/schedule-attendance",
  "/dashboard/student/attendance": "/dashboard/student/schedule-attendance",
  "/dashboard/student/projects": "/dashboard/student/projects",
  "/dashboard/student/research": "/dashboard/student/projects",
  "/dashboard/student/group-projects": "/dashboard/student/projects",
  "/dashboard/student/progress": "/dashboard/student/progress",
  "/dashboard/student/reports": "/dashboard/student/progress",
  "/dashboard/student/certificates": "/dashboard/student/progress",
  "/dashboard/student/portfolio": "/dashboard/student/progress",
};
