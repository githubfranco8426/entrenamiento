import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
import { CoachRequests } from "./coach-requests";

it("informs the athlete of the actual coach access before accepting", () => {
  const html = renderToStaticMarkup(<CoachRequests links={[{ id: "1", coach_email: "coach@example.test" }]} />);
  expect(html).toContain("entrenamientos");
  expect(html).toContain("rutinas");
  expect(html).toContain("energía");
  expect(html).toContain("sueño");
  expect(html).toContain("dolor muscular");
  expect(html).toContain("peso");
  expect(html).toContain("notas");
  expect(html).toContain("revocar");
});
