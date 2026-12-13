# Poseify: project status

Poseify is a standalone, browser-based 3D pose reference editor. The source repository does not come with a model pack. The model picker reads the rigged FBX and GLB files you add locally; a fresh checkout starts with an empty picker. See [local setup](README.md#use-your-own-figures).

## Development status

- The editor supports posing, scene composition, camera and lighting controls, and reference exports. Support for a particular rig depends on its bones and format.
- The default install does not fetch a third-party 3D model library. The development folder is excluded from Git and release builds guard against accidentally packaging local models.
- An Android build is a contribution proposal, not a shipped release. Start with a debug build that bundles no unverified assets.

[Attribution](ATTRIBUTION.md) distinguishes the application code from assets supplied by individual users. Older research and implementation notes are not instructions for the current build.
