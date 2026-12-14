> **Progress reconciliation (2026-12-13):** This supplied vision references an earlier ~52% frontend report. Current inspected implementation and verification are tracked in `IMPLEMENTATION_STATUS.md` (~75% frontend/mock estimate) and `REQUIREMENTS_TRACEABILITY.md`. Product requirements below remain unchanged.

PART 1: Complete Accountio Agentic LMS project vision
1. What we are building
Product: Accountio Agentic LMS
Company: Accountio AI
Application type: Multi-tenant, policy-driven, AI-powered Learning Management System.

The platform will allow Accountio to collaborate with universities, institutes, teachers and students to deliver educational programs, monitor academic performance, conduct research and develop practical AI engineering skills.

The initial six-month AI Engineering course will be one program within the LMS. Accountio must be able to introduce additional courses, organizations, teachers and students without modifying the application code.
The application has six major purposes
Purpose	Description
Education	Deliver structured courses, lectures, assignments and assessments
Institutional management	Manage universities, coordinators and their students
Academic monitoring	Track attendance, grades, quizzes and learning progression
Centralized governance	Control permissions, policies and administrative responsibilities
Research and development	Engage students in authorized Accountio research projects
Agentic AI	Provide intelligent assistance to every role


2. Final system architecture
The following is the proposed production architecture.
Layer	Technology
Frontend	Next.js, React, TypeScript
Styling	Tailwind CSS, reusable UI components
Animation	Motion or existing animation library
Backend	Next.js server-side services and APIs
Production database	Supabase PostgreSQL
Authentication	Supabase Auth
Authorization	Server-side RBAC and PostgreSQL RLS
File storage	Supabase Storage
Real-time functionality	Supabase Realtime
Academic rules	Centralized Policy Engine
User authorities	Dynamic Permission Engine
AI integration	Provider-independent Agentic AI architecture
Transactional emails	Configurable email provider
Testing	Vitest and Playwright
Deployment	Docker or Vercel-compatible architecture
CI/CD	GitHub Actions
Monitoring	Application logging, error tracking and health monitoring


Continue using the existing technology stack wherever it already satisfies these requirements. Do not introduce unnecessary technologies.
3. How mock data will transition to Supabase
This is the important change in our development strategy.
Current development	After Supabase integration
Local persistent organizations	Supabase organizations table
Local user records	Supabase Auth and user profiles
Local permission records	Supabase roles and permission tables
Local academic policies	Supabase policy tables
Local courses	Supabase course tables
Local attendance records	Supabase attendance tables
Local file storage	Supabase private storage buckets
Local assignments	Supabase assignments and submissions
Local quiz attempts	Supabase quiz and attempt tables
Local certificate records	Supabase certificate tables
Local notifications	Supabase notifications
Local audit history	Supabase audit records


The intended progression is:
Complete actual application
           ↓
Realistic local demonstration data
           ↓
Finalize and test all workflows
           ↓
Prepare Supabase schema and migrations
           ↓
Import approved demonstration data
           ↓
Connect application to Supabase
           ↓
Verify authentication, RLS and storage
           ↓
Supabase becomes the source of truth
           ↓
Staging deployment
           ↓
Production deployment

We should import synthetic data into a staging or isolated demonstration environment first. Production should contain actual operational records and only explicitly approved seed data, not fictional students, grades or issued certificates mixed with real records.

Once Supabase is integrated, there should be no dependency on the local mock database for ordinary application operations.

Development fixtures can remain available for automated testing and isolated demonstrations.
PART 2: Complete role and authority structure
4. Five primary roles
Role	Primary responsibility	Default scope
Super Admin	Own and govern the entire LMS	Entire platform
Accountio Admin	Manage academic and administrative operations	Granted platform or institutional scope
Organization Coordinator	Manage university students and institutional operations	Own organization
Teacher	Teach, assess and monitor students	Assigned courses and batches
Student	Learn, submit work and complete assessments	Own academic records


Super Admin should also be able to create custom roles and permission configurations without requiring code changes.
5. Super Admin authorities
Super Admin is the highest ordinary administrative authority within Accountio Agentic LMS.
Module	Authorities
Organizations	Create, edit, suspend, archive and restore organizations
Users	Create, approve, suspend, reactivate and manage users
Admin accounts	Create and assign responsibilities
Coordinators	Create and assign institutional authorities
Roles	Create and configure custom roles
Permissions	Grant, deny, inherit, delegate and revoke legitimate permissions
Temporary access	Schedule, grant, expire and revoke access
Policy Engine	Configure and publish academic and operational rules
Courses	Create, edit, publish and archive courses
Batches	Create and manage single or mixed-organization batches
Teachers	Approve, assign and manage teachers
Students	Approve, enroll and manage students
Assignments	Oversee and manage authorized academic operations
Quizzes	Configure policies and oversee assessment records
Quiz resets	Approve additional attempts and delegate reset authority
Attendance	Manage policies, records and authorized corrections
Reports	Generate authorized platform-wide reports
Certificates	Approve issuance, correction, reissue and revocation
Research	Manage projects, datasets and usage authorizations
AI agents	Configure tools, access and usage limits
Security	Manage sessions, protected accounts and security settings
Audit	Review historical administrative operations
Integrations	Manage production integrations
Branding	Configure platform identity and appearance


Super Admin must not be able to bypass fundamental security protections, retrieve existing passwords, erase audit history or accidentally remove the final active owner.
6. Accountio Admin authorities
Accountio Admin is responsible for operational management.

They may manage organizations, teacher approvals, students, courses, batches, schedules, attendance, assignments, quizzes, reports and certificate preparation according to the permissions granted by Super Admin.

They cannot elevate their own privileges, modify protected owner accounts or independently issue official certificates by default.
7. Organization Coordinator authorities
Each organization can have multiple coordinators with different permission configurations.

For example:
Authority	UAF Coordinator	GCUF Coordinator
View own students	✅	✅
Approve own students	✅	✅
View student attendance	✅	✅
Download student reports	✅	✅
Approve quiz resets	✅	❌
Distribute certificates	✅	✅
Edit global academic policies	❌	❌
View another university's students	❌	❌


These are illustrative configurations. Super Admin controls the actual permissions.

Even when UAF and GCUF students study together in the same batch, each coordinator must only see their own authorized students.
8. Teacher authorities
Teachers should manage the complete learning process for their assigned courses and batches.

Their workspace includes curriculum management, lectures, resource uploads, scheduling, QR attendance, assignment creation, configurable file deliverables, grading rubrics, question banks, quizzes, student performance, academic recovery, research recommendations and certificate recommendations.

Teachers cannot independently change global academic policies or approve additional quiz attempts unless explicitly authorized.
9. Student authorities
Students receive a simple and attractive learning workspace containing:
- Enrolled courses and learning roadmap.
- Lectures and educational resources.
- Assignments, drafts, uploads and resubmissions.
- Quizzes, results and attempt history.
- Quiz reset requests.
- Academic recovery and revision resources.
- Attendance and timetable.
- Grades and teacher feedback.
- Research opportunities and portfolio.
- Certificate progress and released certificate downloads.
- Personal reports, notifications and AI Tutor.
Students cannot access another student's private records or unpublished and locked course content.
PART 3: Core workflows
10. Registration and approval
Role	Public signup	Account approval or provisioning
Super Admin	No	Secure initial provisioning
Accountio Admin	No	Authorized Super Admin
Organization Coordinator	No	Authorized Accountio personnel
Teacher	Yes	Accountio approval
Student	Yes	Own organization or Accountio


All five roles can sign in.
Student registration
Create account
      ↓
Select university
      ↓
Verify email
      ↓
Application sent to organization
      ↓
Coordinator approves or rejects
      ↓
Account activated
      ↓
Course enrollment
      ↓
Student workspace

Independent students can apply directly through Accountio.
Teacher registration
Create account
      ↓
Provide academic information and CV
      ↓
Verify email
      ↓
Accountio approval
      ↓
Teacher account activated
      ↓
Course and batch allocation

11. Sequential learning system
This remains one of the most important features of your LMS.
Lecture 01
    ↓
Complete learning activities
    ↓
Submit mandatory assignment
    ↓
Pass mandatory quiz
    ↓
Lecture 02 unlocks
    ↓
Continue learning

The default requirements are configurable by Super Admin.
Academic policy	Initial default
Quiz passing marks	70%
Maximum quiz attempts	10
Additional attempts after approved reset	10
Sequential lecture progression	Enabled
Mandatory assignment submission	Enabled
Mandatory quiz passing	Enabled
Teacher grading before lecture unlock	Disabled
Attendance required for lecture unlock	Disabled
QR refresh interval	30 seconds
Attendance session duration	10 minutes
Certificate attendance requirement	75%
Certificate assignment completion	80%
Certificate minimum marks	60%
Certificate lecture completion	100%


No academic requirement should be hardcoded across different pages.
12. Centralized Permission Engine
The permission system must support:
Permission scope	Example
Global role	All Teachers
Organization	UAF
Role within organization	UAF Coordinators
Individual user	A specific teacher
Course	AI Engineering
Batch	Batch 2027-A
Module	Assignment Management
Page	Quiz Reset Requests
Action	Approve Quiz Reset
Temporary access	Permission valid for seven days


Permission states are Allow, Explicit Deny, Inherit and Not Applicable.

Explicit Deny overrides broader grants. Security invariants and tenant isolation remain independently enforced.

The Permission Engine must control sidebar navigation, visible actions, protected routes, server-side services and database authorization.
13. Research and Agentic AI
Accountio Agentic LMS will also provide a structured environment for Accountio research and development.
Research project	Activities
AI Munshi	OCR, Urdu handwriting, receipt extraction, accounting datasets, speech and NLP
OfficeSight	Authorized computer vision datasets, person detection, observable posture, movement and occupancy
Future projects	Additional projects configured by Accountio


Research authorization and academic grading must remain separate. Students should not automatically surrender commercial usage rights simply by submitting academic work.

Every role will also have its own AI assistant, with access restricted to that role's authorized information and actions.
PART 4: Complete production development plan
The percentages below should be calculated independently. Do not confuse application feature completion with production readiness.
Phase	Objective	Required outcome
01	Product foundation	Architecture, design system and domain models
02	Public website and authentication	Complete public pages and five-role authentication UI
03	Governance	Organizations, users, permissions and policies
04	Academic administration	Courses, batches, curriculum and schedules
05	Teacher workspace	Complete teaching and assessment functionality
06	Student workspace	Complete learning and progression functionality
07	Institutional operations	Attendance, reports and certificates
08	Research and AI	Research workspace and simulated AI interactions
09	Supporting modules	Notifications, support, settings and remaining pages
10	Frontend acceptance	Complete connected mock workflows
11	Supabase preparation	Schema, migrations, RLS and seed importer
12	Database integration	Supabase becomes the source of truth
13	Production services	Authentication, storage, email, realtime and AI
14	Security and quality	Security testing, browser E2E and performance testing
15	Deployment infrastructure	Docker, CI/CD, monitoring and backups
16	Staging deployment	Fully working production-like environment
17	User acceptance testing	Accountio and authorized institutional testing
18	Production release	Secure operational LMS


Current reported position: Approximately 75% of the frontend and mock implementation as of 2026-12-13. Actual production readiness remains unverified; see `IMPLEMENTATION_STATUS.md` for evidence and remaining work.
