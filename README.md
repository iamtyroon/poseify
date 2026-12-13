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
a supported humanoid rig. Built-in scene recipes use the figures you add. Older saved scenes can still be opened, but models
whose IDs no longer match the local filenames will be skipped.

Use a clean checkout for release builds (including Android packaging).
Production builds stop if they find local FBX/GLB files or the former
`public/vendor/pose-my-art/` folder, so private or uncleared models aren't
included by accident. The folder is never automatically removed. An optional
motion-capture setup is available separately with `npm run clips:build`.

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

Thanks to [PoseMy.Art](https://posemy.art/) for inspiring the browser-based
pose-reference workflow. Poseify is an independent project.
