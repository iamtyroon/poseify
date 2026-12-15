import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CUSTOM_PROP_CATALOG } from "../CustomPropCatalog";
import { VENDOR_PROP_CATALOG } from "../VendorPropCatalog";
import { thumbTarget } from "../../config/thumbs";

const LIBRARY = join(process.cwd(), "public", "reference", "library");
const THUMBS = join(process.cwd(), "public", "thumbs");
const thumb = (name: string) => join(THUMBS, thumbTarget("props", name));

describe("props picker thumbnails (tracked picker layer)", () => {
  it("every author prop has a WebP thumbnail", () => {
    expect(CUSTOM_PROP_CATALOG.filter((e) => !existsSync(thumb(e.id))).map((e) => e.id)).toEqual([]);
  });

  it("every library prop marked with a thumbnail has one", () => {
    const missing = VENDOR_PROP_CATALOG.filter((e) => e.hasThumb && !existsSync(thumb(e.slug))).map((e) => e.slug);
    expect(missing).toEqual([]);
  });
});

// Meshes stream from Hugging Face; checked only with a local copy (npm run assets:pull).
describe.skipIf(!existsSync(LIBRARY))("props picker meshes (local asset copy)", () => {
  it("every author prop has its mesh", () => {
    const missing = CUSTOM_PROP_CATALOG.filter((e) => !existsSync(join(LIBRARY, "props", "custom", e.file))).map((e) => e.id);
    expect(missing).toEqual([]);
  });
});
