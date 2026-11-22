import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TodaysRoutineHero } from "./todays-routine-hero";

vi.mock("@/components/dashboard/start-workout-button", () => ({
  StartWorkoutButton: () => createElement("button", null, "Iniciar entrenamiento"),
}));

const routine = {
  id: "legs",
  title: "Día B — Pierna",
  day_label: "Legs",
  routine_exercises: ["Prensa", "Búlgara", "Extensión", "Curl femoral"].map((name, order_index) => ({
    exercise_id: String(order_index), order_index, notes: null, exercises: { name, thumbnail_url: null },
    target_sets: [{ set_index: 1, target_reps_min: 10, target_reps_max: 12, target_rpe: 7, target_weight_kg: 80 }],
  })),
};

const render = (workout?: { id: string; ended_at: string | null }) => renderToStaticMarkup(createElement(TodaysRoutineHero, {
  routine, daysSinceLastTrained: null, workout,
}));

describe("Entrenamiento de hoy", () => {
  it("muestra la rutina completa en curso y permite continuar sin iniciarla de nuevo", () => {
    const html = render({ id: "actual", ended_at: null });
    expect(html).toContain("Entrenamiento de hoy");
    expect(html).toContain("En curso");
    expect(html).toContain("Día B — Pierna");
    expect(html).toContain("Curl femoral");
    expect(html).toContain("80 kg");
    expect(html).toContain('href="/workouts/actual"');
    expect(html).toContain("Continuar entrenamiento");
    expect(html).not.toContain("Iniciar entrenamiento");
  });

  it("separa una sesión terminada de una sugerencia", () => {
    expect(render({ id: "actual", ended_at: "2026-11-22T18:00:00Z" })).toContain("Ver sesión realizada");
    expect(render()).toContain("Sugerencia para hoy");
    expect(render()).toContain("Iniciar entrenamiento");
  });
});
