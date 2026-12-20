"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function ApplicationReply() {
  const router = useRouter();
  const [item, setItem] = useState<{ version: number; question: string }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/application", { cache: "no-store", signal: controller.signal })
      .then(async res => {
        if (!res.ok) throw new Error();
        setItem(await res.json());
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage("We couldn’t load the reviewer’s question. Refresh to retry.");
      });
    return () => controller.abort();
  }, []);

  if (!item) return <p role="status">{message || "Loading reviewer’s question…"}</p>;
  return (
    <form className="mt-5 space-y-3 text-sm" onSubmit={async e => {
      e.preventDefault();
      const reply = String(new FormData(e.currentTarget).get("reply") ?? "").trim();
      if (reply.length < 3) return setMessage("Enter a reply of at least three characters.");
      setBusy(true);
      try {
        const response = await fetch("/api/v1/application", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ version: item.version, reply }),
        });
        if (!response.ok) throw new Error();
        setItem(undefined);
        setMessage("Reply submitted for review.");
        router.refresh();
      } catch {
        setMessage("Your reply could not be confirmed. Refresh to check the application status.");
      } finally {
        setBusy(false);
      }
    }}>
      <label className="acc-form-field">{item.question}
        <textarea name="reply" required minLength={3} maxLength={2000} rows={4} />
      </label>
      <button disabled={busy} className="rounded-xl bg-[var(--primary)] px-4 py-2 text-white">Submit reply</button>
      <p role="status">{message}</p>
    </form>
  );
}
