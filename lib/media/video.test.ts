import { describe, expect, it } from "vitest";
import { isSafeMediaUrl, storagePathFromPublicUrl, videoEmbed, youtubeId } from "./video";

describe("media urls", () => {
  it("rejects non-http schemes", () => {
    expect(isSafeMediaUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeMediaUrl("data:text/html,hi")).toBe(false);
    expect(isSafeMediaUrl("https://example.com/a.jpg")).toBe(true);
    expect(videoEmbed("javascript:alert(1)")).toBeNull();
  });

  it("extracts YouTube ids from common formats", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://youtu.be/dQw4w9WgXcQ?si=x")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://m.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://vimeo.com/123")).toBeNull();
  });

  it("classifies video links", () => {
    expect(videoEmbed("https://youtu.be/dQw4w9WgXcQ")).toEqual({ kind: "youtube", id: "dQw4w9WgXcQ" });
    expect(videoEmbed("https://x.supabase.co/storage/v1/object/public/exercise-media/u/e/v.MP4")).toEqual({ kind: "file", src: "https://x.supabase.co/storage/v1/object/public/exercise-media/u/e/v.MP4" });
    expect(videoEmbed("https://www.instagram.com/reel/abc")).toEqual({ kind: "link", href: "https://www.instagram.com/reel/abc" });
    expect(videoEmbed(null)).toBeNull();
  });

  it("recovers the storage path only for app uploads", () => {
    expect(storagePathFromPublicUrl("https://x.supabase.co/storage/v1/object/public/exercise-media/u1/e1/a%20b.jpg")).toBe("u1/e1/a b.jpg");
    expect(storagePathFromPublicUrl("https://example.com/a.jpg")).toBeNull();
  });
});
