import { describe, expect, it, vi } from "vitest";
import { titleForWeek } from "@/lib/training/week-title";

const mocks = vi.hoisted(() => ({ client: vi.fn(), user: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }));
vi.mock("@/lib/supabase/get-authenticated-user", () => ({ getAuthenticatedUser: mocks.user }));
import { POST } from "./route";
import { PATCH } from "@/app/api/mesocycles/[id]/route";

type Row = Record<string, unknown>;

/** Supabase en memoria con lo justo para la ruta de aprobación. */
function fakeSupabase(tables: Record<string, Row[]>) {
  let seq = 0;
  const nested: Record<string, { table: string; fk: string; alias?: string }[]> = {
    routines: [{ table: "routine_exercises", fk: "routine_id" }],
    routine_exercises: [
      { table: "target_sets", fk: "routine_exercise_id" },
      { table: "exercises", fk: "__exercise", alias: "exercises" },
    ],
  };
  const expand = (table: string, row: Row): Row => {
    const out: Row = { ...row };
    for (const n of nested[table] ?? []) {
      if (n.fk === "__exercise") {
        const ex = tables.exercises.find((e) => e.id === row.exercise_id);
        out.exercises = ex ? { name: ex.name } : null;
      } else {
        out[n.table] = tables[n.table].filter((c) => c[n.fk] === row.id).map((c) => expand(n.table, c));
      }
    }
    return out;
  };

  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let op: "select" | "insert" | "update" | "delete" = "select";
    let payload: Row | Row[] | null = null;
    let orderBy: { key: string; asc: boolean } | null = null;
    let limitN: number | null = null;

    const run = () => {
      const rows = tables[table];
      if (op === "insert") {
        const items = (Array.isArray(payload) ? payload : [payload]).map((p) => ({
          id: `${table}-${++seq}`,
          created_at: new Date(Date.UTC(2026, 11, 1, 0, 0, seq)).toISOString(),
          ...p,
        }));
        rows.push(...items);
        return items;
      }
      let matched = rows.filter((r) => filters.every((f) => f(r)));
      if (op === "update") {
        matched.forEach((r) => Object.assign(r, payload));
        return matched;
      }
      if (op === "delete") {
        tables[table] = rows.filter((r) => !matched.includes(r));
        return matched;
      }
      if (orderBy) {
        const { key, asc } = orderBy;
        matched = [...matched].sort((a, b) => ((a[key] as number) > (b[key] as number) ? 1 : -1) * (asc ? 1 : -1));
      }
      if (limitN !== null) matched = matched.slice(0, limitN);
      return matched.map((r) => expand(table, r));
    };

    const q = {
      select: () => q,
      insert: (p: Row | Row[]) => { op = "insert"; payload = p; return q; },
      update: (p: Row) => { op = "update"; payload = p; return q; },
      delete: () => { op = "delete"; return q; },
      eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q; },
      is: (k: string, v: unknown) => { filters.push((r) => (r[k] ?? null) === v); return q; },
      in: (k: string, v: unknown[]) => { filters.push((r) => v.includes(r[k])); return q; },
      gt: (k: string, v: number) => { filters.push((r) => (r[k] as number) > v); return q; },
      ilike: (k: string, v: string) => { filters.push((r) => String(r[k]).toLowerCase() === v.toLowerCase()); return q; },
      order: (key: string, o?: { ascending?: boolean }) => { orderBy = { key, asc: o?.ascending ?? true }; return q; },
      limit: (n: number) => { limitN = n; return q; },
      single: async () => { const r = run(); return r.length ? { data: r[0], error: null } : { data: null, error: { message: "no rows" } }; },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => void) => resolve({ data: run(), error: null }),
    };
    return q;
  };
  return { from };
}

const decision = {
  summary: "test",
  phaseTransition: { shouldTransition: false, fromPhase: "intensificacion", toPhase: null, isDeloadWeek: false, justification: "test" },
  nextMicrocycleTargets: [
    {
      dayLabel: "Push",
      exercises: [
        { exerciseName: "Press de Banca (Barra)", targetSets: 3, targetRepRangeMin: 5, targetRepRangeMax: 7, targetRpe: 8, targetWeightKg: 82.5, notes: null },
      ],
    },
  ],
  warnings: [],
  shiftAdjustmentNotes: null,
};

describe("titleForWeek", () => {
  it("renames the week and mesocycle prefix", () => {
    expect(titleForWeek("M3 · S2 · Día A — Empuje", 3, false)).toBe("M3 · S3 · Día A — Empuje");
    expect(titleForWeek("M3 · S5 · Día A — Empuje", 1, true)).toBe("M4 · S1 · Día A — Empuje");
    expect(titleForWeek("Push", 3, false)).toBe("Push");
  });
});

describe("approve copies the finished week's routines", () => {
  it("clones week routines into the next microcycle and applies targets there", async () => {
    const tables: Record<string, Row[]> = {
      ai_periodization_runs: [{ id: "run", status: "pending_review", raw_output: decision, mesocycle_id: "meso" }],
      mesocycles: [{ id: "meso", status: "active", macrocycle_id: "macro", order_index: 2 }],
      microcycles: [
        { id: "w2", mesocycle_id: "meso", week_number: 2, status: "active" },
        { id: "w3", mesocycle_id: "meso", week_number: 3, status: "planned" },
      ],
      exercises: [{ id: "bench", name: "Press de Banca (Barra)" }],
      routines: [
        { id: "s2-push", title: "M3 · S2 · Día A — Empuje", day_label: "Push", order_index: 0, microcycle_id: "w2", created_at: "2026-11-24" },
        // Duplicados sueltos que antes rompían el maybeSingle()
        { id: "loose-1", title: "Push", day_label: "Push", order_index: 99, microcycle_id: null, created_at: "2026-10-15" },
        { id: "loose-2", title: "Push", day_label: "Push", order_index: 99, microcycle_id: null, created_at: "2026-10-25" },
      ],
      routine_exercises: [{ id: "s2-bench", routine_id: "s2-push", exercise_id: "bench", order_index: 0, notes: "pausa" }],
      target_sets: [0, 1, 2].map((i) => ({
        id: `ts-${i}`, routine_exercise_id: "s2-bench", set_index: i, set_type: "normal",
        target_reps_min: 6, target_reps_max: 8, target_rpe: 8, target_weight_kg: 80, rest_seconds: 180,
      })),
    };
    mocks.client.mockResolvedValue(fakeSupabase(tables));
    mocks.user.mockResolvedValue({ id: "user" });

    const response = await POST(new Request("http://localhost"), { params: Promise.resolve({ id: "run" }) });
    expect(response.status).toBe(200);

    const week3 = tables.routines.filter((r) => r.microcycle_id === "w3");
    expect(week3.map((r) => r.title)).toEqual(["M3 · S3 · Día A — Empuje"]);
    expect(tables.routines.filter((r) => r.microcycle_id === null)).toHaveLength(2);

    const re = tables.routine_exercises.find((r) => r.routine_id === week3[0].id)!;
    expect(re.notes).toBe("pausa");
    const newSets = tables.target_sets.filter((s) => s.routine_exercise_id === re.id);
    expect(newSets.map((s) => [s.target_weight_kg, s.target_reps_min, s.target_reps_max, s.rest_seconds])).toEqual([
      [82.5, 5, 7, 180], [82.5, 5, 7, 180], [82.5, 5, 7, 180],
    ]);
    // La semana 2 queda intacta como historial
    expect(tables.target_sets.filter((s) => s.routine_exercise_id === "s2-bench").every((s) => s.target_weight_kg === 80)).toBe(true);
    expect(tables.microcycles.map((m) => m.status)).toEqual(["completed", "active"]);
  });
});

describe("approve respects deload and maintenance weeks", () => {
  const baseTables = (): Record<string, Row[]> => ({
    ai_periodization_runs: [{ id: "run", status: "pending_review", raw_output: decision, mesocycle_id: "meso" }],
    mesocycles: [
      { id: "meso", status: "active", macrocycle_id: "macro", order_index: 2, phase: "intensificacion" },
      { id: "mant", status: "planned", macrocycle_id: "macro", order_index: 3, phase: "deload" },
    ],
    microcycles: [
      { id: "w5", mesocycle_id: "meso", week_number: 5, status: "active", is_deload: true },
      { id: "m1", mesocycle_id: "mant", week_number: 1, status: "planned", is_deload: false },
    ],
    exercises: [{ id: "bench", name: "Press de Banca (Barra)" }],
    routines: [
      { id: "s5-push", title: "M3 · S5 · Día A — Empuje", day_label: "Push", order_index: 0, microcycle_id: "w5", created_at: "2026-12-14" },
    ],
    routine_exercises: [{ id: "s5-bench", routine_id: "s5-push", exercise_id: "bench", order_index: 0, notes: null }],
    target_sets: [0, 1, 2, 3].map((i) => ({
      id: `ts-${i}`, routine_exercise_id: "s5-bench", set_index: i, set_type: "normal",
      target_reps_min: 6, target_reps_max: 8, target_rpe: 8.5, target_weight_kg: 85, rest_seconds: 180,
    })),
  });

  it("moves to the next planned mesocycle and keeps its pre-loaded routines untouched", async () => {
    const tables = baseTables();
    tables.routines.push({ id: "mant-push", title: "Mant · S1 · Día A — Empuje", day_label: "Push", order_index: 0, microcycle_id: "m1", created_at: "2026-12-14" });
    tables.routine_exercises.push({ id: "mant-bench", routine_id: "mant-push", exercise_id: "bench", order_index: 0, notes: "mantenimiento" });
    tables.target_sets.push(
      { id: "mant-0", routine_exercise_id: "mant-bench", set_index: 0, set_type: "warmup", target_reps_min: 8, target_reps_max: 8, target_rpe: 5, target_weight_kg: 50, rest_seconds: 90 },
      { id: "mant-1", routine_exercise_id: "mant-bench", set_index: 1, set_type: "normal", target_reps_min: 6, target_reps_max: 8, target_rpe: 7, target_weight_kg: 75, rest_seconds: 180 },
    );
    const before = JSON.stringify(tables.target_sets.filter((s) => s.routine_exercise_id === "mant-bench"));
    mocks.client.mockResolvedValue(fakeSupabase(tables));
    mocks.user.mockResolvedValue({ id: "user" });

    // La IA no marcó el cambio de fase: igual se pasa al mesociclo de mantenimiento ya planificado.
    const response = await POST(new Request("http://localhost"), { params: Promise.resolve({ id: "run" }) });
    expect(response.status).toBe(200);
    expect(tables.microcycles.map((m) => m.status)).toEqual(["completed", "active"]);
    expect(tables.mesocycles.map((m) => m.status)).toEqual(["completed", "active"]);
    expect(tables.routines.filter((r) => r.microcycle_id === "m1")).toHaveLength(1);
    expect(JSON.stringify(tables.target_sets.filter((s) => s.routine_exercise_id === "mant-bench"))).toBe(before);
  });

  it("caps RPE and never adds sets when a deload week is built by copying", async () => {
    const tables = baseTables();
    tables.microcycles = [
      { id: "w4", mesocycle_id: "meso", week_number: 4, status: "active", is_deload: false },
      { id: "w5", mesocycle_id: "meso", week_number: 5, status: "planned", is_deload: true },
    ];
    tables.routines[0].microcycle_id = "w4";
    tables.ai_periodization_runs[0].raw_output = {
      ...decision,
      nextMicrocycleTargets: [{ dayLabel: "Push", exercises: [{ ...decision.nextMicrocycleTargets[0].exercises[0], targetSets: 6, targetRpe: 9 }] }],
    };
    mocks.client.mockResolvedValue(fakeSupabase(tables));
    mocks.user.mockResolvedValue({ id: "user" });

    const response = await POST(new Request("http://localhost"), { params: Promise.resolve({ id: "run" }) });
    expect(response.status).toBe(200);
    const week5 = tables.routines.filter((r) => r.microcycle_id === "w5");
    expect(week5).toHaveLength(1);
    const re = tables.routine_exercises.find((r) => r.routine_id === week5[0].id)!;
    const sets = tables.target_sets.filter((s) => s.routine_exercise_id === re.id);
    expect(sets).toHaveLength(4);
    expect(sets.every((s) => s.target_rpe === 7)).toBe(true);
  });
});

describe("approve moves on to the next plan", () => {
  // Copia del caso real: el Meso 4 vive en otro macrociclo y con order_index 0.
  const tablesAt = (week: number, proposal: Row = decision): Record<string, Row[]> => ({
    ai_periodization_runs: [
      { id: "run", status: "pending_review", raw_output: proposal, mesocycle_id: "mant" },
      { id: "old", status: "pending_review", raw_output: proposal, mesocycle_id: "m3" },
    ],
    macrocycles: [
      { id: "p2026", user_id: "user", start_date: "2026-09-01" },
      { id: "p2027", user_id: "user", start_date: "2027-01-07" },
      { id: "ajeno", user_id: "otro", start_date: "2026-12-30" },
    ],
    mesocycles: [
      { id: "m3", user_id: "user", status: "completed", macrocycle_id: "p2026", order_index: 2, phase: "intensificacion" },
      { id: "mant", user_id: "user", status: "active", macrocycle_id: "p2026", order_index: 3, phase: "deload" },
      { id: "m4", user_id: "user", status: "planned", macrocycle_id: "p2027", order_index: 0, phase: "acumulacion" },
      { id: "otro", user_id: "otro", status: "planned", macrocycle_id: "ajeno", order_index: 0, phase: "acumulacion" },
    ],
    microcycles: [
      ...[1, 2, 3].map((n) => ({ id: `mant${n}`, mesocycle_id: "mant", week_number: n, status: n < week ? "completed" : n === week ? "active" : "planned", is_deload: false })),
      ...[1, 2].map((n) => ({ id: `m4w${n}`, mesocycle_id: "m4", week_number: n, status: "planned", is_deload: false })),
    ],
    exercises: [{ id: "bench", name: "Press de Banca (Barra)" }],
    routines: [
      ...[1, 2, 3].map((n) => ({ id: `rm${n}`, title: `Mant · S${n}`, day_label: "Push", order_index: 0, microcycle_id: `mant${n}`, created_at: "2026-12-14" })),
      { id: "r4", title: "M4 · S1 · Torso A", day_label: "Push", order_index: 0, microcycle_id: "m4w1", created_at: "2026-12-14" },
    ],
    routine_exercises: [{ id: "re4", routine_id: "r4", exercise_id: "bench", order_index: 0, notes: null }],
    target_sets: [{ id: "t4", routine_exercise_id: "re4", set_index: 0, set_type: "normal", target_reps_min: 6, target_reps_max: 8, target_rpe: 7.5, target_weight_kg: 77.5, rest_seconds: 180 }],
  });
  const approve = async (tables: Record<string, Row[]>, id = "run") => {
    mocks.client.mockResolvedValue(fakeSupabase(tables));
    mocks.user.mockResolvedValue({ id: "user" });
    return POST(new Request("http://localhost"), { params: Promise.resolve({ id }) });
  };
  const status = (tables: Record<string, Row[]>, table: string) => Object.fromEntries(tables[table].map((r) => [r.id, r.status]));

  it("starts Meso 4 with its own routines after the last maintenance week", async () => {
    const tables = tablesAt(3);
    expect((await approve(tables)).status).toBe(200);
    expect(status(tables, "mesocycles")).toEqual({ m3: "completed", mant: "completed", m4: "active", otro: "planned" });
    expect(status(tables, "microcycles")).toMatchObject({ mant3: "completed", m4w1: "active", m4w2: "planned" });
    expect(tables.routines).toHaveLength(4);
    expect(tables.target_sets.every((s) => s.target_weight_kg === 82.5)).toBe(true);
  });

  it("stays in maintenance while it still has weeks, even if the AI asks for a new phase", async () => {
    const eager = { ...decision, phaseTransition: { ...decision.phaseTransition, shouldTransition: true, toPhase: "acumulacion" } };
    const tables = tablesAt(1, eager);
    expect((await approve(tables)).status).toBe(200);
    expect(status(tables, "mesocycles")).toMatchObject({ mant: "active", m4: "planned" });
    expect(status(tables, "microcycles")).toMatchObject({ mant1: "completed", mant2: "active", m4w1: "planned" });
  });

  it("rejects an old proposal from a finished block without writing", async () => {
    const tables = tablesAt(3);
    const before = JSON.stringify(tables);
    expect((await approve(tables, "old")).status).toBe(409);
    expect(JSON.stringify(tables)).toBe(before);
  });
});

describe("activate a block by hand", () => {
  const patch = async (tables: Record<string, Row[]>, id: string) => {
    mocks.client.mockResolvedValue(fakeSupabase(tables));
    mocks.user.mockResolvedValue({ id: "user" });
    return PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ activate: true }) }), { params: Promise.resolve({ id }) });
  };

  it("uses the planned first week and closes the previous block", async () => {
    const tables: Record<string, Row[]> = {
      mesocycles: [{ id: "mant", user_id: "user", status: "active" }, { id: "m4", user_id: "user", status: "planned" }],
      microcycles: [
        { id: "mant3", user_id: "user", mesocycle_id: "mant", week_number: 3, status: "active" },
        { id: "m4w1", user_id: "user", mesocycle_id: "m4", week_number: 1, status: "planned" },
        { id: "m4w2", user_id: "user", mesocycle_id: "m4", week_number: 2, status: "planned" },
      ],
    };
    expect((await patch(tables, "m4")).status).toBe(200);
    expect(tables.mesocycles.map((m) => m.status)).toEqual(["completed", "active"]);
    expect(tables.microcycles.map((m) => m.status)).toEqual(["completed", "active", "planned"]);
  });

  it("does not touch another user's block or a finished one", async () => {
    const tables: Record<string, Row[]> = {
      mesocycles: [{ id: "x", user_id: "otro", status: "planned" }, { id: "fin", user_id: "user", status: "completed" }],
      microcycles: [],
    };
    expect((await patch(tables, "x")).status).toBe(404);
    expect((await patch(tables, "fin")).status).toBe(409);
    expect(tables.mesocycles.map((m) => m.status)).toEqual(["planned", "completed"]);
  });
});
