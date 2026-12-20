// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

const api = vi.hoisted(() => ({
  rpc: vi.fn(), upload: vi.fn(), download: vi.fn(), from: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ rpc: api.rpc, storage: { from: api.from } }) }));
vi.mock("@/lib/auth/session", () => ({
  loadServerAuthContext: async () => ({ context: { mode: "supabase", userId: "teacher", accountStatus: "ACTIVE", emailVerified: true } }),
}));
import { GET, POST } from "@/app/api/v1/assignments/route";

const course = "11111111-1111-4111-8111-111111111111";
const endpoint = "http://localhost/api/v1/assignments";
const body = "Field methods";
const file = { fileName: "notes.txt", mimeType: "text/plain", objectName: "private-key", checksum: createHash("sha256").update(body).digest("hex") };
function submit(name = file.fileName) {
  return POST(new Request(endpoint, { method: "POST", body: JSON.stringify({
    action: "submit", assignmentId: course, actor: "owner", files: [{
      fieldKey: "report", fileName: name, sizeBytes: body.length, uploadId: "forged",
      contentDataUrl: "data:text/plain;base64," + Buffer.from(body).toString("base64"),
    }],
  }) }));
}
const reservation = { data: { uploads: [{ bucket: "submissions", objectName: file.objectName, id: course }] } };
beforeEach(() => {
  vi.resetAllMocks();
  api.from.mockReturnValue(api);
  api.upload.mockResolvedValue({ error: null });
});
it("fails closed on missing assignment service and verifies files before upload", async () => {
  api.rpc.mockResolvedValue({ error: { code: "PGRST202" } });
  expect((await GET(new Request(endpoint))).status).toBe(503);
  expect((await submit("renamed.pdf")).status).toBe(422);
  expect(api.rpc).toHaveBeenCalledTimes(1);
  expect(api.upload).not.toHaveBeenCalled();
});
it("uses only server paths and stores metadata without student bytes or caller identity", async () => {
  api.rpc.mockResolvedValueOnce(reservation).mockResolvedValue({ data: { status: "SUBMITTED" } });
  expect((await submit()).ok).toBe(true);
  expect(api.upload).toHaveBeenCalledWith(file.objectName, expect.any(Buffer), { contentType: "text/plain", upsert: false });
  const calls = JSON.stringify(api.rpc.mock.calls);
  expect(calls).not.toMatch(/forged|base64|contentDataUrl|owner/);
  expect(api.rpc).toHaveBeenLastCalledWith("academic_assignments", { actor: "teacher", payload: expect.objectContaining({
    action: "submit", files: [expect.objectContaining({ checksum: file.checksum, uploadId: course })],
  }) });
});
it("does not finalize if the transfer fails", async () => {
  api.rpc.mockResolvedValueOnce(reservation);
  api.upload.mockResolvedValue({ error: { message: "storage" } });
  expect((await submit()).status).toBe(503);
  expect(api.rpc).toHaveBeenCalledTimes(1);
});
it("denies revoked downloads and checks content integrity", async () => {
  const get = () => GET(new Request(endpoint + "?file=" + course));
  api.rpc.mockResolvedValueOnce({ error: { code: "42501" } }).mockResolvedValue({ data: { ...file, bucket: "submissions" } });
  expect((await get()).status).toBe(403);
  expect(api.download).not.toHaveBeenCalled();
  api.download.mockResolvedValueOnce({ data: new Blob([body]) }).mockResolvedValue({ data: new Blob(["changed"]) });
  expect(await (await get()).text()).toBe(body);
  expect((await get()).status).toBe(502);
});
