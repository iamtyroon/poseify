# Poseify × Anomaly: progress

One step at a time. Numbers here are measured, never estimated.

- [x] 1. Save the OBJ export and held-prop fixes
- [x] 2. tear: random action sequences over props, figures, undo and saved scenes
  - found: a prop added while an undo was still loading was lost (fixed)
  - found while fixing it: removing a figure while its swap was loading left a stray figure (fixed)
- [ ] 3. strobe: baselines, then the remaining fixes
  - [ ] held-prop gizmo
  - [ ] free graphics memory of removed figures
  - [ ] validate light and grid values in scene files
  - [ ] trim the clip list
  - [ ] update the dev tools with known advisories
- [ ] 4. Bloodshot: trial on Windows
- [ ] 5. baku: props from FBX to GLB (publishing needs the dataset owner's OK)
- [ ] 6. Export GLB, and a Bloodshot turntable template
- [ ] 7. Stats video

## Numbers

| What | Before | After | How it was measured |
|---|---|---|---|
| OBJ export, mean vertex error | 21 cm | under 0.001 mm (worst vertex) | before: `female_teen_fit` as loaded; after: same figure, arm raised, against GPU skinning maths |
| OBJ export, 59,478 vertices | 151 ms | 83 ms | one run each in Node; to be redone with strobe |
