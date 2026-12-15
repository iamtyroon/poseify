import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";

const hasFiles = (dir: string, match: (name: string) => boolean = () => true): boolean =>
  existsSync(dir) && readdirSync(dir).some(match);

export default defineConfig(({ command }) => {
  const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
  // Asset data streams from Hugging Face (src/config/assets.ts). A local copy
  // in public/reference or public/vendor (npm run assets:pull) must never be
  // bundled; public/catalog and public/thumbs (the picker layer) are, on purpose.
  if (command === "build" && (
    hasFiles(path("./public/reference/")) ||
    hasFiles(path("./public/vendor/")) ||
    hasFiles(path("./src/local-library/"), (name) => /\.(pose|scene|hand)\.json$/i.test(name)) ||
    hasFiles(path("./src/local-models/"), (name) => /\.(fbx|glb)$/i.test(name))
  )) {
    throw new Error(
      "Use a clean checkout to build Poseify for distribution. " +
      "This checkout contains local assets that must not be bundled.",
    );
  }
  return {
    // GitHub Pages serves the build from https://<user>.github.io/poseify/.
    base: command === "build" ? "/poseify/" : "/",
    plugins: [vue()],
    server: {
      fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**"] },
    },
    resolve: {
      alias: {
        "@": path("./src"),
      },
    },
    build: {
      target: "es2022",
      rollupOptions: {
        output: {
          manualChunks: {
            three: ["three"],
          },
        },
      },
    },
  };
});
