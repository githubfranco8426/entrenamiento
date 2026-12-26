import { expect, it } from "vitest";
import { reserveLabel } from "./reserve-label";

it("explica el esfuerzo en repeticiones de reserva", () => {
  expect(reserveLabel(7)).toBe("guarda 3 reps");
  expect(reserveLabel(9)).toBe("guarda 1 rep");
  expect(reserveLabel(6.5)).toBe("guarda 3,5 reps");
  expect(reserveLabel(10)).toBe("hasta el máximo");
});
