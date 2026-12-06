import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ client: vi.fn(), user: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }));
vi.mock("@/lib/supabase/get-authenticated-user", () => ({ getAuthenticatedUser: mocks.user }));
import { POST } from "./route";

const decision = {
  summary: "test",
  phaseTransition: { shouldTransition: false, fromPhase: "acumulacion", toPhase: null, isDeloadWeek: false, justification: "test" },
  nextMicrocycleTargets: [], warnings: [], shiftAdjustmentNotes: null,
};

describe("approve microcycle", () => {
  it("does not write when the successor microcycle is missing", async () => {
    const writes: string[] = [];
    const from = (table: string) => {
      let operation = "select";
      let active = false;
      const query = {
        select: () => query,
        update: () => { operation = "update"; writes.push(table); return query; },
        eq: (key: string, value: string) => { if (key === "status" && value === "active") active = true; return query; },
        gt: () => query,
        order: () => query,
        limit: () => query,
        single: async () => ({ data: table === "ai_periodization_runs" ? { status: "pending_review", raw_output: decision, mesocycle_id: "meso" } : { id: "meso" }, error: null }),
        maybeSingle: async () => ({ data: table === "microcycles" && active ? { id: "current", week_number: 1 } : null, error: null }),
        then: (resolve: (value: unknown) => void) => resolve({ data: null, error: null }),
      };
      void operation;
      return query;
    };
    mocks.client.mockResolvedValue({ from });
    mocks.user.mockResolvedValue({ id: "user" });
    const response = await POST(new Request("http://localhost"), { params: Promise.resolve({ id: "run" }) });
    expect(response.status).toBe(409);
    expect(writes).toEqual([]);
  });
});
