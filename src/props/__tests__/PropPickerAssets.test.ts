import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CUSTOM_PROP_CATALOG } from "../CustomPropCatalog";
import { VENDOR_PROP_CATALOG } from "../VendorPropCatalog";

const LIBRARY = join(process.cwd(), "public", "reference", "library");

describe("props picker assets", () => {
  it("every author prop has its mesh and a thumbnail", () => {
    const missing = CUSTOM_PROP_CATALOG.filter(
      (e) => !existsSync(join(LIBRARY, "props", "custom", e.file)) || !existsSync(join(LIBRARY, "props_images", `${e.id}.png`)),
    ).map((e) => e.id);
    expect(missing).toEqual([]);
  });

  it("every library prop marked with a thumbnail has one", () => {
    const missing = VENDOR_PROP_CATALOG.filter((e) => e.hasThumb && !existsSync(join(LIBRARY, "props_images", `${e.slug}.png`))).map((e) => e.slug);
    expect(missing).toEqual([]);
  });
});
