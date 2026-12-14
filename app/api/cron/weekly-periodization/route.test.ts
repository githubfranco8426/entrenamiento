import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: state.createClient }));
vi.mock("@/lib/ai/context-builder", () => ({ buildPeriodizationContext: vi.fn() }));
vi.mock("@/lib/ai/client", () => ({ generateMicrocyclePlan: vi.fn(), PERIODIZATION_MODEL: "test" }));
import { GET } from "./route";

beforeEach(() => {
  state.createClient.mockReset();
  const query = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.maybeSingle.mockResolvedValue({ data: null });
  state.createClient.mockReturnValue({ from: vi.fn().mockReturnValue(query) });
});
afterEach(() => vi.unstubAllEnvs());

it("rejects Bearer undefined when the cron secret is missing", async () => {
  vi.stubEnv("CRON_SECRET", undefined);
  const response = await GET(new Request("http://localhost/api/cron/weekly-periodization", {
    headers: { authorization: "Bearer undefined" },
  }));
  expect(response.status).toBe(401);
  expect(state.createClient).not.toHaveBeenCalled();
});

it("rejects requests when the cron secret is empty", async () => {
  vi.stubEnv("CRON_SECRET", "");
  const response = await GET(new Request("http://localhost/api/cron/weekly-periodization", {
    headers: { authorization: "Bearer " },
  }));
  expect(response.status).toBe(401);
  expect(state.createClient).not.toHaveBeenCalled();
});

it.each([undefined, "Bearer incorrect", "Bearer undefined", "test-secret"])(
  "rejects an absent or invalid authorization header (%s)",
  async (authorization) => {
    vi.stubEnv("CRON_SECRET", "test-secret");
    const headers = authorization ? { authorization } : undefined;
    const response = await GET(new Request("http://localhost/api/cron/weekly-periodization", { headers }));
    expect(response.status).toBe(401);
    expect(state.createClient).not.toHaveBeenCalled();
  },
);

it("accepts the matching defined secret", async () => {
  vi.stubEnv("CRON_SECRET", "test-secret");
  const response = await GET(new Request("http://localhost/api/cron/weekly-periodization", {
    headers: { authorization: "Bearer test-secret" },
  }));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ skipped: true, reason: "No hay mesociclo activo" });
  expect(state.createClient).toHaveBeenCalledOnce();
});
