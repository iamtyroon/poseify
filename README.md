# Poseify

Poseify is a free, open-source 3D pose reference editor for artists. Pose rigged
figures, stage props and cameras, and export reference images directly from
the browser. No account is required.

## Run locally

Use Node.js 20.19+ or 22.12+.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Installation does not download a model library.

### Use your own figures

Create `src/local-models/` and **copy** your own rigged FBX or self-contained
GLB files into it. Restart the dev server and open **Add Models**. The folder
is ignored by Git. Nothing moves or deletes your original files.

A fresh checkout starts with an empty model picker. You can still work on the
editor, cameras, props, and other features without a model pack. Posing requires
a supported humanoid rig. Older saved scenes can still be opened, but models
whose IDs no longer match the local filenames will be skipped.

Use a clean checkout for release builds (including Android packaging).
Production builds exclude private local figures: the build stops if it finds
local FBX/GLB files or files from the retired compatibility setup. It does not
delete either. Poseify includes 130 recorded CMU motion-capture clips in the
Animations picker for compatible figures. Poseify loads individual clips on
demand. See [asset attribution](ATTRIBUTION.md#models-and-motion-capture).

## Local poses and scenes

Copy permission-cleared exports into the Git-ignored directory `src/local-library/`. Use one JSON file per entry: `*.pose.json` for a Poseify pose, `*.scene.json` for a Poseify scene, or `*.hand.json` for a pose with an additional `side` field (`Left` or `Right`). Use unique pose IDs and scene names. Restart the dev server and open Poses, Hands, or Scenes. Empty libraries show no presets. Animation clips remain in the separate Animations picker. Poseify does not
include the old procedural pose or scene libraries.

## Contribute

Fork the repo, make a branch, and open a PR against `main`. For a UI change,
include a screenshot or a short way to reproduce it. Before opening a PR:

```sh
npm test
npm run typecheck
npm run build
```

If a change needs a model fixture, document its source and redistribution
license in the PR. See [Attribution](ATTRIBUTION.md) for what the source
license covers.

## Credits

Thanks to [reference library]() for inspiring the browser-based
pose-reference workflow. Poseify is an independent project.
