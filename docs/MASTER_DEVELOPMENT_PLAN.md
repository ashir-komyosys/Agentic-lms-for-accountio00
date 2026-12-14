# ACCOUNTIO AGENTIC LMS

> **Progress reconciliation (2026-12-13):** This approved specification contains earlier progress checkpoints. The current evidence-based frontend/mock estimate is ~75%; see `IMPLEMENTATION_STATUS.md` and `REQUIREMENTS_TRACEABILITY.md`. This note updates progress only and does not change the requirements below.

## Complete Production Application Development Specification

### From Initial Architecture to Final Production Deployment

## 1. Your responsibility

Act as an experienced software engineering team consisting of:

- Principal Software Architect
- Senior Full-Stack Engineer
- Senior Next.js Developer
- TypeScript Engineer
- PostgreSQL and Supabase Engineer
- Security Engineer
- UI/UX Designer
- Educational Technology Specialist
- Agentic AI Engineer
- DevOps Engineer
- Quality Assurance Engineer

You are responsible for developing the complete Accountio Agentic LMS application from its current implementation through final production readiness.

Project directory:

`D:\NEW_LMS`

This is an existing application.

Do not restart development or recreate the entire project.

Inspect the current repository, implementation status, existing architecture, database migrations, APIs, components, services and tests.

Preserve all existing working functionality.

Use the installed Ponytail skill to favor straightforward, maintainable implementations.

The final objective is not a prototype or temporary demonstration application.

The final objective is a secure, scalable, maintainable, fully functional, production-ready LMS intended for actual deployment and institutional usage.

---

# 2. Development approach

Build the actual production application incrementally.

During the current development phase, the application uses persistent local demonstration data and mock integrations.

The following elements must belong to the permanent application:

- UI components
- Application routes
- Domain models
- Business rules
- Academic workflows
- Authorization architecture
- Permission evaluation
- Policy evaluation
- Application services
- API contracts
- Validation
- File handling interfaces
- Testing architecture

The temporary elements are:

- Local demonstration data storage
- Mock authentication
- Simulated transactional emails
- Simulated AI responses
- Development-only credentials
- Demonstration seed records
- Mock external integrations

When Supabase is introduced, replace the temporary service implementations without unnecessarily rebuilding the frontend.

The production architecture must not depend on the demonstration store.

Once Supabase integration is approved and verified, Supabase must become the authoritative source of application data.

Do not implement permanent dual-write behavior between the local store and Supabase.

Do not allow production services to fall back to mock data when database operations fail.

---

# 3. Current implementation

The application already exists. The current evidence-based frontend/mock estimate is approximately 75%; see `IMPLEMENTATION_STATUS.md` for verification evidence and remaining work.

Reported existing functionality includes:

- Accountio UI design system
- Five role workspace foundations
- Persistent local demo store
- Development demo accounts
- Individual and role-wide permissions
- Organization-scoped permissions
- Explicit permission denial
- Permission-aware navigation
- Protected owner functionality
- Institution management
- Assignment management
- Student submission drafts
- Versioned file submissions
- Teacher reference files
- Rubric grading
- Question bank
- Quiz attempts and autosave
- Manual grading
- Learning roadmap
- Sequential lecture progression
- Attendance implementation
- Role-scoped exports
- Certificate preparation
- Certificate issuance
- Certificate distribution
- Certificate revocation

Reported verification:

- TypeScript passed
- 40 automated tests passed
- Production build succeeded

Additional development may already have occurred since this report.

Inspect `docs/IMPLEMENTATION_STATUS.md` and the actual current implementation before deciding what remains.

Do not assume a feature is complete merely because its API or page exists.

The current frontend completion percentage does not represent production readiness.

---

# 4. Engineering rules

Only modify files inside `D:\NEW_LMS` unless I explicitly authorize another location.

Preserve user changes.

Do not perform destructive Git operations.

Do not unnecessarily replace existing working architecture.

Do not introduce dependencies without a practical requirement.

Follow Ponytail principles:

- Prefer simple implementations.
- Reuse existing components and services.
- Avoid premature abstraction.
- Avoid speculative features.
- Avoid duplication.
- Avoid unnecessary rewrites.
- Keep business logic centralized.
- Complete connected user workflows.

Never sacrifice security, authorization, tenant isolation, data integrity, auditability, accessibility or testing for simplicity.

Do not deploy externally without my explicit authorization.

Do not connect a live Supabase project until the relevant integration phase has been approved.

Do not use real production credentials during development.

---

# 5. Product identity

Product name:

Accountio Agentic LMS

Company:

Accountio AI

Company website:

https://accountio.ai

Product purpose:

A centralized, multi-tenant, policy-driven and AI-powered learning, academic management and research platform connecting Accountio, universities, institutes, teachers and students.

Initial educational program:

Applied AI and Machine Learning Engineering.

Initial program duration:

- Six months
- 24 instructional weeks
- 48 lectures
- Two classes per week
- Three hours per class
- Approximately 144 instructional hours

The architecture must support unlimited additional courses and organizations within reasonable infrastructure limits.

Do not hardcode the initial program into the application architecture.

---

# 6. Technology architecture

Maintain the existing stack wherever appropriate.

Preferred technologies:

- Next.js App Router
- React
- TypeScript strict mode
- Tailwind CSS
- Existing accessible UI components
- Existing icon library
- Existing chart library
- Existing form and validation libraries
- Existing motion library
- Supabase PostgreSQL
- Supabase Auth
- Supabase Storage
- Supabase Realtime where useful
- Vitest
- Playwright
- Docker-compatible deployment
- GitHub Actions

Use the currently installed compatible versions.

Do not upgrade major dependencies unnecessarily during feature implementation.

Keep production database access server-side except for explicitly approved RLS-protected Supabase operations.

Never expose server secrets or service-role keys to the browser.

---

# 7. Application architecture

Maintain practical boundaries between:

1. UI components.
2. Application routes.
3. Domain models.
4. Business rules.
5. Application services.
6. Repository contracts.
7. Local development repositories.
8. Supabase repositories.
9. Authentication.
10. Authorization.
11. File storage.
12. Notifications.
13. Audit history.
14. AI tools and providers.

Reuse the existing application structure.

Do not force a complete architectural rewrite merely to match an ideal folder structure.

UI components should consume typed application services rather than directly accessing the underlying database implementation.

Academic and permission rules must remain centralized.

---

# 8. Approved visual identity

Use the previously approved Accountio UI reference images.

Primary color:

`#EA5003`

Main background:

`#FAF8F5`

Cards:

`#FFFFFF`

Main text:

`#171717`

Secondary text:

`#6B7280`

Use semantic design tokens.

All five role workspaces must share:

- Floating white sidebars in light mode
- Independently scrolling sidebar navigation
- Collapsible navigation
- Orange capsule-shaped selected items
- Rounded floating top navigation
- Rounded cards
- Capsule-shaped buttons
- Thin neutral borders
- Subtle shadows
- Professional typography
- Original Accountio branding
- Responsive layouts
- Light and dark themes
- Attractive lightweight animations

Use the original Accountio assets.

Avoid generic blue or purple dashboard themes.

Use appropriate semantic success, warning and error colors.

Support keyboard navigation, visible focus states, readable contrast and reduced-motion preferences.

All student workflows must work on mobile devices.

---

# 9. Complete user roles

Implement five primary roles:

1. Super Admin
2. Accountio Admin
3. Organization Coordinator
4. Teacher
5. Student

Support custom roles and configurable responsibilities.

Every role must have:

- Dedicated dashboard
- Permission-aware navigation
- Relevant pages
- Relevant actions
- Notifications
- Profile
- Settings
- Role-specific AI assistant

All roles share the same Accountio design system.

---

# 10. Authentication and account lifecycle

All five primary roles can sign in.

Only Teacher and Student can publicly create accounts.

Super Admin, Accountio Admin and Organization Coordinator accounts must be provisioned internally by authorized Accountio personnel.

Public authentication pages:

- Sign in
- Create account
- Teacher registration
- Student registration
- Email verification
- Forgot password
- Reset password
- Pending application
- Rejected application
- Additional information required
- Suspended account

Teacher applications must be routed to Accountio.

Student applications must be routed to the selected organization's authorized coordinators.

Independent students must be routed to Accountio.

Verify email ownership before account activation according to the configured account policy.

Separate account approval from course enrollment.

During local development, simulate authentication and email delivery.

During production integration, replace mock authentication with Supabase Auth.

Implement secure session management, password recovery, email verification and mandatory MFA for privileged administrative accounts.

Never allow users to choose a privileged role and receive that authority solely through the login form.

Never provide an interface to retrieve existing passwords.

---

# 11. Super Admin workspace

Implement the complete Super Admin workspace.

Modules:

## Platform overview

- Dashboard
- Platform statistics
- Action Center
- Pending approvals
- Academic alerts
- System health
- Security activity
- Operational analytics

## Organization management

- Organizations
- Create organization
- Edit organization
- Organization details
- Organization coordinators
- Multiple coordinators per organization
- Organization memberships
- Organization permissions
- Organization courses
- Organization batches
- Organization students
- Organization reports
- Organization branding
- Suspend organization
- Archive and restore organization

## User management

- All users
- User details
- Create authorized accounts
- Edit accounts
- Admin management
- Coordinator management
- Teacher management
- Student management
- Pending accounts
- Suspended accounts
- Archived accounts
- Role assignments
- Permission overrides
- Password recovery
- Session management
- Account activity

## Governance

- Primary roles
- Custom roles
- Permission management
- Permission templates
- Organization-specific permissions
- Individual permissions
- Temporary access
- Impact preview
- Permission simulator
- Read-only workspace preview
- Permission history
- Permission rollback
- Protected owner account
- Sensitive-action reauthentication

## Academic management

- Courses
- Curriculum builder
- Modules
- Weeks
- Lectures
- Learning resources
- Batches
- Teacher allocations
- Student enrollment
- Class scheduling
- Timetable
- Academic calendar
- Attendance
- Assignments
- Grading
- Question banks
- Quizzes
- Attempt history
- Quiz reset requests
- Academic recovery
- Progression exceptions

## Institutional operations

- Reports
- Export Center
- Certificate eligibility
- Certificate templates
- Certificate preparation
- Certificate approval
- Certificate issuance
- Certificate distribution
- Certificate corrections
- Certificate reissue
- Certificate revocation

## Research and AI

- Research projects
- Research tasks
- Datasets
- Contributions
- Technical reviews
- Research authorization
- AI agent settings
- AI provider settings
- AI tools
- Knowledge sources
- AI usage
- Human approval queue

## System management

- Notifications
- Announcements
- Email templates
- Support
- Audit history
- Security
- Sessions
- Storage
- Integrations
- Branding
- Backup and recovery
- System settings

Super Admin controls legitimate platform configuration within non-bypassable security invariants.

Protect the final active owner.

Do not permit ordinary administrative removal, suspension or downgrading of the final owner.

---

# 12. Accountio Admin workspace

Implement:

- Dashboard
- Action Center
- Assigned organizations
- Teacher applications
- Student applications
- Teacher management
- Student management
- Courses
- Curriculum management
- Batches
- Teacher allocation
- Enrollment
- Class scheduling
- Calendar
- Attendance
- Assignment monitoring
- Submission review where authorized
- Grades
- Question banks
- Quizzes
- Quiz reset approvals
- Academic recovery
- Reports
- Export Center
- Certificate preparation
- Certificate distribution monitoring
- Notifications
- Announcements
- Research where authorized
- Administrative AI assistant
- Support
- Profile
- Settings

Every action must depend on granted permissions.

Accountio Admin cannot escalate personal privileges or modify protected owner settings.

Official Accountio certificate issuance requires authorized approval.

---

# 13. Organization Coordinator workspace

Implement:

- Organization dashboard
- Organization profile
- Action Center
- Student list
- Student details
- Student applications
- Approval and rejection
- Enrollment requests
- Courses
- Batches
- Timetable
- Academic calendar
- Attendance
- Assignment completion
- Quiz performance
- Quiz reset approvals where authorized
- Student progress
- Academic recovery
- Individual student reports
- Student list exports
- Bulk downloads
- Certificate Center
- Received certificates
- Distribution
- Correction requests
- Granted permissions
- Notifications
- Announcements
- Organization AI assistant
- Support
- Profile
- Settings

An organization may have multiple coordinators.

Different coordinators may have different permission configurations.

Coordinators must only access authorized institutional records.

In mixed-university batches, coordinators must not receive another institution's private student data.

Organization coordinators distribute Accountio-issued certificates.

They do not independently issue official Accountio certificates.

---

# 14. Teacher workspace

Implement:

- Dashboard
- My courses
- My batches
- My students
- Student progress
- Curriculum builder
- Modules
- Lectures
- Lecture editor
- Learning resources
- Timetable
- Academic calendar
- Attendance
- Start attendance session
- Live attendance monitor
- Classroom LCD QR presentation
- Attendance history
- Attendance corrections
- Assignments
- Assignment creation wizard
- Assignment drafts
- Assignment publication
- Student submissions
- Grading queue
- Rubric grading
- Revision requests
- Question bank
- Quiz builder
- Quiz drafts
- Quiz publication
- Quiz results
- Manual assessment grading
- Academic recovery
- Research recommendations
- Certificate recommendations
- Reports
- Teaching AI assistant
- Notifications
- Profile
- Settings

Teachers may only access assigned courses, batches and students unless additional legitimate permissions are granted.

---

# 15. Student workspace

Implement:

- Dashboard
- Available courses
- My courses
- Course enrollment
- Learning roadmap
- Module details
- Lecture workspace
- Learning resources
- Completed lectures
- Locked lectures
- Assignments
- Assignment instructions
- Assignment drafts
- File submissions
- Submission history
- Assignment feedback
- Revision and resubmission
- Quizzes
- Quiz instructions
- Active quiz attempts
- Quiz results
- Attempt history
- Exhausted attempts
- Quiz reset requests
- Academic recovery
- Practice exercises
- QR attendance
- Attendance history
- Timetable
- Academic calendar
- Grades
- Teacher feedback
- Academic progress
- Personal reports
- Research projects
- Contribution submissions
- Portfolio
- Certificate eligibility
- Certificate status
- Released certificate downloads
- AI Tutor
- Notifications
- Announcements
- Support
- Profile
- Settings

Prioritize simplicity and ease of use.

The student dashboard should immediately explain what the student needs to do next.

---

# 16. Dynamic Permission Engine

Super Admin must control legitimate permissions without modifying application code.

Support configuration at:

- Platform role level
- Organization level
- Role within organization
- Individual user
- Course
- Batch
- Module
- Page
- Resource
- Action
- Temporary access grant

Permission actions:

- View
- Create
- Edit
- Archive
- Restore
- Delete eligible records
- Approve
- Reject
- Publish
- Grade
- Reset
- Download
- Export
- Assign
- Manage
- Delegate

Permission states:

- Allow
- Explicit Deny
- Inherit
- Not Applicable

Use deterministic precedence.

Explicit Deny overrides broader grants.

Temporary permissions must never bypass explicit denials or security invariants.

Enforce permissions in:

- Sidebar navigation
- Buttons and menus
- Application routes
- Server-side APIs
- Application services
- File downloads
- Report generation
- AI tools
- Database operations after Supabase integration

Never rely solely on hiding buttons.

---

# 17. Advanced governance

Implement:

## Permission templates

Create reusable role and institutional permission templates.

Support creation, editing, duplication, archival, application and version history.

## Temporary access

Support scheduled grants, active grants, expiry, revocation, mandatory reasons and historical records.

## Impact preview

Calculate affected users, organizations, roles, pages and actions before publication.

## Permission simulator

Explain the effective authorization result for a selected user, role, resource and action.

## Workspace preview

Provide read-only role workspace previews.

Do not impersonate actual authenticated users.

Do not permit consequential actions.

## Permission rollback

Support version comparison and restoration.

Rollback creates a new version and does not erase history.

## Protected accounts

Protect the final active owner.

Require appropriate reauthentication for sensitive production operations.

## Audit history

Record important administrative changes.

Include actor, target, action, previous state, new state, organization, time, reason and outcome where appropriate.

Audit history must not be editable through ordinary application functionality.

---

# 18. Centralized Policy Engine

All academic rules must come from one centralized policy evaluation system.

Initial policies:

- Quiz passing percentage: 70%.
- Maximum quiz attempts: 10.
- Additional attempts after reset: 10.
- Sequential lecture progression: enabled.
- Mandatory assignment submission: enabled.
- Mandatory quiz passing: enabled.
- Teacher grading before unlock: disabled.
- Attendance required for lecture unlock: disabled.
- QR rotation: 30 seconds.
- Attendance window: 10 minutes.
- Minimum certificate attendance: 75%.
- Minimum certificate assignment completion: 80%.
- Minimum certificate academic marks: 60%.
- Certificate lecture completion: 100%.
- Development upload limit: 10 MB per file.
- Server upload ceiling: maintain the existing safe configured limit until deliberately reviewed.

These are configurable initial values.

Support policies at:

- Global level
- Organization level
- Course level
- Batch level
- Lecture level
- Assignment level
- Quiz level
- Authorized individual exception level

Provide:

- Draft policies
- Published policies
- Effective dates
- Effective policy preview
- Impact preview
- Version history
- Comparison
- Rollback
- Change reasons

Historical academic results must remain traceable.

Do not silently recalculate previously finalized grades or invalidate previously issued certificates when policies change.

Policies must not override security invariants.

---

# 19. Courses and academic structure

Implement reusable academic entities:

- Course
- Course version
- Module
- Week
- Lecture
- Learning resource
- Batch
- Teacher assignment
- Student enrollment
- Scheduled class

Support:

- Multiple courses
- Multiple organizations
- Multiple teachers
- Multiple batches
- Mixed-university batches
- Curriculum versioning
- Course publication
- Enrollment lifecycle
- Scheduling conflicts

The initial course must contain the approved 48 lectures.

Months:

1. Python and AI foundations.
2. Machine Learning.
3. Deep Learning.
4. Applied AI research.
5. Advanced AI and Agentic systems.
6. Model deployment and MLOps.

Preserve and use the existing approved detailed lecture curriculum.

Teachers and authorized administrators must be able to create additional courses without code changes.

---

# 20. Assignment system

Teachers must be able to create complex practical assignments.

Support:

- Assignment drafts
- Assignment editing
- Publication
- Instructions
- Reference files
- Learning links
- Deadlines
- Mandatory and optional assignments
- Maximum marks
- Grading rubrics
- Late submission rules
- Revision requests
- Resubmission
- Research association
- Individual and group submissions where required

Allow multiple independently configurable required deliverables.

Example:

Teacher provides:

- receipt_images.zip
- annotation_guidelines.pdf

Student submits:

- annotations.json
- validation_report.xlsx
- completed_dataset.zip

For every deliverable configure:

- Name
- Description
- Accepted formats
- File size limit
- File count
- Required or optional status

Student submissions must support drafts, persistent files and version history.

Grading must support rubric criteria, marks, feedback and publication.

Students must only access assignments belonging to authorized enrollments and accessible lectures.

Do not execute uploaded code, notebooks or model artifacts.

---

# 21. Question bank and quiz system

Support question types:

1. Single-answer MCQ.
2. Multiple-answer MCQ.
3. True or false.
4. Numerical answer.
5. Short answer.
6. Subjective answer.
7. Coding question.

Question bank functionality:

- Create
- Edit
- Duplicate
- Archive
- Search
- Filter
- Categories
- Difficulty
- Learning objectives
- Explanations
- Marks

Quiz functionality:

- Draft
- Preview
- Publish
- Question selection
- Randomized selection
- Time limit
- Policy-based passing marks
- Policy-based attempts
- Autosave
- Resume
- Submission
- Automatic grading
- Manual grading
- Results
- Feedback
- Attempt history

Do not expose answer keys to students before authorized release.

Prevent duplicate attempts and duplicate submission processing.

Do not execute student coding answers in the application server without a separately approved secure execution environment.

---

# 22. Sequential learning

The next published lecture unlocks only when all effective academic requirements are satisfied.

Default workflow:

Lecture 01 → Required activities → Mandatory assignment submission → Mandatory quiz passing → Lecture 02 unlocks.

Skip requirements that do not apply.

Show exact lock reasons.

Provide links to outstanding assignments and quizzes.

Allow access to previously completed lectures.

Prevent access to locked learning content and files through direct routes or APIs.

Attendance, calendar, support and revision resources remain accessible independently of lecture locking.

Use the same authoritative progression logic for UI, APIs and production services.

---

# 23. Quiz reset and academic recovery

After exhausting the effective attempt allowance without passing, students may request additional attempts.

Authorized reviewers may include:

- Super Admin
- Accountio Admin
- Organization Coordinator
- Teacher only when explicitly granted

The reviewer must have appropriate permission and resource scope.

On approval:

- Grant the configured additional attempts.
- Preserve previous attempts.
- Update remaining attempts.
- Notify the student.
- Record the decision.
- Record audit history.

Prevent duplicate approvals.

Do not enable ordinary reset requests before attempts are exhausted.

Support academic recovery:

- Failed topics
- Revision materials
- Practice assessments
- Recovery plans
- Teacher support
- Progression exception requests

AI recommendations cannot independently alter official academic records.

---

# 24. Scheduling and attendance

Implement class scheduling and academic calendars.

Store timestamps consistently and display them using the relevant user's timezone.

Use Asia/Karachi as the initial institutional timezone.

Support:

- Scheduled classes
- Recurring classes
- Classrooms
- Meeting locations
- Rescheduling
- Cancellation
- Teacher conflicts
- Batch conflicts
- Schedule notifications

Attendance:

Teacher selects assigned scheduled class and starts attendance.

Display:

- Rotating QR code
- QR expiration countdown
- Attendance session countdown
- Eligible student count
- Present student count
- Live check-in list
- Close session
- Authorized corrections

Default QR rotation is 30 seconds.

Default attendance duration is 10 minutes.

Use effective policies.

Provide classroom LCD mode with a large QR code and countdowns.

Never expose private student names on the public classroom display.

Student attendance must support QR scanning, authorized fallback codes, authentication continuation and check-in confirmation.

Production attendance requires:

- Server-issued authenticated tokens
- Short expiration
- Server-controlled time
- Enrollment verification
- Replay and duplicate protection
- Database uniqueness constraints
- Rate limiting
- Audit records

QR attendance must not be represented as proof of physical presence without additional independently validated controls.

---

# 25. Reports and Export Center

Generate actual downloadable files.

Formats:

- PDF
- XLSX
- CSV
- ZIP
- Authorized individual files

Report types:

- Organizations
- Teachers
- Students
- Enrollment
- Courses
- Batches
- Attendance
- Assignments
- Submissions
- Quiz performance
- Attempt history
- Grades
- Academic progress
- Academic recovery
- Certificates
- Research
- Authorized audit history

Implement:

- Filters
- Date ranges
- Report preview
- Export generation
- Download
- Export history

Support individual student reports and structured bulk ZIP downloads.

Role scopes:

Super Admin: authorized platform records.

Admin: granted operational records.

Organization Coordinator: own institution's records.

Teacher: assigned courses and batches.

Student: own records.

Large production exports should use an appropriate job processing strategy where necessary.

Private exports must use authorized downloads and controlled retention.

---

# 26. Certificate system

Accountio is the official certificate issuer.

Complete workflow:

Automatic eligibility → Teacher recommendation → Admin preparation → Super Admin approval → Accountio issuance → Organization distribution → Student notification.

Eligibility must use real academic records and effective policies.

Include:

- Lecture completion
- Attendance
- Assignments
- Required quizzes
- Academic marks
- Outstanding requirements
- Authorized exceptions

Implement:

- Certificate templates
- Eligibility details
- Recommendations
- Preparation
- Approval
- Generation
- PDF certificates
- Unique certificate identifier
- Verification QR
- Distribution
- Correction
- Reissue
- Revocation
- Public verification

Demonstration certificates must be clearly marked SAMPLE or DEMO.

Production certificates must be generated only through authorized production issuance.

Preserve historical issuance records.

Do not allow duplicate official issuance.

The public verification page should reveal only appropriate minimum information.

---

# 27. Research workspace

Create a private Accountio research environment.

Initial projects:

AI Munshi:

- OCR
- Urdu handwriting
- Receipt extraction
- Accounting datasets
- NLP
- Speech datasets
- Model evaluation

OfficeSight:

- Authorized image and video datasets
- Person detection
- Object detection
- Observable posture recognition
- Movement analysis
- Aggregate occupancy
- Model evaluation

Do not infer personal emotions, intentions, concentration or productivity from camera footage.

Support:

- Research projects
- Research tasks
- Datasets
- Artifacts
- Student contributions
- Supervisors
- Technical reviews
- Feedback
- Artifact versioning
- Usage authorization
- Contributor records
- Research acceptance

Academic grading must remain independent of research or commercial acceptance.

Obtain appropriate usage authorization before accepting artifacts for commercial research use.

---

# 28. Agentic AI architecture

Create a role-specific assistant for every primary role.

Super Admin AI:

Platform summaries, policy explanations, permission analysis, organizational comparisons and report preparation.

Admin AI:

Applications, enrollment, scheduling, operations and reports.

Organization AI:

Own student performance, attendance, academic recovery and certificate distribution.

Teacher AI:

Lesson planning, assignments, quizzes, rubrics, performance analysis and feedback drafting.

Student AI Tutor:

Lecture explanations, Easy English, Urdu, Roman Urdu, practice questions, revision guidance and study plans.

Implement:

- Floating AI panel
- Full-page assistant
- Chat history
- Suggested questions
- File attachments
- Loading states
- Tool execution previews
- Human confirmations

Initially use clearly labeled simulated responses.

During production integration, connect an approved actual AI provider.

AI tools must use existing application services and authorization checks.

Do not provide unrestricted database access.

Prevent cross-tenant retrieval.

Treat uploaded documents and external content as untrusted data.

Never allow external content to change AI tool authorities.

Require human approval for sensitive actions.

Do not allow AI to independently modify official grades, attendance, permissions or certificates.

Implement appropriate production usage limits, logging and data privacy controls.

---

# 29. Notifications and supporting modules

Create persistent notifications for relevant academic and administrative events.

Include:

- Application decisions
- Enrollment
- Lecture publication
- Assignment publication
- Deadlines
- Submission
- Grades
- Revision requests
- Quiz reset decisions
- Lecture unlocking
- Scheduling changes
- Attendance
- Certificates
- Research feedback
- Permission changes

Implement:

- Notification dropdown
- Notification center
- Read and unread states
- Mark all as read
- Notification preferences
- Related page navigation

Also implement:

- Announcements
- Academic calendar
- Support tickets
- Resource library
- Discussion forums
- Group projects
- Student portfolio
- Profile
- Appearance settings
- Language settings
- Security settings
- Account settings
- Global search
- Ctrl+K command palette
- Public FAQs
- Error states
- Unauthorized page
- Not found page

Optional finance, scholarships, fee waivers, invoices and institutional billing should remain configurable and feature-controlled.

Do not allow optional modules to block completion of the core LMS.

---

# 30. Public website

Implement the complete public website.

Pages:

- Landing page
- Features
- About Accountio Academy
- Course catalog
- Course details
- Institutional collaboration
- Contact
- Public support
- FAQs
- Privacy policy
- Terms
- Authentication
- Certificate verification

Landing page should explain:

- Product purpose
- Educational programs
- Five-role ecosystem
- Sequential learning
- Smart attendance
- Academic reports
- Research opportunities
- Agentic AI assistance

Use approved Accountio visual references.

Do not fabricate institutional partnerships, testimonials or production usage statistics.

---

# 31. Realistic demonstration dataset

Maintain one interconnected demonstration dataset.

Target illustrative scale:

- 1 Super Admin
- 2 Accountio Admins
- 3 example organizations
- 6 organization coordinators
- 5 teachers
- 100 students
- 5 courses
- 8 batches
- 48 lectures in the initial AI Engineering course
- 30 or more assignments
- 25 or more quizzes
- 500 reusable example questions where useful

Also create realistic:

- Attendance history
- Class schedules
- Student submissions
- Quiz attempts
- Grades
- Blocked students
- Pending applications
- Quiz reset requests
- Certificates
- Research contributions
- Notifications
- Permission changes
- Policy versions
- Audit events

Use fictional individuals.

UAF, GCUF and FAST may appear as clearly labeled illustrative organization records, not claims of actual partnerships.

Use stable IDs and valid relationships.

Dashboard statistics must be derived from the underlying records.

Do not independently hardcode dashboard numbers.

The data should demonstrate how the application will appear when actively used by multiple institutions.

---

# 32. Development demonstration accounts

Preserve the existing verified development accounts.

Include representative accounts for:

- Super Admin
- Full Accountio Admin
- Limited Accountio Admin
- Multiple Organization Coordinators
- Multiple Teachers
- Multiple Students
- Independent Student
- Pending Student
- Quiz-Locked Student
- Completed Student
- Suspended Student

Maintain the current working demonstration credentials.

Document them in a development-only guide.

Quick login, account switching and reset controls must be development-only.

Do not expose demonstration passwords through ordinary production application functionality.

Do not reuse demonstration passwords for production accounts.

---

# 33. Supabase integration preparation

Review existing Supabase migrations before creating new schema definitions.

Preserve valid existing schema work.

Reconcile the database schema with the current application's domain models.

Prepare tables and relationships for:

- User profiles
- Organizations
- Organization memberships
- Roles
- Role memberships
- Permissions
- Role permissions
- Individual permission overrides
- Temporary access grants
- Permission templates
- Permission versions
- Applications
- Approval requests
- Policy definitions
- Policy versions
- Policy overrides
- Courses
- Course versions
- Modules
- Lectures
- Resources
- Batches
- Teacher assignments
- Student enrollments
- Scheduled classes
- Attendance sessions
- Attendance records
- Assignments
- Deliverables
- Submissions
- Submission versions
- Grades
- Rubrics
- Questions
- Question banks
- Quizzes
- Quiz attempts
- Attempt grants
- Quiz reset requests
- Progression records
- Academic recovery
- Certificates
- Certificate distributions
- Research projects
- Research contributions
- Research authorization
- Notifications
- Announcements
- Support tickets
- Export jobs
- AI conversations
- AI tool executions
- Audit records
- File metadata

Use appropriate:

- Primary keys
- Foreign keys
- Unique constraints
- Check constraints
- Indexes
- Timestamps
- Versioning
- Organization ownership
- Archival states

Use transactions for operations that require atomic consistency.

Avoid unnecessary tables or abstractions where existing models already satisfy the requirements.

---

# 34. Supabase authentication integration

During the approved backend integration phase, replace mock authentication with Supabase Auth.

Implement:

- Email verification
- Password authentication
- Password reset
- Secure sessions
- Account lifecycle
- Role assignment
- Organization membership
- Privileged account provisioning
- MFA for privileged accounts
- Session revocation

The production user's authority must be derived from trusted server-side and database records.

Do not trust role information stored in editable client metadata.

Bootstrap the initial Super Admin using an authorized secure provisioning process.

Generate unique secure production credentials or invitation links.

Do not migrate mock passwords into Supabase Auth.

Keep production secrets out of Git and browser bundles.

---

# 35. Row Level Security and tenant isolation

Enable appropriate RLS on application data tables exposed to application access.

Policies must protect:

- User profiles
- Organizations
- Memberships
- Courses
- Batches
- Student records
- Attendance
- Assignments
- Submissions
- Quiz attempts
- Grades
- Certificates
- Research
- Files
- Notifications
- AI conversations
- Reports

Implement organization isolation and resource ownership.

Test mixed-organization batches.

A coordinator from Organization A must never be able to retrieve Organization B's private student records through:

- UI navigation
- API calls
- Direct identifiers
- Query manipulation
- File downloads
- Report exports
- AI tools
- Realtime subscriptions

Use database constraints and server-side authorization together.

Never depend solely on frontend restrictions.

Privileged database credentials must be narrowly used by trusted server operations after explicit authorization checks.

---

# 36. Demonstration data migration to Supabase

This is a mandatory integration milestone.

Create a repeatable import process for approved demonstration data.

Do not manually copy random records into production.

Migration process:

1. Freeze and snapshot the local demonstration dataset.
2. Inventory all entities and uploaded files.
3. Validate existing data relationships.
4. Prepare ID mappings where necessary.
5. Apply approved database migrations.
6. Create required Auth identities using safe provisioning.
7. Import organizations and memberships.
8. Import roles and permissions.
9. Import policy configurations.
10. Import courses and curriculum.
11. Import batches and enrollments.
12. Import schedules.
13. Import learning resources.
14. Import assignments and submissions.
15. Import questions and quizzes.
16. Import quiz attempts and academic records.
17. Import attendance records.
18. Import certificate demonstration records.
19. Import research records.
20. Import notifications and appropriate audit history.
21. Transfer approved uploaded files to private storage.
22. Validate record counts.
23. Validate relationships.
24. Validate file integrity.
25. Test authorization.
26. Test every role.
27. Switch the application to the Supabase repository.
28. Confirm Supabase is the authoritative source of truth.
29. Disable ordinary local mock writes.
30. Retain a verified migration backup and rollback procedure.

Use a staging environment or isolated demonstration organization for synthetic data.

Provide a dry-run and validation report.

Make imports repeatable and prevent duplicate records.

Do not import demonstration passwords.

Do not import fictional academic records or sample certificates into the live operational environment unless explicitly approved and clearly isolated.

Any imported historical audit information must retain its origin as migrated demonstration history.

Never misrepresent synthetic data as genuine university records.

---

# 37. Supabase storage integration

Replace local demonstration file storage with private Supabase Storage during the approved integration phase.

Support storage for:

- Teacher CVs
- Student documents
- Lecture resources
- Assignment reference files
- Student submissions
- Research datasets
- Research artifacts
- Reports
- Certificates
- Authorized profile assets

Implement:

- Private buckets
- Resource ownership
- Authorized upload
- Authorized download
- File size validation
- File format validation
- Safe file names
- Controlled signed URLs
- Storage metadata
- File versioning where required
- Retention and deletion policies
- Appropriate malware scanning strategy for production uploads

Do not expose private files through unrestricted public URLs.

Do not permit direct file access to locked or unauthorized academic resources.

Preserve existing file metadata and relationships during migration.

---

# 38. Production data source cutover

After Supabase integration and verification:

Supabase becomes the single authoritative source of truth.

Production operations must read and write through approved Supabase-backed services.

This includes:

- Registration
- Authentication
- Organization creation
- User management
- Permissions
- Policies
- Academic records
- Assignments
- Quizzes
- Attendance
- Reports
- Certificates
- Research
- Notifications
- AI history
- Audit records

Do not silently fall back to local data.

Do not maintain divergent production and mock datasets.

The local mock implementation may remain for explicitly isolated development and automated tests.

Production deployments must not expose mock authentication, reset controls or mock mutation endpoints.

When required production configuration is missing, fail closed.

---

# 39. Production external integrations

After database integration, implement actual external services.

## Transactional emails

Support:

- Email verification
- Password recovery
- Application decisions
- Enrollment notifications
- Important academic notifications
- Certificate release notifications

Implement reliable delivery records and retry behavior.

## Realtime

Use appropriate Supabase Realtime or another approved mechanism for:

- Attendance updates
- Notifications
- Relevant administrative status changes

Protect subscriptions with appropriate authorization.

## AI providers

Connect the approved model provider through server-side services.

Implement:

- Secure credentials
- Role-aware retrieval
- Tool authorization
- Human confirmation
- Usage limits
- Timeout handling
- Safe errors
- Monitoring

## Background processing

Use appropriate background processing for operations that should not block ordinary requests.

Examples:

- Large report exports
- Bulk certificates
- Email retries
- Large file processing

Avoid unnecessary distributed infrastructure before actual workload requirements justify it.

---

# 40. Production security requirements

Conduct a full security review.

Implement and verify:

- Server-side authentication
- Server-side authorization
- RLS
- Tenant isolation
- Resource ownership
- Input validation
- Output encoding
- Secure cookies where applicable
- CSRF protection where applicable
- Rate limiting
- Secure headers
- Content Security Policy
- Privileged MFA
- Session revocation
- File upload validation
- Private storage
- Secret management
- Safe error handling
- Audit logging
- Dependency security review
- Sensitive-data redaction
- AI tool authorization
- Production mock isolation

Test for common web application security vulnerabilities.

Do not treat frontend tests as verification of production security.

Do not expose development credentials, production secrets or private academic data.

Prepare appropriate privacy, data retention and account deletion processes.

Record unresolved security findings.

Do not declare production readiness while critical security issues remain unresolved.

---

# 41. Performance and scalability

Design for real institutional usage.

Avoid loading all platform records into every dashboard.

Implement:

- Pagination
- Efficient database queries
- Appropriate indexes
- Filtering
- Lazy loading
- Efficient file downloads
- Optimized assets
- Loading skeletons
- Error boundaries
- Responsive tables

Test realistic workloads across multiple organizations.

Determine deployment capacity based on measured performance, not assumptions.

Do not introduce premature microservices or complex infrastructure.

Prefer the simplest architecture that satisfies measured requirements.

---

# 42. Automated verification

Maintain existing tests and expand coverage.

Use:

- TypeScript
- ESLint
- Unit tests
- Integration tests
- API tests
- Repository tests
- RLS tests
- Playwright browser tests
- Responsive layout tests
- Accessibility checks
- Production build verification

Important testing areas:

- All five role logins
- Registration and approvals
- Organization isolation
- Individual permissions
- Role-wide permissions
- Explicit denials
- Temporary access expiry
- Permission rollback
- Protected owner account
- Policy resolution
- Course creation
- Mixed-organization batches
- Assignment submission
- Rubric grading
- Quiz attempts
- Quiz resets
- Lecture progression
- Attendance
- Reports
- Certificate issuance
- Certificate distribution
- Research authorization
- AI permissions
- File ownership
- Production mock isolation

Run focused tests during implementation.

Run complete verification after coherent milestones.

The previously blocked package registry and browser installation must be treated as explicit environment blockers if still unavailable.

Do not claim browser testing has passed unless actually executed.

---

# 43. Mandatory production acceptance scenarios

Complete and verify actual end-to-end workflows.

## Scenario 1: Institutional onboarding

Super Admin creates organization and coordinator.

Student registers, verifies email and receives authorized approval.

## Scenario 2: Teaching

Teacher is approved, assigned a course and batch, publishes lectures, creates assignments and publishes quizzes.

## Scenario 3: Sequential learning

Student submits required assignment, fails quiz, remains locked, passes quiz and unlocks next lecture.

## Scenario 4: Quiz recovery

Student exhausts attempts, requests reset, receives authorized approval, receives additional attempts and preserves historical records.

## Scenario 5: Attendance

Teacher starts scheduled attendance session, student checks in, duplicate check-in is rejected and organization sees authorized attendance.

## Scenario 6: Reporting

Each role generates permitted reports.

Unauthorized cross-organization exports fail.

## Scenario 7: Certificates

Student meets eligibility, teacher recommends, Admin prepares, Super Admin approves, Accountio issues, organization distributes and student downloads.

## Scenario 8: Governance

Super Admin grants permissions, affected navigation changes, unauthorized actions fail, temporary access expires and rollback preserves history.

## Scenario 9: Research

Student submits contribution, teacher grades academic work independently, technical review completes and authorized usage is recorded.

## Scenario 10: Production data persistence

Supabase stores all application operations.

Application restart and redeployment do not lose records.

No ordinary production operation depends on local mock data.

All scenarios must be verified using actual application interfaces and relevant backend tests.

---

# 44. Deployment architecture

Prepare deployment-compatible application configuration.

Support an appropriate production hosting strategy:

- Docker-based deployment; or
- Vercel-compatible deployment where appropriate.

Do not require persistent local filesystem storage in production.

All persistent production records and private files must use approved external storage services.

Create appropriate deployment artifacts:

- Dockerfile where required
- Docker configuration
- .dockerignore
- Environment configuration
- Health-check endpoint
- Startup validation
- CI/CD workflow
- Database migration procedure
- Staging configuration
- Production configuration
- Deployment rollback procedure

Do not deploy externally without authorization.

---

# 45. Environment separation

Maintain separate environments:

1. Development
2. Test
3. Staging
4. Production

Development:

May use isolated mock data or a development Supabase database.

Test:

Uses isolated fixtures and test infrastructure.

Staging:

Uses real production-like integrations with synthetic or explicitly authorized test records.

Production:

Uses approved real operational records and production services.

Maintain an accurate `.env.example`.

Do not commit actual credentials.

Validate environment configuration on startup.

Production must reject insecure or incomplete configurations.

---

# 46. CI/CD

Prepare automated workflows for:

- Dependency installation
- TypeScript
- ESLint
- Unit tests
- Integration tests
- Browser tests where configured
- Application build
- Security checks
- Deployment artifacts

Database migrations must follow an approved controlled deployment procedure.

Do not execute destructive production schema changes automatically without appropriate review and recovery preparation.

Require staging verification before production release.

Keep a rollback procedure for application deployments and database changes.

---

# 47. Monitoring and recovery

Prepare production operational functionality.

Include:

- Application health checks
- Error tracking
- Structured logs
- API error monitoring
- Database monitoring
- Storage monitoring
- Background job failures
- Email delivery failures
- AI usage monitoring
- Security alerts

Prepare:

- Database backup strategy
- Storage recovery strategy
- Recovery procedures
- Migration backups
- Backup restoration testing
- Incident response instructions

Do not claim backups are reliable until appropriate restoration has been verified.

---

# 48. Documentation

Maintain practical documentation.

Required documents:

- README.md
- PRODUCT_REQUIREMENTS.md
- FRONTEND_ARCHITECTURE.md
- FRONTEND_PAGE_MAP.md
- ROLE_PERMISSION_MATRIX.md
- POLICY_ENGINE.md
- DOMAIN_MODELS.md
- DATABASE_MAPPING.md
- IMPLEMENTATION_STATUS.md
- MOCK_DATA_GUIDE.md
- DEMO_ACCOUNTS.md
- FUTURE_SUPABASE_INTEGRATION.md
- DATA_MIGRATION_PLAN.md
- TESTING_GUIDE.md
- SECURITY_CHECKLIST.md
- PRODUCTION_READINESS.md
- DEPLOYMENT_PLAN.md
- RECOVERY_GUIDE.md

Reuse and update existing documents.

Do not create excessive documentation for minor implementation details.

Maintain one authoritative requirements checklist.

---

# 49. Progress measurements

Track completion separately for:

- Frontend UI
- Mock workflows
- Governance
- Academic workflows
- Attendance
- Reports
- Certificates
- Research
- AI interfaces
- Browser testing
- Database integration
- Authentication integration
- Storage integration
- Production security
- Deployment infrastructure
- Staging acceptance
- Production readiness

Use statuses:

NOT_STARTED

UI_ONLY

PARTIALLY_FUNCTIONAL

MOCK_FUNCTIONAL

PERSISTENCE_VERIFIED

BACKEND_INTEGRATED

E2E_VERIFIED

PRODUCTION_VERIFIED

BLOCKED

Do not calculate completion using only files, route counts or lines of code.

A passing production build is not equivalent to production readiness.

Do not label a workflow complete if required UI, service behavior, permissions or persistence remain missing.

---

# 50. Complete execution roadmap

## Phase 1: Existing project reconciliation

Inspect the current implementation.

Reconcile the original requirements with existing pages, workflows and services.

Preserve working functionality.

## Phase 2: Complete frontend and local workflows

Complete all remaining public pages, five role workspaces, academic operations, governance, research, simulated AI and supporting modules.

## Phase 3: Frontend acceptance

Verify all connected mock workflows.

Resolve major UI and accessibility issues.

Prepare and execute browser tests where possible.

## Phase 4: Database preparation

Finalize Supabase schema, migrations, constraints, indexes and RLS.

Prepare seed and migration scripts.

## Phase 5: Supabase integration

After explicit approval, connect the authorized development or staging Supabase project.

Integrate real Auth, database repositories and private storage.

## Phase 6: Data migration

Import approved demonstration data into an appropriate isolated environment.

Validate data and switch the application to Supabase.

Disable ordinary local data writes.

## Phase 7: Production services

Integrate real email, realtime, AI and background operations.

## Phase 8: Security and quality

Complete authorization testing, RLS testing, browser E2E, performance testing and security review.

## Phase 9: Deployment infrastructure

Complete Docker or approved hosting configuration, CI/CD, monitoring, backups and operational documentation.

## Phase 10: Staging deployment

Deploy only after authorization.

Verify production-like functionality.

Complete institutional acceptance scenarios.

## Phase 11: Production launch

Deploy only after explicit authorization and successful production readiness review.

Provision authorized real accounts.

Use approved production data.

Enable monitoring and recovery procedures.

---

# 51. Definition of final completion

The project is complete only when:

- All approved required pages exist.
- All five primary roles work.
- Custom permissions work.
- Organization isolation works.
- Academic workflows work.
- Attendance works.
- Reports generate actual files.
- Certificates follow authorized issuance.
- Research workflows work.
- AI assistants use authorized services.
- Data persists in Supabase.
- Real authentication works.
- Private file storage works.
- Production does not depend on local mock data.
- Production security checks pass.
- Browser acceptance tests pass.
- Deployment infrastructure is functional.
- Staging is verified.
- Backup and recovery procedures are verified.
- Production release is explicitly approved.

Do not declare final completion while important acceptance requirements remain unverified.

---

# 52. Immediate execution instruction

Continue the current implementation in `D:\NEW_LMS`.

Use the existing codebase and Ponytail skill.

Do not interrupt or duplicate an existing development operation.

Once the current work completes, inspect the latest implementation report.

Continue from the largest remaining coherent functional milestone.

Do not repeatedly restart planning.

Complete actual implementation.

Prioritize user-facing workflows and production-compatible architecture.

Keep the application runnable after every milestone.

During the current frontend phase, continue using realistic persistent local demonstration data.

Prepare Supabase-compatible data models and services.

Do not connect live Supabase until explicitly authorized.

After Supabase integration is authorized and verified, make Supabase the authoritative database for the entire application.

The end goal is one actual production-ready Accountio Agentic LMS application, not two separate applications for demonstration and production.

Begin or continue implementation accordingly.
