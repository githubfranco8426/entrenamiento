import { describe, expect, it, vi } from "vitest";
import { WeightChart } from "@/components/data/weight-chart";

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("@/lib/training/routine-scope", () => ({ getRoutineScope: async () => "microcycle_id.is.null" }));

import DataPage from "./page";

describe("Data page body weight history", () => {
  it("shows the most recent 90 measurements in chronological order", async () => {
    const metrics = Array.from({ length: 95 }, (_, i) => ({
      log_date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
      weight_kg: 60 + i,
      body_fat_pct: null,
    }));
    class Query {
      table: string;
      selection = "";
      ascending = true;
      max = Infinity;
      constructor(table: string) { this.table = table; }
      select(value: string) { this.selection = value; return this; }
      not() { return this; }
      eq() { return this; }
      gte() { return this; }
      or() { return this; }
      order(_column: string, options: { ascending: boolean }) { this.ascending = options.ascending; return this; }
      limit(n: number) { this.max = n; return this; }
      maybeSingle() { return this; }
      then(resolve: (value: { data: unknown }) => void) {
        const data = this.table === "body_metrics" && !this.selection.includes("photo_path")
          ? [...metrics].sort((a, b) => this.ascending ? a.log_date.localeCompare(b.log_date) : b.log_date.localeCompare(a.log_date)).slice(0, this.max)
          : this.table === "mesocycles" ? null : [];
        return Promise.resolve({ data }).then(resolve);
      }
    }
    state.client = { from: (table: string) => new Query(table) };
    const tree = await DataPage();
    function find(node: unknown): unknown {
      if (!node || typeof node !== "object") return undefined;
      const element = node as { type?: unknown; props?: { children?: unknown; points?: unknown } };
      if (element.type === WeightChart) return element.props?.points;
      const children = element.props?.children;
      for (const child of Array.isArray(children) ? children : [children]) {
        const result = find(child);
        if (result) return result;
      }
    }
    expect(find(tree)).toEqual(metrics.slice(-90).map((m) => ({ date: m.log_date, weightKg: m.weight_kg })));
  });
});
