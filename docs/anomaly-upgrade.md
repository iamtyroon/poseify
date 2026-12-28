# Poseify × Anomaly: progress

One step at a time. Numbers here are measured, never estimated.

- [x] 1. Save the OBJ export and held-prop fixes
- [x] 2. tear: random action sequences over props, figures, undo and saved scenes
  - found: a prop added while an undo was still loading was lost (fixed)
  - found while fixing it: removing a figure while its swap was loading left a stray figure (fixed)
- [x] 3. strobe: baselines, then the remaining fixes
  - [x] held-prop gizmo
  - [x] free graphics memory of removed figures
  - [x] validate light and grid values in scene files
  - [x] trim the clip list
  - [x] update the dev tools with known advisories
  - [x] rest the renderer when nothing moves (found by strobe)
  - [x] timed strobe comparison against 6b35c913
- [x] 4. Bloodshot: runs on GitHub's Linux machines; building it on Windows needs Visual Studio Build Tools
- [x] 5. baku: simplify the one prop that needs it
  - converting every prop to GLB is dropped: a 60-prop sample grew from 2.8 MB to 7.8 MB
  - [x] publish the simplified Linstock
- [x] 6. Export GLB, and a Bloodshot turntable (`tools/turntable`, run by `.github/workflows/turntable.yml`)
- [x] 7. Blood, compiled to WebAssembly
  - [x] OBJ export rewritten (`tools/mesh-kernel`): same files to the byte on five posed figures, three props and a whole scene
  - [x] depth export's nearest and farthest point (`tools/mesh-kernel`): same numbers to the bit from 12 camera angles
  - [x] clip packer (`tools/clip-pack`): all 2,446 clips read back identical
  - [x] packed clips published, and the app plays them
- [x] 8. baku: seven more heavy props (barrel and sundae kept as they were: one grew, one lost its shape)
- [x] 9. Stats video

## Numbers

| What | Before | After | How it was measured |
|---|---|---|---|
| OBJ export, mean vertex error | 21 cm | under 0.001 mm (worst vertex) | before: `female_teen_fit` as loaded; after: same figure, arm raised, against GPU skinning maths |
| OBJ export, 60,000 vertices | 48.6 ms | 54.6 ms | strobe, 12 pairs: 9% slower (3% to 16%), the cost of correct skinning |
| Opening the app, main-thread work | 202.7 ms | 191.0 ms | strobe, 18 pairs: 7% less (2% to 9%) |
| Doing nothing, main-thread work per second | 57.5 ms | 20.7 ms | strobe, 8 pairs: 65% less (61% to 69%), other programs were running |
| Whole clip library, compressed | 101.7 MB | 37.4 MB | gzipped JSON against packed files, lossless |
| Startup clip index | 2.59 MB | 0.71 MB | file size before compression |
| Known advisories in dev tools | 7 | 0 | npm audit |
| Linstock prop, file | 67.0 MB | 0.44 MB | simplified with baku, 2,187,264 to 16,000 triangles |
| Linstock prop, parse | 11.6 s | 6 ms | one run each in Node |
| Linstock prop, shape | | at most 0.26 mm off | 1,093 original vertices against the new surface |
| Seven heavy props, files | 5.0 MB | 3.0 MB | simplified with baku; edges within 0.08% of the originals |
| OBJ export in Blood, 60,000 vertices | 54.7 ms | 18.3 ms | strobe, 8 pairs: 66% less (64% to 69%), other programs were running; a first run was refused for the same reason |
| the same, once warmed up | 60.4 ms | 9.8 ms | median of 32 runs in Node; TypeScript doing the same steps takes 48.7 ms |
| OBJ export in Blood, whole scene | 403 ms | 43 ms | five figures and three props, one run in Node |
| Packing 98 clips, before gzip | 241 ms | 216 ms | median of 10 runs in Node, TypeScript against Blood |
| Depth range in Blood, 228,657 vertices | 37.0 ms | 8.9 ms | median of 32 runs in Node; TypeScript doing the same steps takes 16.0 ms |
| OBJ export error in the live app, one pose | 31 cm mean | matches the screen | Mannequin Male, "Adjusting gas mask pose", exported from commit 6b35c913 and from c386b118 |
