// Downloads the asset data at the pinned revision into public/, for offline
// use or asset authoring (then run: VITE_ASSET_BASE= npm run dev).
// Skips sources/ (the 40 GB raw animation archives). Needs the hf CLI:
//   pip install -U "huggingface_hub[cli,hf_xet]"
//   npm run assets:pull
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ASSET_DATASET, ASSET_REVISION } from "../src/config/assets.ts";

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const result = spawnSync(
  "hf",
  ["download", ASSET_DATASET, "--repo-type", "dataset", "--revision", ASSET_REVISION,
    "--local-dir", PUBLIC, "--include", "reference/**", "--include", "vendor/**"],
  { stdio: "inherit", shell: process.platform === "win32" },
);
if (result.error) console.error(`Could not run hf: ${result.error.message}`);
process.exitCode = result.status ?? 1;
