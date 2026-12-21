import React from "react";
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CheckSquare,
  ClipboardList,
  Download,
  FileCheck2,
  FlaskConical,
  GraduationCap,
  HelpCircle,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  MessageSquareText,
  QrCode,
  RotateCcw,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Users,
} from "lucide-react";
import type { NavGroup } from "@/components/layout/AppShell";

export const SUPER_ADMIN_NAV: NavGroup[] = [
  {
    title: "Workspace",
    items: [
      { label: "Dashboard", href: "/dashboard/super-admin", icon: <LayoutDashboard className="h-4 w-4" /> },
      { label: "Users & Access", href: "/dashboard/super-admin/users", icon: <Users className="h-4 w-4" /> },
      { label: "Organizations", href: "/dashboard/super-admin/organizations", icon: <Building2 className="h-4 w-4" />, permissionKey: "organizations.manage" },
      { label: "Action Center", href: "/dashboard/admin/action-center", icon: <CheckSquare className="h-4 w-4" />, permissionKey: "users.approve" },
    ],
  },
  {
    title: "Governance & Policy",
    items: [
      { label: "Permission Simulator", href: "/dashboard/super-admin/permissions", icon: <Shield className="h-4 w-4" />, permissionKey: "permissions.manage" },
      { label: "Custom Roles", href: "/dashboard/super-admin/permissions/roles", icon: <Users className="h-4 w-4" />, permissionKey: "permissions.manage" },
      { label: "Permission Templates", href: "/dashboard/super-admin/permissions/templates", icon: <Layers className="h-4 w-4" />, permissionKey: "permissions.manage" },
      { label: "Policy Engine", href: "/dashboard/super-admin/policies", icon: <Sliders className="h-4 w-4" />, permissionKey: "policies.manage" },
      { label: "Audit Logs", href: "/dashboard/super-admin#audit", icon: <Activity className="h-4 w-4" /> },
    ],
  },
  {
    title: "Academics & Research",
    items: [
      { label: "Courses & Batches", href: "/dashboard/admin#courses", icon: <BookOpen className="h-4 w-4" />, permissionKey: "courses.create" },
      { label: "Academic Calendar", href: "/dashboard/super-admin/schedules", icon: <Calendar className="h-4 w-4" />, permissionKey: "schedules.manage" },
      { label: "Resource Library", href: "/dashboard/super-admin/resources", icon: <FileCheck2 className="h-4 w-4" />, permissionKey: "resources.manage" },
      { label: "Attendance Overview", href: "/dashboard/super-admin/attendance", icon: <QrCode className="h-4 w-4" /> },
      { label: "Research Workspace", href: "/dashboard/super-admin/research", icon: <FlaskConical className="h-4 w-4" />, permissionKey: "research.manage" },
      { label: "Course Discussions", href: "/dashboard/super-admin/discussions", icon: <MessageSquareText className="h-4 w-4" />, permissionKey: "discussions.view" },
      { label: "Group Projects", href: "/dashboard/super-admin/group-projects", icon: <Users className="h-4 w-4" />, permissionKey: "group_projects.view" },
      { label: "Student Portfolios", href: "/dashboard/super-admin/portfolio", icon: <Award className="h-4 w-4" />, permissionKey: "portfolios.review" },
    ],
  },
  {
    title: "Credentials & Tools",
    items: [
      { label: "Certificates", href: "/dashboard/super-admin/certificates", icon: <Award className="h-4 w-4" />, permissionKey: "certificates.prepare" },
      { label: "Reports & Exports", href: "/dashboard/super-admin/reports", icon: <Download className="h-4 w-4" />, permissionKey: "reports.export" },
      { label: "Announcements", href: "/dashboard/super-admin/announcements", icon: <Megaphone className="h-4 w-4" /> },
      { label: "Notifications", href: "/dashboard/super-admin/notifications", icon: <Bell className="h-4 w-4" /> },
      { label: "Support Inbox", href: "/dashboard/super-admin/support", icon: <LifeBuoy className="h-4 w-4" /> },
      { label: "Munshi Tutor", href: "/dashboard/super-admin/ai", icon: <Sparkles className="h-4 w-4" />, permissionKey: "agents.execute" },
      { label: "Profile & Settings", href: "/dashboard/super-admin/settings", icon: <Settings className="h-4 w-4" /> },
    ],
  },
];

export const ADMIN_NAV: NavGroup[] = [
  {
    title: "Operations",
    items: [
      { label: "Dashboard", href: "/dashboard/admin", icon: <LayoutDashboard className="h-4 w-4" /> },
      { label: "Users & Access", href: "/dashboard/admin/users", icon: <Users className="h-4 w-4" /> },
      { label: "Organizations", href: "/dashboard/admin/organizations", icon: <Building2 className="h-4 w-4" />, permissionKey: "organizations.manage" },
      { label: "Action Center", href: "/dashboard/admin/action-center", icon: <CheckSquare className="h-4 w-4" />, permissionKey: "users.approve" },
      { label: "Courses & Batches", href: "/dashboard/admin#courses", icon: <BookOpen className="h-4 w-4" />, permissionKey: "courses.create" },
      { label: "Enrollments", href: "/dashboard/admin#enrollments", icon: <Users className="h-4 w-4" />, permissionKey: "enrollments.manage" },
    ],
  },
  {
    title: "Academics & Oversight",
    items: [
      { label: "Timetable & Schedules", href: "/dashboard/admin/schedules", icon: <Calendar className="h-4 w-4" />, permissionKey: "schedules.manage" },
      { label: "Resource Library", href: "/dashboard/admin/resources", icon: <FileCheck2 className="h-4 w-4" />, permissionKey: "resources.manage" },
      { label: "Attendance & Corrections", href: "/dashboard/admin/attendance", icon: <QrCode className="h-4 w-4" />, permissionKey: "attendance.correct" },
      { label: "Quiz Reset Queue", href: "/dashboard/admin/action-center", icon: <RotateCcw className="h-4 w-4" />, permissionKey: "quizzes.reset.approve" },
      { label: "Research Workspace", href: "/dashboard/admin/research", icon: <FlaskConical className="h-4 w-4" />, permissionKey: "research.manage" },
      { label: "Course Discussions", href: "/dashboard/admin/discussions", icon: <MessageSquareText className="h-4 w-4" />, permissionKey: "discussions.view" },
      { label: "Group Projects", href: "/dashboard/admin/group-projects", icon: <Users className="h-4 w-4" />, permissionKey: "group_projects.view" },
      { label: "Student Portfolios", href: "/dashboard/admin/portfolio", icon: <Award className="h-4 w-4" />, permissionKey: "portfolios.review" },
    ],
  },
  {
    title: "Credentials & Tools",
    items: [
      { label: "Certificate Preparation", href: "/dashboard/admin/certificates", icon: <Award className="h-4 w-4" />, permissionKey: "certificates.prepare" },
      { label: "Reports & Bulk Exports", href: "/dashboard/admin/reports", icon: <Download className="h-4 w-4" />, permissionKey: "reports.export" },
      { label: "Announcements", href: "/dashboard/admin/announcements", icon: <Megaphone className="h-4 w-4" /> },
      { label: "Notifications", href: "/dashboard/admin/notifications", icon: <Bell className="h-4 w-4" /> },
      { label: "Support Inbox", href: "/dashboard/admin/support", icon: <LifeBuoy className="h-4 w-4" /> },
      { label: "Munshi Tutor", href: "/dashboard/admin/ai", icon: <Sparkles className="h-4 w-4" />, permissionKey: "agents.execute" },
      { label: "Profile & Settings", href: "/dashboard/admin/settings", icon: <Settings className="h-4 w-4" /> },
    ],
  },
];

export const ORG_NAV: NavGroup[] = [
  {
    title: "Institution Workspace",
    items: [
      { label: "Dashboard", href: "/dashboard/organization", icon: <LayoutDashboard className="h-4 w-4" /> },
      { label: "Student Approvals", href: "/dashboard/admin/action-center", icon: <CheckSquare className="h-4 w-4" />, permissionKey: "students.approve" },
      { label: "Our Students", href: "/dashboard/organization#students", icon: <GraduationCap className="h-4 w-4" />, permissionKey: "students.manage" },
      { label: "Assigned Permissions", href: "/dashboard/organization#permissions", icon: <Shield className="h-4 w-4" /> },
    ],
  },
  {
    title: "Academics & Monitoring",
    items: [
      { label: "Attendance & Progress", href: "/dashboard/organization/attendance", icon: <BarChart3 className="h-4 w-4" /> },
      { label: "Academic Calendar", href: "/dashboard/organization/schedules", icon: <Calendar className="h-4 w-4" /> },
      { label: "Learning Resources", href: "/dashboard/organization/resources", icon: <FileCheck2 className="h-4 w-4" /> },
      { label: "Research Projects", href: "/dashboard/organization/research", icon: <FlaskConical className="h-4 w-4" />, permissionKey: "research.manage" },
      { label: "Course Discussions", href: "/dashboard/organization/discussions", icon: <MessageSquareText className="h-4 w-4" />, permissionKey: "discussions.view" },
      { label: "Group Projects", href: "/dashboard/organization/group-projects", icon: <Users className="h-4 w-4" />, permissionKey: "group_projects.view" },
      { label: "Student Portfolios", href: "/dashboard/organization/portfolio", icon: <Award className="h-4 w-4" />, permissionKey: "portfolios.review" },
    ],
  },
  {
    title: "Distribution & Support",
    items: [
      { label: "Certificate Center", href: "/dashboard/organization/certificates", icon: <Award className="h-4 w-4" />, permissionKey: "certificates.distribute" },
      { label: "Reports & Downloads", href: "/dashboard/organization/reports", icon: <Download className="h-4 w-4" />, permissionKey: "reports.export" },
      { label: "Announcements", href: "/dashboard/organization/announcements", icon: <Megaphone className="h-4 w-4" /> },
      { label: "Notifications", href: "/dashboard/organization/notifications", icon: <Bell className="h-4 w-4" /> },
      { label: "Support Requests", href: "/dashboard/organization/support", icon: <LifeBuoy className="h-4 w-4" /> },
      { label: "Munshi Tutor", href: "/dashboard/organization/ai", icon: <Sparkles className="h-4 w-4" />, permissionKey: "agents.execute" },
      { label: "Profile & Settings", href: "/dashboard/organization/settings", icon: <Settings className="h-4 w-4" /> },
    ],
  },
];

export const TEACHER_NAV: NavGroup[] = [
  {
    title: "Teaching Workspace",
    items: [
      { label: "Dashboard", href: "/dashboard/teacher", icon: <LayoutDashboard className="h-4 w-4" /> },
      { label: "My Courses & Lectures", href: "/dashboard/teacher#courses", icon: <BookOpen className="h-4 w-4" /> },
      { label: "My Timetable", href: "/dashboard/teacher/schedules", icon: <Calendar className="h-4 w-4" />, permissionKey: "schedules.manage" },
      { label: "Live QR Attendance", href: "/dashboard/teacher/attendance", icon: <QrCode className="h-4 w-4" />, permissionKey: "attendance.start" },
    ],
  },
  {
    title: "Coursework & Grading",
    items: [
      { label: "Assignments & Grading", href: "/dashboard/teacher/assignments", icon: <FileCheck2 className="h-4 w-4" />, permissionKey: "assignments.grade" },
      { label: "Quizzes & Question Bank", href: "/dashboard/teacher/quizzes", icon: <HelpCircle className="h-4 w-4" />, permissionKey: "quizzes.create" },
      { label: "Resource Library", href: "/dashboard/teacher/resources", icon: <FileCheck2 className="h-4 w-4" />, permissionKey: "resources.manage" },
      { label: "Research Review Queue", href: "/dashboard/teacher/research", icon: <FlaskConical className="h-4 w-4" />, permissionKey: "research.review" },
      { label: "Course Discussions", href: "/dashboard/teacher/discussions", icon: <MessageSquareText className="h-4 w-4" />, permissionKey: "discussions.view" },
      { label: "Group Projects", href: "/dashboard/teacher/group-projects", icon: <Users className="h-4 w-4" />, permissionKey: "group_projects.view" },
      { label: "Student Portfolios", href: "/dashboard/teacher/portfolio", icon: <Award className="h-4 w-4" />, permissionKey: "portfolios.review" },
    ],
  },
  {
    title: "Outcomes & Tools",
    items: [
      { label: "Certificate Recommendations", href: "/dashboard/teacher/certificates", icon: <Award className="h-4 w-4" />, permissionKey: "certificates.recommend" },
      { label: "Reports & Exports", href: "/dashboard/teacher/reports", icon: <Download className="h-4 w-4" />, permissionKey: "reports.export" },
      { label: "Announcements", href: "/dashboard/teacher/announcements", icon: <Megaphone className="h-4 w-4" /> },
      { label: "Notifications", href: "/dashboard/teacher/notifications", icon: <Bell className="h-4 w-4" /> },
      { label: "Support Center", href: "/dashboard/teacher/support", icon: <LifeBuoy className="h-4 w-4" /> },
      { label: "Munshi Tutor", href: "/dashboard/teacher/ai", icon: <Sparkles className="h-4 w-4" />, permissionKey: "agents.execute" },
      { label: "Profile & Settings", href: "/dashboard/teacher/settings", icon: <Settings className="h-4 w-4" /> },
    ],
  },
];

export const STUDENT_NAV: NavGroup[] = [
  {
    title: "Learning Workspace",
    items: [
      { label: "Dashboard", href: "/dashboard/student", icon: <LayoutDashboard className="h-4 w-4" /> },
      { label: "Learning Roadmap", href: "/dashboard/student/learning-path", icon: <BookOpen className="h-4 w-4" />, permissionKey: "courses.read" },
      { label: "Assignments", href: "/dashboard/student/assignments", icon: <ClipboardList className="h-4 w-4" /> },
      { label: "Quizzes & Attempts", href: "/dashboard/student/quizzes", icon: <HelpCircle className="h-4 w-4" /> },
      { label: "QR Attendance", href: "/dashboard/student/attendance", icon: <QrCode className="h-4 w-4" /> },
      { label: "My Timetable", href: "/dashboard/student/schedules", icon: <Calendar className="h-4 w-4" /> },
      { label: "Learning Resources", href: "/dashboard/student/resources", icon: <FileCheck2 className="h-4 w-4" /> },
    ],
  },
  {
    title: "Projects & Community",
    items: [
      { label: "Research Contributions", href: "/dashboard/student/research", icon: <FlaskConical className="h-4 w-4" />, permissionKey: "research.contribute" },
      { label: "Group Projects", href: "/dashboard/student/group-projects", icon: <Users className="h-4 w-4" />, permissionKey: "group_projects.view" },
      { label: "Course Discussions", href: "/dashboard/student/discussions", icon: <MessageSquareText className="h-4 w-4" />, permissionKey: "discussions.view" },
      { label: "My Portfolio", href: "/dashboard/student/portfolio", icon: <Award className="h-4 w-4" />, permissionKey: "portfolios.manage" },
    ],
  },
  {
    title: "Progress & Support",
    items: [
      { label: "My Certificates", href: "/dashboard/student/certificates", icon: <Award className="h-4 w-4" /> },
      { label: "My Learning Reports", href: "/dashboard/student/reports", icon: <Download className="h-4 w-4" />, permissionKey: "reports.export" },
      { label: "Munshi Tutor", href: "/dashboard/student/ai", icon: <Sparkles className="h-4 w-4" />, permissionKey: "agents.execute" },
      { label: "Announcements", href: "/dashboard/student/announcements", icon: <Megaphone className="h-4 w-4" /> },
      { label: "Notifications", href: "/dashboard/student/notifications", icon: <Bell className="h-4 w-4" /> },
      { label: "Support Center", href: "/dashboard/student/support", icon: <LifeBuoy className="h-4 w-4" /> },
      { label: "Profile & Settings", href: "/dashboard/student/settings", icon: <Settings className="h-4 w-4" /> },
    ],
  },
];
