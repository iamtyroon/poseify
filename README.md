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

Open the URL printed by Vite. The original sourced library is included:
33 models, 5,170 body poses, 61 hand poses, 5,543 scenes, their props and
thumbnails, and 130 CMU motion-capture clips. The pickers load reference files
on demand from this checkout.
See [asset attribution](ATTRIBUTION.md) for source and licensing.

### Use your own figures

Create `src/local-models/` and **copy** your own rigged FBX or self-contained
GLB files into it. Restart the dev server and open **Add Models**. The folder
is ignored by Git. Nothing moves or deletes your original files.

The bundled models and your local figures appear in the same picker. Posing
requires a supported rig. Keep private local figures out of production builds;
use a clean checkout to build for distribution.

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

Inspired by [PoseMy.Art](https://posemy.art/).
