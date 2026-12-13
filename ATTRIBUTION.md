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
Their permissions depend on their actual source and license, not the name of a
folder or the license declared for Poseify's code. Include a source and license
for any asset proposed for redistribution.

Earlier versions referenced assets from [PoseMy.Art](https://posemy.art/).
Its [terms](https://posemy.art/terms-of-service/) apply to materials obtained
from that service. The current setup does not fetch those assets. This note
does not make a claim about where any contributor's own local files came from.

The optional motion-capture tools use the [CMU Graphics Lab Motion Capture
Database](https://mocap.cs.cmu.edu/). Check the database's terms separately from
the source license.
