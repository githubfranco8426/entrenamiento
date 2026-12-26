import { describe, expect, it } from "vitest";
import { videoFileError } from "./media-upload";

describe("videoFileError", () => {
  it("acepta los formatos que graba el celular", () => {
    expect(videoFileError({ type: "video/mp4", size: 1000 })).toBeNull();
    expect(videoFileError({ type: "video/quicktime", size: 1000 })).toBeNull();
  });
  it("rechaza otros formatos y videos muy pesados", () => {
    expect(videoFileError({ type: "image/png", size: 1000 })).toContain("Formato");
    expect(videoFileError({ type: "video/mp4", size: 51 * 1024 * 1024 })).toContain("50 MB");
  });
});
