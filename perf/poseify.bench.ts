// What the artist waits for. Compare any two commits:
//   npx strobe bench perf/poseify.bench.ts --base <commit> --head . --headless
import { bench, script, web } from "@hona/strobe";

export default bench({
  targets: {
    app: web({ url: "/poseify/" }),
    export: script("./figure.ts"),
  },
  cases: {
    open: {
      targets: ["app"],
      primary: "main.work",
      run: async ({ page }) => {
        await page.goto("/poseify/");
        await page.waitFor("canvas");
        await page.idle();
      },
    },
    idle: { targets: ["app"], primary: "main.work", run: ({ page }) => page.wait(1000) },
    obj: {
      targets: ["export"],
      primary: "run.duration",
      run: async (ctx) => { await ctx.call("exportFigure"); },
    },
  },
});
