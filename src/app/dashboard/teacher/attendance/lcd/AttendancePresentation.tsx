"use client";

import { useCallback, useEffect, useState } from "react";
import * as QRCode from "qrcode";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Maximize2, Minimize2, ShieldCheck } from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";

type Session = {
  id: string;
  sessionCode: string;
  status: string;
  expiresAt: string;
  startedAt: string;
  rotationSeconds: number;
  courseName: string;
  batchName: string;
  lectureTitle: string;
  presentCount: number;
  eligibleCount: number;
};

export default function AttendancePresentation({ sessionId }: { sessionId: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [qr, setQr] = useState("");
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const listing = await fetch("/api/v1/attendance", { cache: "no-store" });
      const data = await listing.json();
      if (!listing.ok) throw new Error(data.message ?? data.error ?? "Attendance session is unavailable.");
      const current = data.sessions.find((item: Session) => item.id === sessionId);
      if (!current) throw new Error("Session not found in your assigned classes.");
      setSession(current);
      if (current.status !== "ACTIVE" || new Date(current.expiresAt).getTime() <= Date.now()) {
        setQr("");
        return;
      }
      const tokenResponse = await fetch(
        `/api/v1/attendance/qr?sessionId=${encodeURIComponent(sessionId)}`,
        { cache: "no-store" }
      );
      const tokenData = await tokenResponse.json();
      if (!tokenResponse.ok) {
        throw new Error(tokenData.message ?? tokenData.error ?? "QR could not be refreshed.");
      }
      const scanUrl = `${window.location.origin}/attendance/scan?t=${encodeURIComponent(tokenData.token)}`;
      setQr(
        await QRCode.toDataURL(scanUrl, {
          width: 440,
          margin: 1,
          errorCorrectionLevel: "M",
        })
      );
      setRemaining(
        Math.max(
          0,
          Math.min(current.rotationSeconds, Math.ceil((tokenData.expiresAtMs - Date.now()) / 1000))
        )
      );
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Attendance session is unavailable.");
    }
  }, [sessionId]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      setRemaining((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (session?.status === "ACTIVE" && remaining === 0) void load();
  }, [remaining, session?.status, load]);

  useEffect(() => {
    if (session?.status !== "ACTIVE") return;
    const liveRefresh = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(liveRefresh);
  }, [session?.status, load]);

  const enterFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen().catch(() => undefined);
    }
  };
  const exitFullscreen = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => undefined);
    }
  };

  const left = session
    ? Math.max(0, Math.ceil((new Date(session.expiresAt).getTime() - Date.now()) / 1000))
    : 0;
  const activeSession = session?.status === "ACTIVE" && left > 0;

  return (
    <main className="min-h-dvh bg-[#191817] p-5 text-white md:p-10">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link
            href="/dashboard/teacher/attendance"
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <AccountioLogo variant="dark-bg" subtitle="Classroom Attendance Display" />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void enterFullscreen()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15"
          >
            <Maximize2 className="h-3.5 w-3.5" /> Full screen
          </button>
          <button
            type="button"
            onClick={() => void exitFullscreen()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10"
          >
            <Minimize2 className="h-3.5 w-3.5" /> Exit
          </button>
        </div>
      </header>

      <section className="mx-auto mt-8 grid max-w-6xl gap-8 lg:grid-cols-[1fr_0.95fr] lg:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EA5003]/40 bg-[#EA5003]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#FF8747]">
            <ShieldCheck className="h-3.5 w-3.5" /> Classroom QR Check-in
          </span>
          <h1 className="mt-5 text-4xl font-extrabold tracking-tight md:text-6xl">
            Scan to check in
          </h1>
          <p className="mt-3 text-lg text-zinc-300">
            {session?.courseName ?? "Class session"} · {session?.batchName ?? "Batch"}
          </p>
          <h2 className="mt-1.5 text-2xl font-bold text-[#FF8747]">
            {session?.lectureTitle ?? "Lecture"}
          </h2>

          <div className="mt-8 grid grid-cols-2 gap-4">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <span className="text-xs text-zinc-400">Check-ins received</span>
              <b className="mt-1 block text-4xl font-extrabold tabular-nums">
                {session?.presentCount ?? 0}
                <span className="text-lg font-normal text-zinc-400">
                  {" "}
                  / {session?.eligibleCount ?? 0}
                </span>
              </b>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <span className="text-xs text-zinc-400">Session time remaining</span>
              <b className="mt-1 block font-mono text-4xl font-extrabold tabular-nums">
                {Math.floor(left / 60)
                  .toString()
                  .padStart(2, "0")}
                :{(left % 60).toString().padStart(2, "0")}
              </b>
            </div>
          </div>

          <p className="mt-5 text-xs leading-relaxed text-zinc-400 tabular-nums">
            QR refreshes automatically every {session?.rotationSeconds ?? 30} seconds. Open My Attendance and scan the current code.
          </p>
        </div>

        {/* High-Contrast Static QR Container (never animated/blurred for reliable classroom scanning) */}
        <div className="justify-self-center rounded-[28px] border border-white/15 bg-white p-6 text-center text-[#191817] shadow-2xl md:p-8">
          {qr ? (
            <Image
              unoptimized
              width={440}
              height={440}
              alt="Rotating classroom attendance QR code"
              src={qr}
              className="mx-auto aspect-square w-[min(72vw,400px)] rounded-xl"
            />
          ) : (
            <div className="grid aspect-square w-[min(72vw,400px)] place-items-center rounded-xl bg-zinc-100 text-center text-sm font-medium text-zinc-500">
              {error || "QR unavailable"}
            </div>
          )}

          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-zinc-100 px-4 py-2.5 text-xs">
            <span className="font-mono font-bold text-[#191817]">
              Code: {session?.sessionCode ?? "—"}
            </span>
            <span className="font-mono font-semibold text-zinc-600 tabular-nums">
              Refresh in {remaining}s
            </span>
          </div>

          <p
            className={`mt-3 rounded-xl p-2.5 text-xs font-bold ${
              activeSession
                ? "bg-emerald-50 text-emerald-700"
                : "bg-red-50 text-red-700"
            }`}
          >
            {activeSession ? "Attendance window active" : "Attendance session closed"}
          </p>
        </div>
      </section>

      {error && (
        <p role="status" className="mx-auto mt-5 max-w-6xl text-sm text-rose-400">
          {error}
        </p>
      )}
    </main>
  );
}
