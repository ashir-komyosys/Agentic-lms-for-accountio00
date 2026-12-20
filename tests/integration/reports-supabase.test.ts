// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/session", () => ({
  loadServerAuthContext: async () => ({ context: { mode: "supabase", userId: "reviewer", emailVerified: true, accountStatus: "ACTIVE" } }),
}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));
import { GET, POST } from "@/app/api/v1/reports/route";
const url = "http://localhost/api/v1/reports";
const send = (format: string) => POST(new Request(url, { method: "POST", body: JSON.stringify({
  reportType: "assignments", format, action: "preview", actor: "owner",
}) }));
beforeEach(() => { rpc.mockReset(); });
it("never substitutes a demonstration report for an unavailable or forbidden preview", async () => {
  rpc.mockResolvedValueOnce({ error: { code: "42501" } }).mockResolvedValue({ error: { code: "PGRST202" } });
  expect((await GET(new Request(url))).status).toBe(403);
  expect((await GET(new Request(url))).status).toBe(503);
});
it("exports the server-authorized rows and protects against spreadsheet formulas", async () => {
  rpc.mockResolvedValue({ data: { rows: [{ student: "=1+2", marks: 9 }] } });
  const csv = await send("CSV");
  expect(rpc).toHaveBeenCalledWith("academic_reports", { actor: "reviewer", payload: {
    reportType: "assignments", format: "CSV", action: "export",
  } });
  expect(await csv.text()).toContain("'=1+2");
  expect(csv.headers.get("X-Accountio-Record-Count")).toBe("1");
  const workbook = await send("XLSX");
  expect(workbook.headers.get("Cache-Control")).toContain("no-store");
  expect(Buffer.from(await workbook.arrayBuffer()).subarray(0, 2).toString()).toBe("PK");
});
it("does not use simulated PDF or ZIP packages in Supabase mode", async () => {
  for (const format of ["PDF", "ZIP"]) expect((await send(format)).status).toBe(422);
  expect(rpc).not.toHaveBeenCalled();
});
