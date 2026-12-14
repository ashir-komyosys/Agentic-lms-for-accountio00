"use client";

import { useCallback, useEffect, useState } from "react";
import * as QRCode from "qrcode";
import Link from "next/link";
import Image from "next/image";

type Session = { id: string; sessionCode: string; status: string; expiresAt: string; startedAt: string; rotationSeconds: number; courseName: string; batchName: string; lectureTitle: string; presentCount: number; eligibleCount: number };

export default function AttendancePresentation({ sessionId }: { sessionId: string }) {
  const [session, setSession] = useState<Session | null>(null); const [qr, setQr] = useState(""); const [remaining, setRemaining] = useState(0); const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const listing = await fetch("/api/v1/attendance", { cache: "no-store" }); const data = await listing.json();
      if (!listing.ok) throw new Error(data.message ?? data.error ?? "Attendance session is unavailable.");
      const current = data.sessions.find((item: Session) => item.id === sessionId);
      if (!current) throw new Error("Session not found in your assigned classes.");
      setSession(current);
      if (current.status !== "ACTIVE" || new Date(current.expiresAt).getTime() <= Date.now()) { setQr(""); return; }
      const tokenResponse = await fetch(`/api/v1/attendance/qr?sessionId=${encodeURIComponent(sessionId)}`, { cache: "no-store" }); const tokenData = await tokenResponse.json();
      if (!tokenResponse.ok) throw new Error(tokenData.message ?? tokenData.error ?? "QR could not be refreshed.");
      setQr(await QRCode.toDataURL(tokenData.token, { width: 440, margin: 1, errorCorrectionLevel: "M" }));
      setRemaining(Math.max(0, Math.min(current.rotationSeconds, Math.ceil((tokenData.expiresAtMs - Date.now()) / 1000))));
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Attendance session is unavailable."); }
  }, [sessionId]);
  useEffect(() => { void load(); const timer = window.setInterval(() => { setRemaining((value) => Math.max(0, value - 1)); }, 1000); return () => window.clearInterval(timer); }, [load]);
  useEffect(() => { if (session?.status === "ACTIVE" && remaining === 0) void load(); }, [remaining, session?.status, load]);
  const enterFullscreen = async () => { if (!document.fullscreenElement) await document.documentElement.requestFullscreen().catch(() => undefined); };
  const exitFullscreen = async () => { if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined); };
  const left = session ? Math.max(0, Math.ceil((new Date(session.expiresAt).getTime() - Date.now()) / 1000)) : 0;
  return <main className="min-h-screen bg-[#FAF8F5] p-5 text-slate-900 md:p-10"><header className="mx-auto flex max-w-6xl items-center justify-between"><Link href="/dashboard/teacher/attendance" className="font-extrabold text-[#EA5003]">✚ Accountio <span className="text-slate-500">Classroom attendance</span></Link><div className="flex gap-2"><button onClick={() => void enterFullscreen()} className="rounded-full border bg-white px-4 py-2 text-sm font-bold">Full screen</button><button onClick={() => void exitFullscreen()} className="rounded-full border bg-white px-4 py-2 text-sm font-bold">Exit</button></div></header>
    <section className="mx-auto mt-8 grid max-w-6xl gap-7 lg:grid-cols-[1fr_0.9fr] lg:items-center"><div><span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#EA5003]">DEMO ATTENDANCE · Simulated</span><h1 className="mt-5 text-4xl font-black md:text-6xl">Scan to check in</h1><p className="mt-3 text-lg text-slate-600">{session?.courseName ?? "Class session"} · {session?.batchName ?? "Batch"}</p><h2 className="mt-2 text-2xl font-bold">{session?.lectureTitle ?? "Lecture"}</h2><div className="mt-8 grid grid-cols-2 gap-3"><div className="rounded-2xl border bg-white p-5"><span className="text-xs text-slate-500">Check-ins received</span><b className="mt-1 block text-4xl">{session?.presentCount ?? 0}</b></div><div className="rounded-2xl border bg-white p-5"><span className="text-xs text-slate-500">Session time remaining</span><b className="mt-1 block font-mono text-4xl">{Math.floor(left / 60).toString().padStart(2, "0")}:{(left % 60).toString().padStart(2, "0")}</b></div></div><p className="mt-4 text-sm text-slate-500">QR refreshes every {session?.rotationSeconds ?? 30} seconds · {session?.presentCount ?? 0} of {session?.eligibleCount ?? 0} students checked in</p><p className="mt-6 text-xs text-slate-500">This local demonstration does not validate physical presence. Students can enter the displayed session code from their attendance workspace if camera scanning is unavailable.</p></div>
      <div className="justify-self-center rounded-[2rem] border bg-white p-5 text-center shadow-xl md:p-8">{qr ? <Image unoptimized width={440} height={440} alt="Rotating classroom attendance QR code" src={qr} className="mx-auto aspect-square w-[min(70vw,420px)] rounded-xl"/> : <div className="grid aspect-square w-[min(70vw,420px)] place-items-center rounded-xl bg-slate-100 text-center text-sm text-slate-500">{error || "QR unavailable"}</div>}<p className="mt-4 text-sm font-bold">Code: {session?.sessionCode ?? "—"}</p><p className="mt-1 font-mono text-xs text-slate-500">QR refresh in {remaining}s</p>{session?.status !== "ACTIVE" || left === 0 ? <p className="mt-3 rounded-lg bg-red-50 p-2 text-sm font-bold text-red-700">Attendance session closed</p> : <p className="mt-3 rounded-lg bg-emerald-50 p-2 text-sm font-bold text-emerald-700">Session active</p>}</div>
    </section>{error && <p role="status" className="mx-auto mt-4 max-w-6xl text-sm text-red-700">{error}</p>}</main>;
}
