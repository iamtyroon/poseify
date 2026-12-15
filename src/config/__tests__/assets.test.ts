import { describe, expect, it } from "vitest";
import { ASSET_REVISION, asset, joinBase, site } from "../assets";

describe("asset URLs", () => {
  it("resolves data paths against the pinned Hugging Face revision", () => {
    expect(ASSET_REVISION).toMatch(/^[0-9a-f]{40}$/);
    expect(asset("/reference/library/x.fbx")).toBe(
      `https://huggingface.co/datasets/Tesfaalem/poseify-assets/resolve/${ASSET_REVISION}/reference/library/x.fbx`,
    );
  });

  it("serves the picker layer from the site base", () => {
    expect(site("catalog/poses.json")).toBe("/catalog/poses.json");
    expect(site("/thumbs/models/a.webp")).toBe("/thumbs/models/a.webp");
  });

  it("joins bases with exactly one slash", () => {
    expect(joinBase("", "/reference/a")).toBe("/reference/a");
    expect(joinBase("/poseify/", "thumbs/a.webp")).toBe("/poseify/thumbs/a.webp");
    expect(joinBase("https://h/x/", "/a")).toBe("https://h/x/a");
  });
});
