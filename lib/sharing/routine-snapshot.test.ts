import { describe, expect, it } from "vitest";
import { suggestClientTitle, buildRoutineSnapshot, createShareToken, loadSummary, restSummary, setsSummary, RoutineSnapshotSchema, SHARE_TOKEN_PATTERN } from "./routine-snapshot";

const set = (i: number, w: number | null, rest: number | null = 90) => ({ set_index: i, target_reps_min: 8, target_reps_max: 10, target_rpe: 8, target_weight_kg: w, rest_seconds: rest });
const ex = (name: string) => ({ name, muscle_group: "Pecho", equipment: "Barra", thumbnail_url: null, video_url: null, cues: null });

describe("buildRoutineSnapshot", () => {
  it("orders exercises and sets, trims notes and skips missing exercises", () => {
    const snap = buildRoutineSnapshot({
      title: "Día A", day_label: "Push",
      routine_exercises: [
        { order_index: 2, notes: "  ", exercises: ex("Fondos"), target_sets: [set(1, 10), set(0, 10)] },
        { order_index: 1, notes: " Bajar lento ", exercises: ex("Press banca"), target_sets: [set(0, 60)] },
        { order_index: 0, notes: null, exercises: null, target_sets: [] },
      ],
    });
    expect(RoutineSnapshotSchema.parse(snap)).toEqual(snap);
    expect(snap.exercises.map((e) => e.name)).toEqual(["Press banca", "Fondos"]);
    expect(snap.exercises[0].notes).toBe("Bajar lento");
    expect(snap.exercises[1].notes).toBeNull();
    expect(snap.exercises[1].cues).toEqual([]);
  });
});

describe("summaries", () => {
  const s = (w: number | null, rest: number | null = 90) => ({ repsMin: 8, repsMax: 10, rpe: 8, weightKg: w, restSeconds: rest });
  it("formats sets, loads and rest", () => {
    expect(setsSummary([s(60), s(60), s(60)])).toBe("3 × 8–10");
    expect(setsSummary([])).toBe("Sin series programadas");
    expect(loadSummary([s(60), s(60)])).toBe("60 kg");
    expect(loadSummary([s(60), s(65)])).toBe("S1: 60 kg · S2: 65 kg");
    expect(loadSummary([s(null)])).toBeNull();
    expect(restSummary([s(60, 120)])).toBe("2 min");
    expect(restSummary([s(60, 90)])).toBe("90 s");
    expect(restSummary([s(60, null)])).toBeNull();
  });
});

it("creates unguessable tokens that match the public route pattern", () => {
  const a = createShareToken(), b = createShareToken();
  expect(a).not.toBe(b);
  expect(SHARE_TOKEN_PATTERN.test(a)).toBe(true);
});

describe("client title", () => {
  it("strips internal plan codes but keeps the day and focus", () => {
    expect(suggestClientTitle("M3 · S3 · Día A — Empuje")).toBe("Día A — Empuje");
    expect(suggestClientTitle("m1 - s12 | Pierna")).toBe("Pierna");
    expect(suggestClientTitle("Tren superior")).toBe("Tren superior");
    expect(suggestClientTitle("M3 · S3 · ")).toBe("M3 · S3 ·");
  });
  it("uses the client title in the snapshot and falls back to the routine title", () => {
    const routine = { title: "M3 · S3 · Día A", day_label: null, routine_exercises: [] };
    expect(buildRoutineSnapshot(routine, "  Tren superior ").title).toBe("Tren superior");
    expect(buildRoutineSnapshot(routine, "   ").title).toBe("M3 · S3 · Día A");
    expect(buildRoutineSnapshot(routine).title).toBe("M3 · S3 · Día A");
  });
});
