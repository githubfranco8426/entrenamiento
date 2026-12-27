import { describe, expect, it } from "vitest";
import { nextWeight, suggestLoad, type TargetRange } from "./next-load";

const plan = (min: number, max: number, rpe: number, kg: number | null, sets = 3): TargetRange[] =>
  Array.from({ length: sets }, () => ({ set_type: "normal", target_reps_min: min, target_reps_max: max, target_rpe: rpe, target_weight_kg: kg }));
const done = (kg: number, reps: number[], rpe = 8) => reps.map((r) => ({ set_type: "normal", weight_kg: kg, reps: r, rpe_actual: rpe }));
const ex = (name: string) => ({ name, plateIncrementKg: 2.5 });
const bench = ex("Press de Banca (Barra)");

describe("nextWeight", () => {
  it("goes to the next available plate, not to odd numbers", () => {
    expect(nextWeight(28, 2.5)).toBe(30);
    expect(nextWeight(77.5, 2.5)).toBe(80);
    expect(nextWeight(117.5, 5)).toBe(120);
  });
});

describe("suggestLoad", () => {
  it("raises the weight after completing every set with room to spare", () => {
    expect(suggestLoad(bench, plan(6, 8, 8, 77.5), { targets: plan(6, 8, 7.5, 77.5), sets: done(77.5, [8, 8, 8]) }))
      .toMatchObject({ kind: "weight", weightKg: 80, previousWeightKg: 77.5 });
  });
  it("jumps 5 kg on the leg press", () => {
    expect(suggestLoad(ex("Prensa de Piernas (Máquina)"), plan(8, 12, 8, 120), { targets: plan(8, 12, 7.5, 120), sets: done(120, [12, 12, 12]) }))
      .toMatchObject({ kind: "weight", weightKg: 125 });
  });
  it("also raises on hard weeks when the effort was the planned one", () => {
    const targets = plan(10, 15, 9.5, 45);
    expect(suggestLoad(ex("Curl de Piernas Sentado (Máquina)"), targets, { targets, sets: done(45, [15, 15, 15], 9) }))
      .toMatchObject({ kind: "weight", weightKg: 47.5 });
    expect(suggestLoad(bench, plan(6, 8, 8, 77.5), { targets: plan(6, 8, 7.5, 77.5), sets: done(77.5, [8, 8, 8], 9) })).toBeNull();
  });
  it("asks for one more rep when the jump is too big for the range", () => {
    const targets = plan(12, 20, 8.5, 10);
    expect(suggestLoad(ex("Elevación Lateral (Cable)"), targets, { targets, sets: done(10, [20, 20, 20]) }))
      .toEqual({ kind: "reps", weightKg: 10, reps: 21, previousWeightKg: 10 });
  });
  it("never proposes a kettlebell weight that may not exist", () => {
    const targets = plan(10, 12, 8, 20);
    expect(suggestLoad(ex("Sentadilla Goblet"), targets, { targets, sets: done(20, [12, 12, 12], 6) })).toMatchObject({ kind: "reps", weightKg: 20, reps: 13 });
  });
  it("keeps a weight you already reached when the plan still has the old one", () => {
    expect(suggestLoad(bench, plan(6, 8, 8, 77.5), { targets: plan(6, 8, 8, 77.5), sets: done(80, [7, 7, 6]) }))
      .toEqual({ kind: "hold", weightKg: 80, reps: 7, previousWeightKg: 80 });
  });
  it("stays quiet when something was incomplete, mixed or already planned", () => {
    const targets = plan(6, 8, 8, 77.5);
    expect(suggestLoad(bench, targets, { targets, sets: done(77.5, [8, 8, 7]) })).toBeNull();
    expect(suggestLoad(bench, targets, { targets, sets: done(77.5, [8, 8]) })).toBeNull();
    expect(suggestLoad(bench, targets, { targets, sets: [...done(80, [8]), ...done(75, [8, 8])] })).toBeNull();
    expect(suggestLoad(bench, plan(6, 8, 8, 80), { targets, sets: done(77.5, [8, 8, 8]) })).toBeNull();
    expect(suggestLoad(ex("Plancha"), plan(30, 30, 7, null), { targets: plan(30, 30, 7, null), sets: done(2.5, [30, 30, 30], 7) })).toBeNull();
  });
  it("adds load on weighted dips without using the estimated max", () => {
    const targets = plan(8, 12, 7.5, 10);
    expect(suggestLoad(ex("Fondos (Con Peso Añadido)"), targets, { targets, sets: done(10, [12, 12, 12]) })).toMatchObject({ kind: "weight", weightKg: 12.5, reps: 8 });
  });
});
