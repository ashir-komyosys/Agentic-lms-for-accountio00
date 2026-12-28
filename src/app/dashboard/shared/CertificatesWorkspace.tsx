"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Award, Download, Eye, FileText, RefreshCw, ShieldCheck, Trash2, Upload } from "lucide-react";
import { PromptDialog } from "@/components/ui/dialog";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";

type Role = "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT";
type Certificate = {
  id: string;
  verificationCode: string;
  documentType?: "CERTIFICATE" | "INTERNSHIP_LETTER";
  registrationNumberSnapshot?: string | null;
  studentId: string;
  courseId: string;
  batchId: string;
  studentNameSnapshot: string;
  organizationId: string | null;
  organizationNameSnapshot: string | null;
  courseTitleSnapshot: string;
  completionDate: string;
  trainingHours: number;
  status:
    | "ELIGIBLE"
    | "RECOMMENDED"
    | "PREPARED"
    | "ISSUED"
    | "ALLOCATED"
    | "DISTRIBUTED"
    | "REVOKED";
  distributionMode: string | null;
  issuedAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  reissuedFromId?: string | null;
};
type CertificateCorrection = {
  id: string;
  certificateId: string;
  requestedBy: string;
  requestedChanges: {
    studentNameSnapshot?: string;
    organizationNameSnapshot?: string | null;
    courseTitleSnapshot?: string;
  };
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  certificateCode: string;
  certificateName: string;
  courseTitle: string;
  reissuedCertificateId: string | null;
};
type Eligibility = {
  studentId: string;
  studentName: string;
  registrationNumber?: string | null;
  courseId: string;
  courseName: string;
  batchId: string;
  batchName: string;
  eligible: boolean;
  eligibleByException: boolean;
  exceptionReason: string | null;
  requirements: Array<{
    key: string;
    label: string;
    current: string | number;
    required: string | number;
    passed: boolean;
    applicable: boolean;
  }>;
  unresolvedRequirements: string[];
};
type DocumentRequest = {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail?: string;
  registrationNumber?: string | null;
  organizationId: string | null;
  organizationName: string;
  courseId: string;
  courseName: string;
  batchId: string;
  batchName: string;
  requestScope: "CERTIFICATE" | "INTERNSHIP_LETTER" | "BOTH";
  status: "PENDING" | "APPROVED" | "REJECTED";
  notes: string | null;
  createdAt: string;
};
type TemplateRecord = {
  id: string;
  name: string;
  documentType: "CERTIFICATE" | "INTERNSHIP_LETTER";
  hasFile: boolean;
  isDefault: boolean;
  updatedAt: string;
};
type Payload = {
  mode?: string;
  certificates: Certificate[];
  requests?: DocumentRequest[];
  templates?: TemplateRecord[];
  eligibilities: Eligibility[];
  certificateCorrections: CertificateCorrection[];
  canManageTemplates?: boolean;
  canRecommend: boolean;
  canPrepare: boolean;
  canIssue: boolean;
  canAllocate: boolean;
  canDistribute: boolean;
  canRevoke: boolean;
  canRequestCorrection: boolean;
  canReviewCorrections: boolean;
  canReissue: boolean;
};

type CertPrompt =
  | { kind: "revoke"; certificate: Certificate }
  | { kind: "recommend"; item: Eligibility }
  | { kind: "review_correction"; correction: CertificateCorrection; decision: "APPROVED" | "REJECTED" };

const emptyPayload: Payload = {
  certificates: [],
  eligibilities: [],
  certificateCorrections: [],
  canRecommend: false,
  canPrepare: false,
  canIssue: false,
  canAllocate: false,
  canDistribute: false,
  canRevoke: false,
  canRequestCorrection: false,
  canReviewCorrections: false,
  canReissue: false,
};

export function CertificatesWorkspace({ role }: { role: Role }) {
  const [payload, setPayload] = useState<Payload>(emptyPayload);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [correctionTarget, setCorrectionTarget] = useState<Certificate | null>(null);
  const [correctedStudentName, setCorrectedStudentName] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [certPrompt, setCertPrompt] = useState<CertPrompt | null>(null);
  const [tplName, setTplName] = useState("");
  const [tplDocType, setTplDocType] = useState<"CERTIFICATE" | "INTERNSHIP_LETTER">("CERTIFICATE");
  const [tplFile, setTplFile] = useState<File | null>(null);
  const [tplBusy, setTplBusy] = useState(false);
  const [reqScope, setReqScope] = useState<"CERTIFICATE" | "INTERNSHIP_LETTER" | "BOTH">("BOTH");
  const [reqRegOverrides, setReqRegOverrides] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/certificates", { cache: "no-store" });
      const data = await response.json();
      if (response.status === 501 || data.error === "DEMO_WORKFLOW_ONLY") {
        setPayload(emptyPayload);
        setMessage("Certificates are currently available in development demo mode only. Live institutional issuance integration is pending.");
        return;
      }
      if (!response.ok) throw new Error(data.error ?? "Could not load certificates.");
      setPayload(data);
    } catch (error) {
      setPayload(emptyPayload);
      setMessage(error instanceof Error ? error.message : "Could not load certificates.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function act(
    certificate: Certificate,
    action: "prepare" | "issue" | "allocate" | "distribute"
  ) {
    setBusyId(certificate.id);
    setMessage("");
    try {
      const body = {
        action,
        certificateId: certificate.id,
        ...(action === "allocate" ? { distributionMode: "BOTH" } : {}),
      };
      const response = await fetch("/api/v1/certificates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Certificate action failed.");
      const nextStatus = data.certificate?.status ?? data.status ?? "UPDATED";
      setMessage(`${certificate.verificationCode} moved to ${nextStatus}.`);
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Certificate action failed.");
    } finally {
      setBusyId("");
    }
  }

  async function handlePromptConfirm(reason: string) {
    if (!certPrompt) return;
    if (certPrompt.kind === "revoke") {
      setBusyId(certPrompt.certificate.id);
      try {
        const response = await fetch("/api/v1/certificates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "revoke",
            certificateId: certPrompt.certificate.id,
            reason,
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.message ?? data.error ?? "Certificate revocation failed.");
        }
        setMessage(`${certPrompt.certificate.verificationCode} has been revoked.`);
        await reload();
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Certificate revocation failed.");
      } finally {
        setBusyId("");
        setCertPrompt(null);
      }
      return;
    }

    if (certPrompt.kind === "recommend") {
      setBusyId(certPrompt.item.studentId);
      try {
        const response = await fetch("/api/v1/certificates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "recommend",
            studentId: certPrompt.item.studentId,
            courseId: certPrompt.item.courseId,
            batchId: certPrompt.item.batchId,
            reason,
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(
            data.unresolvedRequirements?.join(" ") ??
              data.message ??
              data.error ??
              "Certificate recommendation failed."
          );
        }
        setMessage(`${certPrompt.item.studentName} was recommended for Admin review.`);
        await reload();
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Certificate recommendation failed.");
      } finally {
        setBusyId("");
        setCertPrompt(null);
      }
      return;
    }

    if (certPrompt.kind === "review_correction") {
      setBusyId(certPrompt.correction.id);
      try {
        const response = await fetch("/api/v1/certificates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "review_correction",
            correctionId: certPrompt.correction.id,
            decision: certPrompt.decision,
            reviewReason: reason,
          }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message ?? data.error ?? "Correction review failed.");
        setMessage(`Correction ${certPrompt.decision.toLowerCase()}.`);
        await reload();
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Correction review failed.");
      } finally {
        setBusyId("");
        setCertPrompt(null);
      }
    }
  }

  async function requestCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!correctionTarget) return;
    setBusyId(correctionTarget.id);
    setMessage("");
    try {
      const response = await fetch("/api/v1/certificates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request_correction",
          certificateId: correctionTarget.id,
          requestedChanges: { studentNameSnapshot: correctedStudentName.trim() },
          reason: correctionReason.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Correction request failed.");
      setMessage("Correction request submitted for institutional review.");
      setCorrectionTarget(null);
      setCorrectedStudentName("");
      setCorrectionReason("");
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Correction request failed.");
    } finally {
      setBusyId("");
    }
  }

  async function reissue(correction: CertificateCorrection) {
    setBusyId(correction.id);
    try {
      const response = await fetch("/api/v1/certificates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reissue", correctionId: correction.id }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message ?? data.error ?? "Certificate reissue preparation failed.");
      }
      setMessage(
        `Corrected certificate ${data.certificate.verificationCode} is prepared for issuance.`
      );
      await reload();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Certificate reissue preparation failed."
      );
    } finally {
      setBusyId("");
    }
  }

  async function download(certificate: Certificate) {
    setBusyId(certificate.id);
    try {
      const response = await fetch(
        `/api/v1/certificates?download=${encodeURIComponent(certificate.id)}`
      );
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message ?? data.error ?? "Certificate download failed.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${certificate.verificationCode}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Certificate download failed.");
    } finally {
      setBusyId("");
    }
  }

  const isLive = payload.mode === "supabase";
  const filter = payload.certificates;
  const featuredCert = filter.find((c) => c.status !== "REVOKED") ?? filter[0];

  async function uploadTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tplFile || !tplName.trim()) return;
    setTplBusy(true);
    setMessage("");
    try {
      const formData = new FormData();
      formData.append("name", tplName.trim());
      formData.append("documentType", tplDocType);
      formData.append("isDefault", "true");
      formData.append("file", tplFile);
      const res = await fetch("/api/v1/certificates/templates", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? "Template upload failed.");
      setTplName("");
      setTplFile(null);
      setMessage("Template uploaded and set as active default.");
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Template upload failed.");
    } finally {
      setTplBusy(false);
    }
  }

  async function submitDocRequest(item: Eligibility) {
    setBusyId(`${item.studentId}:${item.batchId}`);
    setMessage("");
    try {
      const res = await fetch("/api/v1/certificates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request_document",
          courseId: item.courseId,
          batchId: item.batchId,
          requestScope: reqScope,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? "Could not submit request.");
      setMessage("Your certificate / internship letter request has been sent for approval.");
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not submit request.");
    } finally {
      setBusyId("");
    }
  }

  async function reviewDocRequest(reqItem: DocumentRequest, decision: "APPROVED" | "REJECTED", directRelease = false) {
    setBusyId(reqItem.id);
    setMessage("");
    try {
      const res = await fetch("/api/v1/certificates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review_request",
          requestId: reqItem.id,
          decision,
          directRelease,
          registrationNumber: reqRegOverrides[reqItem.id] ?? reqItem.registrationNumber ?? "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? "Could not process request.");
      setMessage(
        decision === "APPROVED"
          ? `Issued ${reqItem.requestScope.toLowerCase().replace("_", " ")} for ${reqItem.studentName}.`
          : `Request from ${reqItem.studentName} declined.`
      );
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not process request.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isLive ? "Official Credentials" : "Credentials · Simulated"}
        title="Certificate & Internship Letter Center"
        description="Upload certificate and internship letter designs, review student requests, issue stamped PDFs, and track institutional release."
        badge={
          isLive ? (
            <StatusBadge tone="success">LIVE REGISTRY</StatusBadge>
          ) : (
            <StatusBadge tone="warning">DEMO CERTIFICATES</StatusBadge>
          )
        }
      />

      {!isLive && (
        <AlertBanner tone="warning" role="note" icon={<ShieldCheck className="h-4 w-4" />}>
          Files are explicitly marked as demonstration certificates and are not official credentials.
        </AlertBanner>
      )}

      {message && <AlertBanner tone="info">{message}</AlertBanner>}

      {isLive && payload.canManageTemplates && (
        <Card className="p-5">
          <SectionHeader
            icon={<Upload className="h-4 w-4" />}
            title="Certificate & Internship Letter Templates"
            description="Upload your pre-signed PDF, PNG, or JPG design (max 3.5 MB). Student name, registration number, issue date, and verification code are stamped automatically."
          />
          <form onSubmit={(e) => void uploadTemplate(e)} className="mt-4 grid gap-3 sm:grid-cols-[1fr_180px_1fr_auto]">
            <input
              required
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              placeholder="Template name (e.g. Official Internship Letter 2026)"
              className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
            />
            <select
              value={tplDocType}
              onChange={(e) => setTplDocType(e.target.value as "CERTIFICATE" | "INTERNSHIP_LETTER")}
              className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium"
            >
              <option value="CERTIFICATE">Course Certificate</option>
              <option value="INTERNSHIP_LETTER">Internship Letter</option>
            </select>
            <input
              required
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              onChange={(e) => setTplFile(e.target.files?.[0] ?? null)}
              className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={tplBusy || !tplFile || !tplName.trim()}
              className="h-10 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              {tplBusy ? "Uploading…" : "Upload Template"}
            </button>
          </form>

          {(payload.templates ?? []).length > 0 && (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {(payload.templates ?? []).map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <b className="text-[var(--text-primary)]">{t.name}</b>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {t.documentType === "INTERNSHIP_LETTER" ? "Internship Letter" : "Certificate"}
                      {t.isDefault ? " · Active default" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`/api/v1/certificates/templates?preview=${encodeURIComponent(t.id)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold hover:bg-[var(--surface-muted)]"
                    >
                      <Eye className="h-3 w-3" /> Preview
                    </a>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch(`/api/v1/certificates/templates?id=${encodeURIComponent(t.id)}`, { method: "DELETE" });
                        await reload();
                      }}
                      className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                      aria-label="Delete template"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {isLive && role === "STUDENT" && payload.eligibilities.length > 0 && (
        <Card className="p-5">
          <SectionHeader
            icon={<FileText className="h-4 w-4" />}
            title="Request Certificate or Internship Letter"
            description="Select the document(s) you need for your enrolled/completed course."
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <select
              value={reqScope}
              onChange={(e) => setReqScope(e.target.value as typeof reqScope)}
              className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold"
            >
              <option value="BOTH">Both (Certificate + Internship Letter)</option>
              <option value="CERTIFICATE">Course Certificate only</option>
              <option value="INTERNSHIP_LETTER">Internship Letter only</option>
            </select>
          </div>
          <div className="mt-3 space-y-2">
            {payload.eligibilities.map((item) => (
              <div
                key={`${item.studentId}:${item.batchId}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs"
              >
                <div>
                  <b>{item.courseName}</b> · {item.batchName}
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Reg No: {item.registrationNumber ?? "Not assigned yet"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId === `${item.studentId}:${item.batchId}`}
                  onClick={() => void submitDocRequest(item)}
                  className="rounded-xl bg-[var(--primary)] px-3.5 py-2 font-bold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
                >
                  Request {reqScope === "BOTH" ? "Certificate & Letter" : reqScope === "INTERNSHIP_LETTER" ? "Internship Letter" : "Certificate"}
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {isLive && (payload.requests ?? []).length > 0 && (
        <Card className="p-5">
          <SectionHeader
            title="Certificate & Internship Letter Requests"
            description="Pending requests await Super Admin or authorized Admin approval; partner organization records then route to the Organization Coordinator for release."
          />
          <div className="mt-3 space-y-2.5">
            {(payload.requests ?? []).map((reqItem) => (
              <div
                key={reqItem.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 text-xs"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-sm text-[var(--text-primary)]">{reqItem.studentName}</b>
                    <StatusBadge tone={reqItem.status === "APPROVED" ? "success" : reqItem.status === "REJECTED" ? "error" : "warning"}>
                      {reqItem.status}
                    </StatusBadge>
                    <StatusBadge tone="brand">{reqItem.requestScope.replace("_", " ")}</StatusBadge>
                  </div>
                  <p className="mt-1 text-[var(--text-secondary)]">
                    {reqItem.courseName} · {reqItem.batchName} · {reqItem.organizationName}
                  </p>
                </div>
                {reqItem.status === "PENDING" && payload.canIssue && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={reqRegOverrides[reqItem.id] ?? reqItem.registrationNumber ?? ""}
                      onChange={(e) => setReqRegOverrides((prev) => ({ ...prev, [reqItem.id]: e.target.value }))}
                      placeholder="Registration No."
                      className="h-9 w-40 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyId === reqItem.id}
                      onClick={() => void reviewDocRequest(reqItem, "APPROVED", false)}
                      className="h-9 rounded-xl bg-[var(--primary)] px-3 font-bold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
                    >
                      Approve &amp; Issue
                    </button>
                    <button
                      type="button"
                      disabled={busyId === reqItem.id}
                      onClick={() => void reviewDocRequest(reqItem, "APPROVED", true)}
                      className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 font-semibold hover:bg-[var(--surface-muted)] disabled:opacity-50"
                    >
                      Direct Release
                    </button>
                    <button
                      type="button"
                      disabled={busyId === reqItem.id}
                      onClick={() => void reviewDocRequest(reqItem, "REJECTED")}
                      className="h-9 rounded-xl border border-[var(--danger)]/40 px-3 font-semibold text-[var(--danger)] hover:bg-[var(--danger-bg)] disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {featuredCert && (
        <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
          <Card className="flex flex-col items-center justify-center border-[var(--primary)]/20 bg-[var(--surface-warm)] p-6 text-center">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--primary-accessible)]">
              accountio.ai
            </p>
            <h2 className="mt-2 text-lg font-extrabold tracking-tight">
              Certificate of Completion
            </h2>
            <p className="mt-3 font-serif text-2xl font-semibold text-[var(--text-primary)]">
              {featuredCert.studentNameSnapshot}
            </p>
            <p className="mt-1 text-xs font-semibold text-[var(--primary-accessible)]">
              {featuredCert.courseTitleSnapshot}
            </p>
            <p className="mt-3 font-mono text-[11px] text-[var(--text-muted)]">
              Credential ID: {featuredCert.verificationCode}
            </p>
          </Card>

          <Card className="p-5">
            <SectionHeader title="Credential record" />
            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex justify-between gap-2 border-b border-[var(--border)] pb-2">
                <dt className="text-[var(--text-muted)]">Status</dt>
                <dd>
                  <StatusBadge
                    tone={
                      featuredCert.status === "DISTRIBUTED" || featuredCert.status === "ISSUED"
                        ? "success"
                        : featuredCert.status === "REVOKED"
                        ? "error"
                        : "warning"
                    }
                  >
                    {featuredCert.status}
                  </StatusBadge>
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-[var(--border)] pb-2">
                <dt className="text-[var(--text-muted)]">Completion date</dt>
                <dd className="font-semibold tabular-nums">{featuredCert.completionDate}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-[var(--border)] pb-2">
                <dt className="text-[var(--text-muted)]">Training hours</dt>
                <dd className="font-semibold tabular-nums">{featuredCert.trainingHours} hours</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Institution</dt>
                <dd className="font-semibold">
                  {featuredCert.organizationNameSnapshot ?? "Independent Learner"}
                </dd>
              </div>
            </dl>
          </Card>
        </div>
      )}

      <Card className="p-5">
        <SectionHeader
          title="Automatic eligibility"
          description="Live evaluation from enrollments, published lectures, assignments, quizzes, and attendance."
          action={
            <span className="text-xs text-[var(--text-muted)] tabular-nums">
              {payload.eligibilities.length} enrollments
            </span>
          }
        />
        <div className="mt-4 space-y-3">
          {payload.eligibilities.map((item) => {
            const alreadyInWorkflow = payload.certificates.some(
              (certificate) =>
                certificate.studentId === item.studentId &&
                certificate.courseId === item.courseId &&
                certificate.batchId === item.batchId &&
                certificate.status !== "REVOKED"
            );
            return (
              <div
                key={`${item.studentId}-${item.batchId}`}
                className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <b className="text-sm">{item.studentName}</b>
                    <p className="text-xs text-[var(--text-muted)]">
                      {item.courseName} · {item.batchName}
                    </p>
                  </div>
                  <StatusBadge tone={item.eligible ? "success" : "warning"}>
                    {item.eligible
                      ? item.eligibleByException
                        ? "ELIGIBLE · EXCEPTION"
                        : "ELIGIBLE"
                      : "REQUIREMENTS OPEN"}
                  </StatusBadge>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                  {item.requirements.map((requirement) => (
                    <div
                      key={requirement.key}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <b className="truncate">{requirement.label}</b>
                        <span
                          className={
                            requirement.passed ? "text-[var(--success)]" : "text-[var(--danger)]"
                          }
                        >
                          {requirement.applicable ? (requirement.passed ? "Met" : "Open") : "N/A"}
                        </span>
                      </div>
                      <p className="mt-1 text-[var(--text-secondary)] tabular-nums">
                        {requirement.current}
                      </p>
                      <p className="text-[var(--text-muted)] tabular-nums">
                        Required: {requirement.required}
                      </p>
                    </div>
                  ))}
                </div>

                {item.exceptionReason && (
                  <p className="mt-2 text-xs text-[var(--info)]">
                    Authorized exception: {item.exceptionReason}
                  </p>
                )}
                {!item.eligible && item.unresolvedRequirements.length > 0 && (
                  <ul className="mt-2 list-inside list-disc text-xs text-[var(--warning)]">
                    {item.unresolvedRequirements.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                )}
                {payload.canRecommend && item.eligible && !alreadyInWorkflow && (
                  <button
                    disabled={!!busyId}
                    onClick={() => setCertPrompt({ kind: "recommend", item })}
                    className="mt-3 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    Recommend for certificate
                  </button>
                )}
              </div>
            );
          })}
          {!payload.eligibilities.length && (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              No enrolled learner records in this workspace.
            </p>
          )}
        </div>
      </Card>

      {correctionTarget && (
        <Card className="border-[var(--primary)]/30 p-5 acc-animate-fade-up">
          <form onSubmit={(event) => void requestCorrection(event)} className="space-y-3">
            <div>
              <h2 className="text-sm font-bold">Request a certificate correction</h2>
              <p className="text-xs text-[var(--text-muted)]">
                An authorized reviewer must approve the requested display change before Accountio prepares a replacement.
              </p>
            </div>
            <label className="acc-form-field">
              Correct recipient name
              <input
                required
                minLength={2}
                maxLength={120}
                value={correctedStudentName}
                onChange={(event) => setCorrectedStudentName(event.target.value)}
              />
            </label>
            <label className="acc-form-field">
              Reason
              <textarea
                required
                minLength={8}
                maxLength={500}
                value={correctionReason}
                onChange={(event) => setCorrectionReason(event.target.value)}
                placeholder="Explain the correction and how it should be verified"
              />
            </label>
            <div className="flex gap-2">
              <button
                disabled={!!busyId}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white"
              >
                Submit for review
              </button>
              <button
                type="button"
                onClick={() => setCorrectionTarget(null)}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
            </div>
          </form>
        </Card>
      )}

      <Card className="p-5">
        <SectionHeader
          title="Correction requests"
          description="Approved changes create a replacement record; the original remains valid until the replacement is issued."
        />
        <div className="mt-4 space-y-3">
          {payload.certificateCorrections.map((correction) => (
            <div
              key={correction.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-sm">
                      {correction.certificateCode} · {correction.certificateName}
                    </b>
                    <StatusBadge
                      tone={
                        correction.status === "APPROVED"
                          ? "success"
                          : correction.status === "REJECTED"
                          ? "error"
                          : "warning"
                      }
                    >
                      {correction.status}
                    </StatusBadge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
                    {correction.courseTitle} · Requested:{" "}
                    {new Date(correction.createdAt).toLocaleDateString()}
                  </p>
                  <p className="mt-2 text-xs">
                    Requested display:{" "}
                    {Object.values(correction.requestedChanges).filter(Boolean).join(" · ")}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Reason: {correction.reason}
                  </p>
                  {correction.reissuedCertificateId && (
                    <p className="mt-1 text-xs font-semibold text-[var(--success)]">
                      Replacement prepared: {correction.reissuedCertificateId}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {payload.canReviewCorrections && correction.status === "PENDING" && (
                    <>
                      <button
                        disabled={!!busyId}
                        onClick={() =>
                          setCertPrompt({
                            kind: "review_correction",
                            correction,
                            decision: "APPROVED",
                          })
                        }
                        className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Approve
                      </button>
                      <button
                        disabled={!!busyId}
                        onClick={() =>
                          setCertPrompt({
                            kind: "review_correction",
                            correction,
                            decision: "REJECTED",
                          })
                        }
                        className="rounded-xl border border-[var(--danger)]/30 px-3 py-1.5 text-xs font-semibold text-[var(--danger)]"
                      >
                        Decline
                      </button>
                    </>
                  )}
                  {payload.canReissue &&
                    correction.status === "APPROVED" &&
                    !correction.reissuedCertificateId && (
                      <button
                        disabled={!!busyId}
                        onClick={() => void reissue(correction)}
                        className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Prepare replacement
                      </button>
                    )}
                </div>
              </div>
            </div>
          ))}
          {!payload.certificateCorrections.length && (
            <p className="py-5 text-center text-xs text-[var(--text-muted)]">
              No correction requests are available in this account&apos;s scope.
            </p>
          )}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border)] p-4 sm:p-5">
          <div className="flex items-center gap-2.5">
            <Award className="h-5 w-5 text-[var(--primary)]" />
            <h2 className="text-sm font-bold">Certificate records</h2>
          </div>
          <button
            onClick={() => void reload()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--background)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Course</th>
                <th className="px-4 py-3">Verification</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filter.map((certificate) => {
                const correctionAlreadyOpen = payload.certificateCorrections.some(
                  (item) =>
                    item.certificateId === certificate.id &&
                    (item.status === "PENDING" || item.status === "APPROVED")
                );
                return (
                  <tr key={certificate.id}>
                    <td className="px-4 py-3">
                      <b className="text-[var(--text-primary)]">{certificate.studentNameSnapshot}</b>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {certificate.organizationNameSnapshot ?? "Independent"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {certificate.courseTitleSnapshot}
                      <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {certificate.trainingHours} hours · {certificate.completionDate}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{certificate.verificationCode}</td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        tone={
                          certificate.status === "DISTRIBUTED"
                            ? "success"
                            : certificate.status === "REVOKED"
                            ? "error"
                            : "warning"
                        }
                      >
                        {certificate.status}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        {payload.canPrepare &&
                          ["RECOMMENDED", "ELIGIBLE"].includes(certificate.status) && (
                            <button
                              disabled={!!busyId}
                              onClick={() => void act(certificate, "prepare")}
                              className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                            >
                              Prepare
                            </button>
                          )}
                        {payload.canIssue && certificate.status === "PREPARED" && (
                          <button
                            disabled={!!busyId}
                            onClick={() => void act(certificate, "issue")}
                            className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Issue
                          </button>
                        )}
                        {payload.canAllocate && certificate.status === "ISSUED" && (
                          <button
                            disabled={!!busyId}
                            onClick={() => void act(certificate, "allocate")}
                            className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                          >
                            Allocate to institution
                          </button>
                        )}
                        {payload.canDistribute && certificate.status === "ALLOCATED" && (
                          <button
                            disabled={!!busyId}
                            onClick={() => void act(certificate, "distribute")}
                            className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Release to learner
                          </button>
                        )}
                        {payload.canRevoke &&
                          ["ISSUED", "ALLOCATED", "DISTRIBUTED"].includes(certificate.status) && (
                            <button
                              disabled={!!busyId}
                              onClick={() => setCertPrompt({ kind: "revoke", certificate })}
                              className="rounded-xl border border-[var(--danger)]/30 px-3 py-1.5 text-xs font-semibold text-[var(--danger)]"
                            >
                              Revoke
                            </button>
                          )}
                        {payload.canRequestCorrection &&
                          certificate.status === "DISTRIBUTED" &&
                          !correctionAlreadyOpen && (
                            <button
                              disabled={!!busyId}
                              onClick={() => {
                                setCorrectionTarget(certificate);
                                setCorrectedStudentName(certificate.studentNameSnapshot);
                                setCorrectionReason("");
                              }}
                              className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                            >
                              Request correction
                            </button>
                          )}
                        {role === "STUDENT" && certificate.status === "DISTRIBUTED" && (
                          <button
                            disabled={!!busyId}
                            onClick={() => void download(certificate)}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                          >
                            <Download className="h-3.5 w-3.5" /> Download PDF
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!filter.length && (
                <tr>
                  <td colSpan={5} className="p-10 text-center text-xs text-[var(--text-muted)]">
                    {loading
                      ? "Loading certificate records…"
                      : "No certificate records are available in this account's scope."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <PromptDialog
        open={Boolean(certPrompt)}
        onClose={() => setCertPrompt(null)}
        onSubmit={(reason) => void handlePromptConfirm(reason)}
        busy={Boolean(busyId)}
        tone={
          certPrompt?.kind === "revoke" ||
          (certPrompt?.kind === "review_correction" && certPrompt.decision === "REJECTED")
            ? "danger"
            : "primary"
        }
        title={
          certPrompt?.kind === "revoke"
            ? `Revoke ${certPrompt.certificate.verificationCode}`
            : certPrompt?.kind === "recommend"
            ? `Recommend ${certPrompt.item.studentName}`
            : certPrompt?.kind === "review_correction"
            ? `${certPrompt.decision === "APPROVED" ? "Approve" : "Decline"} certificate correction`
            : "Confirm"
        }
        label={
          certPrompt?.kind === "revoke"
            ? "Reason for revoking this certificate"
            : certPrompt?.kind === "recommend"
            ? "Academic basis for recommending this certificate"
            : "Review reason"
        }
        minLength={8}
        confirmLabel={
          certPrompt?.kind === "revoke"
            ? "Revoke certificate"
            : certPrompt?.kind === "recommend"
            ? "Submit recommendation"
            : "Submit review"
        }
      />
    </div>
  );
}
