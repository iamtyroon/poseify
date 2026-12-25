import { describe, expect, it } from "vitest";
import { MIN_ELEVATION, fromPad, toPad } from "../lightAngles";

describe("light pad", () => {
  it("round-trips a direction", () => {
    for (const angles of [{ azimuth: 40, elevation: 55 }, { azimuth: 270, elevation: 20 }]) {
      const { x, y } = toPad(angles);
      expect(fromPad(x, y)).toEqual(angles);
    }
  });

  it("puts front at the bottom and overhead in the centre", () => {
    expect(toPad({ azimuth: 0, elevation: 0 })).toEqual({ x: 0, y: 1 });
    expect(fromPad(0, 0).elevation).toBe(90);
  });

  it("clamps a drag past the rim", () => {
    expect(fromPad(5, 0)).toEqual({ azimuth: 90, elevation: MIN_ELEVATION });
  });
});
