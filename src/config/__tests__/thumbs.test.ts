import { describe, expect, it } from "vitest";
import { thumbTarget, thumbUrl } from "../thumbs";

describe("picker thumbnails", () => {
  it("keeps the source base name and swaps the extension for .webp", () => {
    expect(thumbTarget("poses", "extracted_poses_imgs/75_0_thumbnail.png")).toBe("poses/75_0_thumbnail.webp");
    expect(thumbTarget("hand-poses", "banana_phone.pose.png")).toBe("hand-poses/banana_phone.pose.webp");
    expect(thumbTarget("animations", "gifs/0a1b.gif")).toBe("animations/0a1b.webp");
  });

  it("serves them from the site's thumbs folder, URL-encoded", () => {
    expect(thumbUrl("props", "Сardboard Сup.png")).toBe(
      `/thumbs/props/${encodeURIComponent("Сardboard Сup")}.webp`,
    );
    expect(thumbUrl("models", "mannequin_male")).toBe("/thumbs/models/mannequin_male.webp");
  });
});
