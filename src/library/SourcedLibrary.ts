import { poseFromJson, type Pose } from "../pose/Pose";
import type { HandPose } from "../pose/HandPose";
import { HAND_BONES } from "../rig/RigContract";
import { parseScene, type SceneState } from "../scene/Scene";

export function readSourcedLibrary(files: Record<string, string>) {
  const poses: Pose[] = [];
  const hands: HandPose[] = [];
  const scenes: SceneState[] = [];

  for (const [path, text] of Object.entries(files)) {
    if (path.endsWith(".scene.json")) {
      const scene = parseScene(text);
      if (scene && !scenes.some((entry) => entry.name === scene.name)) scenes.push(scene);
      continue;
    }

    const pose = poseFromJson(text);
    if (!pose || !pose.name.trim() || !pose.id.trim()) continue;
    if (path.endsWith(".pose.json")) {
      if (!poses.some((entry) => entry.id === pose.id)) poses.push({ ...pose, source: "imported" });
    } else if (path.endsWith(".hand.json")) {
      const { side } = JSON.parse(text);
      if (side !== "Left" && side !== "Right") continue;
      if (!Object.keys(pose.bones).every((bone) => HAND_BONES.includes(bone) && bone.startsWith(side))) continue;
      if (!hands.some((entry) => entry.id === pose.id)) hands.push({ ...pose, side });
    }
  }
  return { poses, hands, scenes };
}

export const sourcedLibrary = readSourcedLibrary(
  import.meta.glob<string>("../local-library/*.{pose,hand,scene}.json", {
    eager: true, query: "?raw", import: "default",
  }),
);
