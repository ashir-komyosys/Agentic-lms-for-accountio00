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
import { GET, POST } from "@/app/api/v1/resources/route";

const course = "11111111-1111-4111-8111-111111111111";
const endpoint = "http://localhost/api/v1/resources";
const body = "Field methods";
const file = { fileName: "notes.txt", mimeType: "text/plain", objectName: "private-key", checksum: createHash("sha256").update(body).digest("hex") };
function upload(name = file.fileName) {
  const data = new FormData();
  data.set("action", "upload");
  data.set("courseId", course);
  data.set("entityType", "COURSE");
  data.set("entityId", course);
  data.set("file", new File([body], name));
  return POST(new Request(endpoint, { method: "POST", body: data }));
}
beforeEach(() => {
  vi.resetAllMocks();
  api.from.mockReturnValue(api);
  api.upload.mockResolvedValue({ error: null });
  api.download.mockResolvedValue({ data: new Blob([body]) });
});
it("requires a content signature and database authorization before writing an object", async () => {
  expect((await upload("bad.pdf")).status).toBe(415);
  expect(api.rpc).not.toHaveBeenCalled();
  api.rpc.mockResolvedValueOnce({ error: { code: "42501" } });
  expect((await upload()).status).toBe(403);
  expect(api.upload).not.toHaveBeenCalled();
});
it("uses a private server path with no overwrite, then finalizes the reservation", async () => {
  api.rpc.mockResolvedValueOnce({ data: { objectName: "server-path", uploadId: course } })
    .mockResolvedValueOnce({ data: { resource: { id: course } } });
  const response = await upload();
  expect(response.status).toBe(201);
  expect(api.from).toHaveBeenCalledWith("lecture-materials");
  expect(api.upload).toHaveBeenCalledWith("server-path", expect.any(Buffer), { contentType: "text/plain", upsert: false });
  expect(api.rpc).toHaveBeenLastCalledWith("academic_resources", { actor: "teacher", payload: expect.objectContaining({ uploadId: course, action: "upload" }) });
  expect(await response.text()).not.toContain("server-path");
});
it("never finalizes a failed upload", async () => {
  api.rpc.mockResolvedValueOnce({ data: { objectName: "server-path", uploadId: course } });
  api.upload.mockResolvedValue({ error: { message: "private" } });
  expect((await upload()).status).toBe(503);
  expect(api.rpc).toHaveBeenCalledTimes(1);
});
it("rechecks every download and blocks missing permissions and corrupt objects", async () => {
  const get = () => GET(new Request(endpoint + "?download=" + course));
  api.rpc.mockResolvedValueOnce({ error: { code: "42501" } }).mockResolvedValue({ data: file });
  expect((await get()).status).toBe(403);
  expect(api.download).not.toHaveBeenCalled();
  const res = await get();
  expect(res.headers.get("Cache-Control")).toMatch(/no-store/);
  expect(await res.text()).toBe(body);
  api.download.mockResolvedValue({ data: new Blob(["different"]) });
  expect((await get()).status).toBe(503);
});
