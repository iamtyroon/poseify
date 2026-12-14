import { describe, expect, it } from "vitest";
import { pageNumbers } from "../pageNumbers";

describe("pageNumbers", () => {
  it("lists every page when there are few", () => {
    expect(pageNumbers(0, 5)).toEqual([0, 1, 2, 3, 4]);
  });

  it("collapses the far end behind an ellipsis", () => {
    expect(pageNumbers(0, 56)).toEqual([0, 1, 2, 3, null, 55]);
  });

  it("windows around the current page with both ends kept", () => {
    expect(pageNumbers(20, 56)).toEqual([0, null, 17, 18, 19, 20, 21, 22, 23, null, 55]);
  });

  it("shows a single skipped page instead of an ellipsis", () => {
    expect(pageNumbers(5, 12)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, null, 11]);
  });

  it("returns nothing for an empty list", () => {
    expect(pageNumbers(0, 0)).toEqual([]);
  });
});
