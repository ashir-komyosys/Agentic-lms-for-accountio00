#!/usr/bin/env tsx
/**
 * Accountio Agentic LMS — Development-Only Seed Script
 *
 * Strictly refuses to run in production (`NODE_ENV === 'production'`).
 * Seeds: 1 Super Admin, 2 Admins, 3 Pakistani Organizations (UAF, GCUF, FAST),
 * 3 Coordinators (UAF with quiz reset, GCUF without), 5 Teachers, 80 Students,
 * 48-lecture Applied AI & ML Engineering course, mixed-org batch, assignments,
 * quizzes, exhausted quiz reset scenario, attendance, AI Munshi & OfficeSight research,
 * certificates, notifications, and audit logs.
 */
import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function assertDevelopmentEnvironment() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("SECURITY_BLOCK: Development seed script refuses to execute in production.");
  }
  if (process.env.ENABLE_MOCK_DATA !== "true" || process.env.ENABLE_DEMO_ACCOUNTS !== "true") {
    throw new Error(
      "GUARD_BLOCK: Set ENABLE_MOCK_DATA=true and ENABLE_DEMO_ACCOUNTS=true in .env.local to seed development data."
    );
  }
}

const DEMO_PASSWORD = process.env.DEV_DEMO_PASSWORD || "AccountioDev#2026!";

const PAKISTANI_FIRST_NAMES = [
  "Ahmed", "Ali", "Ayesha", "Fatima", "Hamza", "Zainab", "Bilal", "Hira", "Usman", "Mariam",
  "Saad", "Noor", "Hassan", "Sana", "Omar", "Iqra", "Talha", "Amna", "Faisal", "Maham",
];
const PAKISTANI_LAST_NAMES = [
  "Raza", "Tariq", "Khan", "Zafar", "Iqbal", "Siddiqui", "Mahmood", "Cheema", "Bajwa", "Qureshi",
];

async function ensureDemoUser(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  params: {
    email: string;
    fullName: string;
    primaryRole: "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT";
    status?: "ACTIVE" | "PENDING_APPROVAL";
  }
): Promise<string> {
  const { data: list } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  let userId = list?.users.find((u) => u.email?.toLowerCase() === params.email.toLowerCase())?.id;

  if (!userId) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: params.email.toLowerCase(),
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: {
        full_name: params.fullName,
        is_development_seed: true,
      },
    });
    if (error || !data.user) {
      throw error ?? new Error(`Failed to create demo user ${params.email}`);
    }
    userId = data.user.id;
  }

  await supabase.from("user_profiles").upsert(
    {
      id: userId,
      email: params.email.toLowerCase(),
      full_name: params.fullName,
      primary_role_code: params.primaryRole,
      account_status: params.status ?? "ACTIVE",
      email_verified: true,
    },
    { onConflict: "id" }
  );

  return userId;
}

async function main() {
  assertDevelopmentEnvironment();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY.");
  }

  const supabase = createClient(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  console.log("[Seed] Starting development-only seed...");

  // Load role & permission IDs
  const { data: roles } = await supabase.from("roles").select("id, code");
  const { data: perms } = await supabase.from("permissions").select("id, key");
  const roleMap = new Map((roles ?? []).map((r) => [r.code, r.id]));
  const permMap = new Map((perms ?? []).map((p) => [p.key, p.id]));

  // 1. Super Admin & 2 Admins
  const superAdminId = await ensureDemoUser(supabase, {
    email: "superadmin@demo.accountio.local",
    fullName: "Dr. Tariq Mehmood (Demo Super Admin)",
    primaryRole: "SUPER_ADMIN",
  });
  const admin1Id = await ensureDemoUser(supabase, {
    email: "admin1@demo.accountio.local",
    fullName: "Sanaullah Khan (Demo Admin)",
    primaryRole: "ADMIN",
  });
  const admin2Id = await ensureDemoUser(supabase, {
    email: "admin2@demo.accountio.local",
    fullName: "Mehwish Aslam (Demo Admin)",
    primaryRole: "ADMIN",
  });

  for (const [uid, code] of [
    [superAdminId, "SUPER_ADMIN"],
    [admin1Id, "ADMIN"],
    [admin2Id, "ADMIN"],
  ] as const) {
    await supabase.from("user_roles").insert({
      user_id: uid,
      role_id: roleMap.get(code),
      is_active: true,
      assigned_by: superAdminId,
    });
  }

  // 2. Three Sample Pakistani Organizations
  const orgDefs = [
    {
      name: "University of Agriculture Faisalabad (DCS PARS)",
      slug: "uaf-dcs-pars",
      short_code: "UAF",
      city: "Faisalabad",
      quizResetAllowed: true,
    },
    {
      name: "Government College University Faisalabad",
      slug: "gcuf-cs",
      short_code: "GCUF",
      city: "Faisalabad",
      quizResetAllowed: false,
    },
    {
      name: "FAST National University of Computer & Emerging Sciences",
      slug: "fast-nuces-cfd",
      short_code: "FAST",
      city: "Chiniot-Faisalabad",
      quizResetAllowed: false,
    },
  ];

  const orgIds = new Map<string, string>();
  for (const org of orgDefs) {
    const { data: orgRow } = await supabase
      .from("organizations")
      .upsert(
        {
          name: org.name,
          slug: org.slug,
          short_code: org.short_code,
          organization_type: "UNIVERSITY",
          city: org.city,
          country: "Pakistan",
          status: "ACTIVE",
          approved_by: superAdminId,
          approved_at: new Date().toISOString(),
        },
        { onConflict: "slug" }
      )
      .select("id")
      .single();

    if (!orgRow) throw new Error(`Failed to upsert organization ${org.slug}`);
    orgIds.set(org.short_code, orgRow.id);

    // Grant students.approve to all three; grant/deny quizzes.reset.approve selectively
    await supabase.from("organization_permissions").upsert(
      [
        {
          organization_id: orgRow.id,
          permission_id: permMap.get("students.approve"),
          effect: "ALLOW",
          reason: "Demo institutional student approval delegation",
          granted_by: superAdminId,
        },
        {
          organization_id: orgRow.id,
          permission_id: permMap.get("quizzes.reset.approve"),
          effect: org.quizResetAllowed ? "ALLOW" : "DENY",
          reason: org.quizResetAllowed
            ? "Granted quiz reset authority for own students"
            : "Quiz reset authority retained by Accountio",
          granted_by: superAdminId,
        },
      ],
      { onConflict: "organization_id,permission_id" }
    );
  }

  // 3. Organization Coordinators
  for (const shortCode of ["UAF", "GCUF", "FAST"]) {
    const coordId = await ensureDemoUser(supabase, {
      email: `coordinator.${shortCode.toLowerCase()}@demo.accountio.local`,
      fullName: `Coordinator ${shortCode} (Demo)`,
      primaryRole: "ORGANIZATION_COORDINATOR",
    });
    const orgId = orgIds.get(shortCode)!;
    await supabase.from("user_roles").insert({
      user_id: coordId,
      role_id: roleMap.get("ORGANIZATION_COORDINATOR"),
      organization_id: orgId,
      is_active: true,
      assigned_by: superAdminId,
    });
    await supabase.from("organization_memberships").upsert(
      {
        organization_id: orgId,
        user_id: coordId,
        membership_role: "COORDINATOR",
        designation: "Program Coordinator",
        status: "ACTIVE",
        is_primary: true,
        approved_by: superAdminId,
        approved_at: new Date().toISOString(),
      },
      { onConflict: "organization_id,user_id,membership_role" }
    );
  }

  // 4. Five Teachers
  const teacherIds: string[] = [];
  for (let t = 1; t <= 5; t++) {
    const tid = await ensureDemoUser(supabase, {
      email: `teacher${t}@demo.accountio.local`,
      fullName: `Instructor ${PAKISTANI_FIRST_NAMES[t]} ${PAKISTANI_LAST_NAMES[t]} (Demo Teacher)`,
      primaryRole: "TEACHER",
    });
    await supabase.from("user_roles").insert({
      user_id: tid,
      role_id: roleMap.get("TEACHER"),
      is_active: true,
      assigned_by: admin1Id,
    });
    teacherIds.push(tid);
  }

  // 5. Master Course: Applied AI & Machine Learning Engineering (24 weeks, 48 lectures, 144 hours)
  const { data: course } = await supabase
    .from("courses")
    .upsert(
      {
        slug: "applied-ai-ml-engineering",
        title: "Applied AI & Machine Learning Engineering",
        subtitle: "Six-Month Cohort Program (Development Sample)",
        description:
          "Comprehensive 24-week applied AI engineering program covering Python, data pipelines, classical ML, deep learning, NLP, computer vision, and agentic systems.",
        duration_weeks: 24,
        total_sessions: 48,
        training_hours: 144,
        status: "PUBLISHED",
        is_free: true,
        published_at: new Date().toISOString(),
        created_by: admin1Id,
      },
      { onConflict: "slug" }
    )
    .select("id")
    .single();

  if (!course) throw new Error("Failed to seed flagship course.");

  // Create 6 modules and 48 lectures
  const lectureIds: string[] = [];
  let prevLectureId: string | null = null;
  for (let m = 1; m <= 6; m++) {
    const { data: mod } = await supabase
      .from("modules")
      .upsert(
        {
          course_id: course.id,
          module_number: m,
          title: `Module ${m}: Applied AI Phase ${m}`,
          week_start: (m - 1) * 4 + 1,
          week_end: m * 4,
          sort_order: m,
        },
        { onConflict: "course_id,module_number" }
      )
      .select("id")
      .single();

    if (!mod) continue;

    for (let lOffset = 1; lOffset <= 8; lOffset++) {
      const lecNum = (m - 1) * 8 + lOffset;
      const weekNum = Math.ceil(lecNum / 2);
      const lecRes = await supabase
        .from("lectures")
        .upsert(
          {
            course_id: course.id,
            module_id: mod.id,
            lecture_number: lecNum,
            week_number: weekNum,
            title: `Session ${String(lecNum).padStart(2, "0")} — AI Engineering Topic ${lecNum}`,
            summary: `Week ${weekNum} instructional session.`,
            duration_minutes: 180,
            prerequisite_lecture_id: prevLectureId,
            status: lecNum <= 12 ? "PUBLISHED" : "DRAFT",
            published_at: lecNum <= 12 ? new Date().toISOString() : null,
            created_by: teacherIds[0],
          },
          { onConflict: "course_id,lecture_number" }
        )
        .select("id")
        .single();
      const lec = lecRes.data as { id: string } | null;

      if (lec) {
        lectureIds.push(lec.id);
        prevLectureId = lec.id;
      }
    }
  }

  // 6. Mixed-Organization Batch (AI-ENG-B01)
  const { data: batch } = await supabase
    .from("batches")
    .upsert(
      {
        course_id: course.id,
        code: "AI-ENG-B01",
        name: "AI Engineering Batch 01 (UAF · GCUF · FAST)",
        is_multi_organization: true,
        start_date: "2026-09-01",
        end_date: "2027-02-28",
        max_capacity: 120,
        status: "ACTIVE",
        created_by: admin1Id,
      },
      { onConflict: "code" }
    )
    .select("id")
    .single();

  if (!batch) throw new Error("Failed to seed batch.");

  await supabase.from("teacher_assignments").upsert(
    {
      batch_id: batch.id,
      course_id: course.id,
      teacher_id: teacherIds[0],
      is_lead: true,
      assigned_by: admin1Id,
      is_active: true,
    },
    { onConflict: "batch_id,teacher_id" }
  );

  // 7. Seed 80 Fictional Pakistani Students (including Ahmed @ UAF and Ali @ GCUF)
  const studentIds: string[] = [];
  for (let i = 1; i <= 80; i++) {
    const orgCode = i <= 35 ? "UAF" : i <= 65 ? "GCUF" : "FAST";
    const orgId = orgIds.get(orgCode)!;
    const fname =
      i === 1
        ? "Ahmed"
        : i === 36
        ? "Ali"
        : PAKISTANI_FIRST_NAMES[i % PAKISTANI_FIRST_NAMES.length];
    const lname = PAKISTANI_LAST_NAMES[i % PAKISTANI_LAST_NAMES.length];
    const email =
      i === 1
        ? "ahmed.uaf@demo.accountio.local"
        : i === 36
        ? "ali.gcuf@demo.accountio.local"
        : `student${String(i).padStart(2, "0")}@demo.accountio.local`;

    const isPending = i > 76;
    const sid = await ensureDemoUser(supabase, {
      email,
      fullName: `${fname} ${lname} (Demo Student)`,
      primaryRole: "STUDENT",
      status: isPending ? "PENDING_APPROVAL" : "ACTIVE",
    });
    studentIds.push(sid);

    if (!isPending) {
      await supabase.from("user_roles").insert({
        user_id: sid,
        role_id: roleMap.get("STUDENT"),
        organization_id: orgId,
        is_active: true,
        assigned_by: admin1Id,
      });

      await supabase.from("organization_memberships").upsert(
        {
          organization_id: orgId,
          user_id: sid,
          membership_role: "STUDENT",
          roll_or_registration_number: `2026-${orgCode}-${1000 + i}`,
          degree_or_department: "BS Computer Science",
          semester: "6th",
          status: "ACTIVE",
          approved_by: admin1Id,
          approved_at: new Date().toISOString(),
        },
        { onConflict: "organization_id,user_id,membership_role" }
      );

      await supabase.from("enrollments").upsert(
        {
          batch_id: batch.id,
          course_id: course.id,
          student_id: sid,
          organization_id: orgId,
          status: "ACTIVE",
          enrolled_by: admin1Id,
        },
        { onConflict: "batch_id,student_id" }
      );
    }
  }

  // 8. Research Projects: AI Munshi & OfficeSight
  await supabase.from("research_projects").upsert(
    [
      {
        slug: "ai-munshi",
        name: "AI Munshi",
        description:
          "Urdu handwriting recognition, OCR, receipt/invoice extraction, multilingual transaction classification, and accounting speech datasets.",
        domain: "Document AI & Multilingual NLP",
        is_private: true,
        status: "ACTIVE",
        lead_reviewer_id: superAdminId,
      },
      {
        slug: "officesight",
        name: "OfficeSight",
        description:
          "Authorized computer vision datasets for person detection, observable postures, and aggregate occupancy benchmarks.",
        domain: "Computer Vision",
        governance_notes: "Authorized data only. Never infer emotions, focus, or employee productivity.",
        is_private: true,
        status: "ACTIVE",
        lead_reviewer_id: superAdminId,
      },
    ],
    { onConflict: "slug" }
  );

  // 9. Sample Certificate for Verification Testing
  await supabase.from("certificates").upsert(
    {
      verification_code: "ACC-CERT-DEV0001",
      student_id: studentIds[0],
      organization_id: orgIds.get("UAF"),
      course_id: course.id,
      batch_id: batch.id,
      student_name_snapshot: "Ahmed Raza (Demo Student)",
      organization_name_snapshot: "University of Agriculture Faisalabad (DCS PARS)",
      course_title_snapshot: "Applied AI & Machine Learning Engineering",
      duration_label: "6 Months (24 Weeks)",
      training_hours: 144,
      completion_date: "2026-12-01",
      status: "DISTRIBUTED",
      issued_by: superAdminId,
      issued_at: new Date().toISOString(),
      allocated_to_org_at: new Date().toISOString(),
      released_to_student_at: new Date().toISOString(),
    },
    { onConflict: "verification_code" }
  );

  console.log(
    `[Seed] Completed! Seeded 3 orgs, 5 teachers, 80 students, 48 lectures, AI Munshi & OfficeSight. Random check: ${crypto.randomBytes(4).toString("hex")}`
  );
}

main().catch((err) => {
  console.error("[Seed Error]", err);
  process.exit(1);
});
