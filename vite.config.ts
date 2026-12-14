import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";

export default defineConfig(({ command }) => {
  const oldAssets = fileURLToPath(new URL("./public/vendor/", import.meta.url));
  const local = fileURLToPath(new URL("./src/local-models/", import.meta.url));
  const library = fileURLToPath(new URL("./src/local-library/", import.meta.url));
  if (command === "build" && (
    (existsSync(oldAssets) && readdirSync(oldAssets).some((name) => name !== "mocap")) ||
    (existsSync(library) && readdirSync(library).some((name) => /\.(pose|scene|hand)\.json$/i.test(name))) ||
    (existsSync(local) && readdirSync(local).some((name) => /\.(fbx|glb)$/i.test(name)))
  )) {
    throw new Error(
      "Use a clean checkout to build Poseify for distribution. " +
      "This checkout contains local assets that must not be bundled.",
    );
  }
  return {
    plugins: [vue()],
    server: {
      fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**"] },
    },
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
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
