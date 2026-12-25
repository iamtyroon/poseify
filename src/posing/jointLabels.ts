// Everyday names for the rig's joints. A bone starts at the joint it turns
// about, so "ForeArm" is the elbow and "Leg" is the knee.

const SIDED: Readonly<Record<string, string>> = {
  Shoulder: "collarbone",
  Arm: "shoulder",
  ForeArm: "elbow",
  Hand: "wrist",
  UpLeg: "hip",
  Leg: "knee",
  Foot: "ankle",
  ToeBase: "toes",
};
const CENTRE: Readonly<Record<string, string>> = {
  Hips: "Pelvis",
  Spine: "Lower back",
  Spine1: "Mid back",
  Spine2: "Chest",
  Neck: "Neck",
  Head: "Head",
};

/** "LeftForeArm" -> "Left elbow". Unknown bones keep their rig name. */
export function jointLabel(bone: string): string {
  const [, side, part] = /^(Left|Right)(.+)$/.exec(bone) ?? [];
  if (!side) return CENTRE[bone] ?? bone;
  const finger = /^Hand(Thumb|Index|Middle|Ring|Pinky)(\d)$/.exec(part);
  if (finger) return `${side} ${finger[1].toLowerCase()} ${finger[1] === "Thumb" ? "" : "finger "}${finger[2]}`;
  return SIDED[part] ? `${side} ${SIDED[part]}` : bone;
}
