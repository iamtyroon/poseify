# Attribution

## Code and dependencies

Poseify identifies its application source as MIT in `package.json`. That
declaration does not license assets from other creators.

- [Three.js](https://github.com/mrdoob/three.js) — MIT
- [Vue](https://github.com/vuejs/core), [Vite](https://github.com/vitejs/vite),
  and [Vitest](https://github.com/vitest-dev/vitest) — MIT

## Models and motion capture

The default checkout contains no 3D model pack. The editor can load local FBX
and GLB files without uploading them. Local model files are ignored by Git.
Asset provenance is recorded per pack or file, not inferred from a directory
name. The MIT code license does not assign a license to user-supplied assets.
For any asset distributed with Poseify, document its source and redistribution
license.

reference library is credited in the README as workflow inspiration. The retired
compatibility paths are for older imports only. They are not the source of
figures added through `src/local-models/`. The current setup does not fetch
reference library assets.

The optional motion-capture tools use the [CMU Graphics Lab Motion Capture
Database](https://mocap.cs.cmu.edu/). Check the database's terms separately from
the source license.
