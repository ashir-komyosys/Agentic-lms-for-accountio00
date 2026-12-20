// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/session", () => ({
  loadServerAuthContext: async () => ({ context: { mode: "supabase", userId: "learner", emailVerified: true, accountStatus: "ACTIVE" } }),
}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));
import { GET, POST } from "@/app/api/v1/quizzes/route";
const id = "11111111-1111-4111-8111-111111111111";
const send = (body: unknown) => POST(new Request("http://localhost/api/v1/quizzes", { method: "POST", body: JSON.stringify(body) }));
beforeEach(() => { rpc.mockReset(); });

it("does not fall back to demo quizzes when the RPC is unavailable", async () => {
  rpc.mockResolvedValue({ error: { code: "PGRST202" } });
  expect((await GET()).status).toBe(503);
});
it("binds submissions to the session and strips caller-supplied marks and time", async () => {
  rpc.mockResolvedValue({ data: { result: { passed: false } } });
  const payload = { action: "submit_attempt", attemptId: id, answers: { [id]: "A" } };
  const response = await send({ ...payload, actor: "teacher", passed: true, earnedMarks: 100, expiresAt: "2099" });
  expect(rpc).toHaveBeenCalledWith("academic_quizzes", { actor: "learner", payload });
  expect((await response.json()).result.passed).toBe(false);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
});
it("rejects reset decisions on the student route and propagates enrollment locks", async () => {
  expect((await send({ action: "review_reset", requestId: id })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValue({ error: { code: "P0001", message: "LECTURE_LOCKED" } });
  expect((await send({ action: "start_attempt", quizId: id })).status).toBe(423);
});
