import Link from "next/link";
import { ArrowDown, ArrowRight, Award, BarChart3, Building2, Check, ChevronDown, GraduationCap, Layers3, QrCode, ShieldCheck, Sparkles, Users, UserRoundCheck } from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";

const capabilities = [
  { title: "QR Attendance", text: "Rotating secure QR codes, class sessions, and attendance records.", icon: <QrCode/> },
  { title: "AI Tutor", text: "A course-aware learning assistant designed for guided practice.", icon: <Sparkles/> },
  { title: "Progress Analytics", text: "Track course progression, assessments, and completion.", icon: <BarChart3/> },
  { title: "Organization Management", text: "Manage institutions, learners, teachers, and approvals.", icon: <Building2/> },
  { title: "Assignments & Quizzes", text: "Create assessments, review submissions, and record results.", icon: <Layers3/> },
  { title: "Certificates", text: "Prepare credentials and verify issued certificates.", icon: <Award/> },
];

const roles = [
  { title: "Super Admin", text: "Platform governance and organization-wide controls.", icon: <ShieldCheck/> },
  { title: "Admin", text: "Academic operations, approvals, and course management.", icon: <Users/> },
  { title: "Organization", text: "An isolated workspace for institutional coordination.", icon: <Building2/> },
  { title: "Teacher", text: "Deliver lessons, assess work, and support learners.", icon: <UserRoundCheck/> },
  { title: "Student", text: "Follow a structured learning path and track progress.", icon: <GraduationCap/> },
];

export default function LandingPage() {
  return <main className="acc-home min-h-dvh overflow-hidden text-[#171B24]">
    <header className="sticky top-0 z-40 border-b border-white/70 bg-white/85 backdrop-blur-xl">
      <div className="mx-auto flex h-[68px] max-w-[1450px] items-center justify-between gap-4 px-5 lg:px-10">
        <Link href="/" aria-label="Accountio home"><AccountioLogo subtitle="accountio.ai"/></Link>
        <nav className="hidden items-center gap-7 text-sm font-semibold text-slate-700 lg:flex"><a href="#product" className="acc-nav-link">Product <ChevronDown/></a><a href="#roles" className="acc-nav-link">Solutions <ChevronDown/></a><a href="#capabilities" className="acc-nav-link">Resources <ChevronDown/></a><a href="#about" className="acc-nav-link">About</a></nav>
        <div className="flex items-center gap-2"><Link href="/auth/signin" className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-bold hover:border-orange-300">Sign In</Link><Link href="/auth/register" className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ff9f00] via-[#ff5a00] to-[#ed2b00] px-4 py-2 text-sm font-bold text-white shadow-md shadow-orange-200">Get Started <ArrowRight className="h-4 w-4"/></Link></div>
      </div>
    </header>

    <section id="product" className="relative isolate">
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_82%_18%,rgba(255,187,113,.34),transparent_35rem),linear-gradient(180deg,#fff8f2_0%,#fff_76%)]"/>
      <div className="mx-auto grid max-w-[1450px] items-center gap-8 px-5 pb-10 pt-12 lg:grid-cols-[.92fr_1.08fr] lg:gap-12 lg:px-10 lg:pb-16 lg:pt-16">
        <div className="relative z-10">
          <span className="acc-eyebrow"><Sparkles className="h-4 w-4"/>AI-Powered Learning Management System</span>
          <h1 className="mt-5 max-w-[680px] text-5xl font-extrabold leading-[.99] tracking-[-.06em] sm:text-6xl xl:text-7xl">Agentic LMS for<br/>Modern <span className="text-[#F05A0A]">Learning</span></h1>
          <p className="mt-5 max-w-xl text-lg leading-7 text-slate-700">An AI-powered, role-based learning platform to teach, learn, assess, and collaborate — securely across organizations.</p>
          <div className="mt-5 flex flex-wrap gap-2"><span className="acc-feature-pill"><Sparkles/>AI-Powered</span><span className="acc-feature-pill"><ShieldCheck/>Secure</span><span className="acc-feature-pill"><Layers3/>Scalable</span></div>
          <div className="mt-7 flex flex-wrap gap-3"><Link href="/auth/register" className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ff9f00] via-[#ff5a00] to-[#ed2b00] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-orange-200">Create your account <ArrowRight className="h-4 w-4"/></Link><a href="#capabilities" className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-5 py-3 text-sm font-bold"><ArrowDown className="h-4 w-4"/>Explore the platform</a></div>
          <p className="mt-5 text-xs text-slate-500">Teacher and Student signup · Organization onboarding by approval · Internal Admin roles sign in only</p>
        </div>
        <div className="relative z-10 mx-auto w-full max-w-[690px] pt-3">
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-orange-200/60 blur-3xl"/>
          <div className="acc-mini-laptop !mt-0 !max-w-none"><div className="acc-laptop-screen !min-h-[330px] !grid-cols-[130px_1fr]"><aside><b>✚ Accountio</b><span className="active">▦ Dashboard</span><span>▤ Courses</span><span>▣ Assignments</span><span>▧ Quizzes</span><span>◉ Attendance</span><span>▥ Analytics</span><span>♙ Certificates</span><span>✧ AI Tutor</span></aside><div className="acc-laptop-content !p-5 !text-sm"><div className="flex items-center justify-between"><div><b className="!text-base">Welcome back, Dr. Rizal 👋</b><small className="!text-xs">Teaching at Accountio University</small></div><span className="acc-avatar !h-9 !w-9">DR</span></div><div className="acc-mini-stats !mt-5 !gap-2"><b>142<small>Total students</small></b><b>3<small>Active courses</small></b><b>92%<small>Avg. progress</small></b><b>98%<small>Attendance</small></b></div><div className="acc-mini-chart !mt-4 !gap-3"><div className="!p-3"><b className="!text-xs">Learning Progress</b><div className="acc-chart-bars !mt-3 !h-24"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div><small>W1　 W2　 W3　 W4　 W5　 W6</small></div><div className="acc-mini-quick !gap-2 !p-3"><b className="!text-xs">Quick Actions</b><span>＋ Add Attendance</span><span>＋ Create Assignment</span><span>＋ Create Quiz</span><span>＋ Issue Certificate</span></div></div></div></div><div className="acc-laptop-base"/></div>
          <div className="mt-5 grid grid-cols-3 gap-2 text-center text-xs font-bold text-slate-700"><span className="rounded-full border border-orange-100 bg-white/90 px-3 py-2"><Check className="mr-1 inline h-3.5 w-3.5 text-green-600"/>Policy-led</span><span className="rounded-full border border-orange-100 bg-white/90 px-3 py-2"><Check className="mr-1 inline h-3.5 w-3.5 text-green-600"/>Role-based</span><span className="rounded-full border border-orange-100 bg-white/90 px-3 py-2"><Check className="mr-1 inline h-3.5 w-3.5 text-green-600"/>Multi-org</span></div>
        </div>
      </div>
    </section>

    <section id="capabilities" className="mx-auto max-w-[1450px] px-5 py-12 lg:px-10 lg:py-16"><div className="mx-auto max-w-2xl text-center"><span className="acc-eyebrow">One connected workspace</span><h2 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">Powerful capabilities for end-to-end learning</h2><p className="mt-3 text-sm leading-6 text-slate-600">The tools your academic community needs to manage learning and operations in one place.</p></div><div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{capabilities.map((item)=><article key={item.title} className="acc-home-cap"><span>{item.icon}</span><div><h3>{item.title}</h3><p>{item.text}</p></div></article>)}</div></section>

    <section id="roles" className="relative py-12 lg:py-16"><div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#fff8f2] to-white"/><div className="mx-auto max-w-[1450px] px-5 lg:px-10"><div className="mx-auto max-w-2xl text-center"><span className="acc-eyebrow">Designed around your role</span><h2 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">A workspace for every stakeholder</h2><p className="mt-3 text-sm text-slate-600">The right permissions and tools for each member of the learning ecosystem.</p></div><div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{roles.map((item)=><article key={item.title} className="acc-role-card"><span>{item.icon}</span><h3>{item.title}</h3><p>{item.text}</p></article>)}</div></div></section>

    <section id="about" className="mx-auto grid max-w-[1450px] gap-8 px-5 py-12 lg:grid-cols-[.8fr_1.2fr] lg:items-center lg:px-10 lg:py-16"><div><span className="acc-eyebrow"><ShieldCheck className="h-4 w-4"/>Secure by design</span><h2 className="mt-4 text-3xl font-extrabold tracking-tight">A clear path from onboarding to achievement</h2><p className="mt-3 text-sm leading-6 text-slate-600">Accounts are verified, permissions are scoped, and learning progress follows defined academic rules.</p></div><div className="grid gap-3 sm:grid-cols-4">{[{n:"01",t:"Set up access",d:"Apply or sign in with your assigned role."},{n:"02",t:"Build learning",d:"Organize courses and curriculum."},{n:"03",t:"Teach & learn",d:"Work through classes and assessments."},{n:"04",t:"Track outcomes",d:"Review progress and certificates."}].map((item)=><div key={item.n} className="acc-step-card"><b>{item.n}</b><h3>{item.t}</h3><p>{item.d}</p></div>)}</div></section>

    <section className="mx-auto max-w-[1400px] px-5 pb-14 lg:px-10"><div className="acc-home-cta"><div><p className="text-sm font-bold text-orange-100">ACCOUNTIO AGENTIC LMS</p><h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">Bring learning and operations together.</h2></div><Link href="/auth/register" className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-extrabold text-[#E94F05]">Get Started <ArrowRight className="h-4 w-4"/></Link></div></section>
    <footer className="border-t border-orange-100 bg-white/80"><div className="mx-auto flex max-w-[1450px] flex-col gap-4 px-5 py-7 sm:flex-row sm:items-center sm:justify-between lg:px-10"><AccountioLogo subtitle="accountio.ai"/><div className="flex flex-wrap gap-5 text-sm font-semibold text-slate-600"><Link href="/auth/signin">Sign In</Link><Link href="/auth/register">Create Account</Link><Link href="/verify">Verify Certificate</Link></div><p className="text-xs text-slate-500">Teacher and Student self-registration only.</p></div></footer>
  </main>;
}
