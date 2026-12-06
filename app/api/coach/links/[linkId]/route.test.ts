import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: state.createClient }));
import { DELETE } from "./route";
beforeEach(() => state.createClient.mockReset());
it("revokes an authenticated participant link without deleting it", async () => {
  const query = { update: vi.fn(), eq: vi.fn(), or: vi.fn(), in: vi.fn(), select: vi.fn(), maybeSingle: vi.fn(), delete: vi.fn() };
  query.update.mockReturnValue(query); query.eq.mockReturnValue(query); query.or.mockReturnValue(query); query.in.mockReturnValue(query); query.select.mockReturnValue(query); query.delete.mockReturnValue(query);
  query.maybeSingle.mockResolvedValue({ data: { id: "link", status: "revoked" }, error: null });
  state.createClient.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user" } }, error: null }) }, from: vi.fn().mockReturnValue(query) });
  const response = await DELETE(new Request("http://localhost", { method: "DELETE" }), { params: Promise.resolve({ linkId: "link" }) });
  expect(response.status).toBe(200); expect(await response.json()).toEqual({ ok: true });
  expect(query.update).toHaveBeenCalledWith({ status: "revoked" }); expect(query.delete).not.toHaveBeenCalled();
});

it("rejects an unauthenticated caller without accessing links", async () => {
  const from = vi.fn();
  state.createClient.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) }, from });
  const response = await DELETE(new Request("http://localhost"), { params: Promise.resolve({ linkId: "link" }) });
  expect(response.status).toBe(401); expect(from).not.toHaveBeenCalled();
});

it.each([
  [{ data: null, error: null }, 404],
  [{ data: { id: "link", status: "active" }, error: null }, 404],
  [{ data: null, error: { message: "database error" } }, 500],
])("does not report success when the update did not return a revoked row", async (result, status) => {
  const query = { update: vi.fn(), eq: vi.fn(), or: vi.fn(), in: vi.fn(), select: vi.fn(), maybeSingle: vi.fn() };
  query.update.mockReturnValue(query); query.eq.mockReturnValue(query); query.or.mockReturnValue(query); query.in.mockReturnValue(query); query.select.mockReturnValue(query); query.maybeSingle.mockResolvedValue(result);
  state.createClient.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user" } }, error: null }) }, from: vi.fn().mockReturnValue(query) });
  const response = await DELETE(new Request("http://localhost"), { params: Promise.resolve({ linkId: "link" }) });
  expect(response.status).toBe(status);
  expect(query.eq).toHaveBeenCalledWith("id", "link");
  expect(query.or).toHaveBeenCalledWith("coach_id.eq.user,athlete_id.eq.user");
  expect(query.in).toHaveBeenCalledWith("status", ["pending", "active"]);
});
