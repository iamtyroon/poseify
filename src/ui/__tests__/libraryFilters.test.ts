import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MOTION_FILTERS, POSE_FILTERS, PROP_FAMILIES, SCENE_FILTERS } from "../libraryFilters";
import { VENDOR_PROP_CATALOG } from "../../props/VendorPropCatalog";

const catalog = (name: string) => JSON.parse(readFileSync(`public/catalog/${name}.json`, "utf8"));

describe("library filters", () => {
  it("every chip finds something in the shipped library", () => {
    const poses: { name: string; category: string }[] = catalog("poses").poses;
    for (const [chip, filter] of Object.entries(POSE_FILTERS)) {
      expect(poses.filter((p) => filter.test(`${p.name} ${p.category}`)).length, chip).toBeGreaterThan(20);
    }
    const scenes: { name: string; category: string }[] = catalog("scenes").scenes;
    for (const [chip, filter] of Object.entries(SCENE_FILTERS)) {
      expect(scenes.filter((s) => filter.test(`${s.name} ${s.category}`)).length, chip).toBeGreaterThan(20);
    }
    for (const family of PROP_FAMILIES) {
      expect(VENDOR_PROP_CATALOG.some((p) => p.family.split(",").includes(family)), family).toBe(true);
    }
  });

  it("names every motion, and finds each one under a chip", () => {
    const names: string[] = catalog("clips").clips.map((c: { name: string }) => c.name);
    const filters = Object.values(MOTION_FILTERS);
    expect(names.filter((name) => /^Animation/.test(name) || !filters.some((f) => f.test(name)))).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
    for (const [chip, filter] of Object.entries(MOTION_FILTERS)) {
      expect(names.filter((name) => filter.test(name)).length, chip).toBeGreaterThan(20);
    }
  });

  it("matches word starts, not letters inside other words", () => {
    expect(POSE_FILTERS.Running.test("Prune tree")).toBe(false);
    expect(POSE_FILTERS.Running.test("Running girl")).toBe(true);
    expect(POSE_FILTERS.Weapons.test("Bowing politely")).toBe(false);
  });
});
