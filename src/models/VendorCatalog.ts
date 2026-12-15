// Bundled original the reference library model catalog. See ATTRIBUTION.md.

import { DEFAULT_LOAD_CONFIG, type ModelLoadConfig } from "./ModelLoadConfig";
import { asset } from "../config/assets";

export const VENDOR_BASE = asset("reference/library");

type Gizmo = Partial<
  Pick<ModelLoadConfig, "boneSize" | "handBoneSize" | "hipBoneSize">
>;

export interface VendorEntry extends ModelLoadConfig {
  file: string;
}

function vendor(
  id: string,
  name: string,
  file: string,
  family: string,
  tags: readonly string[],
  extra: Gizmo & { exportable?: boolean } = {},
): VendorEntry {
  return {
    ...DEFAULT_LOAD_CONFIG,
    id,
    name,
    family,
    tags,
    path: `${VENDOR_BASE}/${file}`,
    file,
    exportable: true,
    ...extra,
  };
}

// Gizmo tuning is what makes posing "feel" different on a chibi vs a brute.
// Bigger models get proportionally smaller handles so joints stay clickable.
const CHIBI_GIZMO: Gizmo = {
  boneSize: 2.6,
  handBoneSize: 0.8,
  hipBoneSize: 4.5,
};
const BIG_GIZMO: Gizmo = { boneSize: 4, handBoneSize: 1, hipBoneSize: 6 };
const ANIME_GIZMO: Gizmo = { boneSize: 3, handBoneSize: 0.8, hipBoneSize: 5 };
const BRUTE_GIZMO: Gizmo = { boneSize: 4, handBoneSize: 1, hipBoneSize: 6 };

/**
 * Every FBX model Poseify ships from the vendor set.
 *
 * `exportable` follows the CSV's own `exportable` column: figures that carry a
 * usable humanoid contract are exported to OBJ, and creatures that do not
 * (mermaids, werewolf, horse) are not.
 */
export const VENDOR_CATALOG: readonly VendorEntry[] = [
  // --- Realistic human ---------------------------------------------------
  vendor(
    "mannequin_male",
    "Mannequin Male",
    "male_mannequin_OP_IK.fbx",
    "human",
    ["male", "mannequin", "neutral"],
  ),
  vendor(
    "realistic_woman",
    "Realistic Woman",
    "realistic_woman_OP_IK.fbx",
    "human",
    ["female", "realistic", "adult"],
  ),
  vendor(
    "realistic_muscular_male",
    "Realistic Muscular Male",
    "realistic_muscular_male_OP_IK.fbx",
    "human",
    ["male", "muscular", "realistic", "adult"],
    BRUTE_GIZMO,
  ),
  vendor("stocky_male", "Stocky Male", "male_stocky_OP_IK.fbx", "human", [
    "male",
    "stocky",
    "adult",
  ]),
  vendor("stocky_female", "Stocky Female", "female_stocky_OP_IK.fbx", "human", [
    "female",
    "stocky",
    "adult",
  ]),
  vendor("muscular_female", "Muscular Female", "female_musculer_OP_IK.fbx", "human", [
    "female",
    "muscular",
    "adult",
  ]),
  vendor("skinny_male", "Skinny Male", "male_skinny_OP_IK.fbx", "human", [
    "male",
    "skinny",
    "adult",
  ]),
  vendor("skinny_female", "Skinny Female", "female_skinny_OP_IK.fbx", "human", [
    "female",
    "skinny",
    "adult",
  ]),
  vendor("brute_male", "Brute Male", "male_brute_OP_IK.fbx", "human", [
    "male",
    "brute",
    "big",
  ]),
  vendor("teen_male", "Teen Fit Male", "male_teen_fit_OP_IK.fbx", "human", [
    "male",
    "teen",
  ]),
  vendor("teen_female", "Teen Fit Female", "female_teen_fit_OP_IK.fbx", "human", [
    "female",
    "teen",
  ]),
  vendor("male_young_teen", "Male Young Teen", "male_age_10_OP_IK.fbx", "human", [
    "male",
    "child",
    "young",
  ]),

  // --- Anime / stylized --------------------------------------------------
  vendor(
    "anime_female",
    "Anime Female",
    "anime_female_OP_IK.fbx",
    "stylized",
    ["female", "anime"],
    ANIME_GIZMO,
  ),
  vendor(
    "anime_basic_male",
    "Anime Basic Male",
    "anime_basic_male_OP_IK.fbx",
    "stylized",
    ["male", "anime"],
    ANIME_GIZMO,
  ),
  vendor(
    "anime_basic_female",
    "Anime Basic Female",
    "anime_basic_female_OP_IK.fbx",
    "stylized",
    ["female", "anime"],
    ANIME_GIZMO,
  ),
  vendor(
    "anime_curvy_female",
    "Anime Curvy Female",
    "anime_big_breast_OP_IK.fbx",
    "stylized",
    ["female", "anime"],
    ANIME_GIZMO,
  ),
  vendor(
    "anime_tall_curvy_female",
    "Anime Tall Curvy Female",
    "anime_tall_busty_female_OP_IK.fbx",
    "stylized",
    ["female", "anime", "tall"],
    ANIME_GIZMO,
  ),
  vendor(
    "anime_tall_male",
    "Anime Tall Male",
    "anime_tall_male_OP_IK.fbx",
    "stylized",
    ["male", "anime", "tall"],
    ANIME_GIZMO,
  ),
  vendor(
    "anime_child_girl",
    "Anime Child Girl",
    "anime_child_girl_OP_IK.fbx",
    "stylized",
    ["female", "anime", "child"],
    CHIBI_GIZMO,
  ),
  vendor(
    "anime_child_boy",
    "Anime Child Boy",
    "anime_child_boy_OP_IK.fbx",
    "stylized",
    ["male", "anime", "child"],
    CHIBI_GIZMO,
  ),
  vendor(
    "chibi_male",
    "Chibi Male",
    "chibi_male_OP_IK.fbx",
    "stylized",
    ["male", "chibi", "cute"],
    CHIBI_GIZMO,
  ),

  // --- Bots / skeletons --------------------------------------------------
  vendor("bot_y", "Bot Male", "new_Y_bot_OP_IK.fbx", "bot", ["bot", "male"], BIG_GIZMO),
  vendor("bot_x", "Bot Female", "new_X_bot_OP_IK.fbx", "bot", ["bot", "female"], BIG_GIZMO),
  vendor(
    "bot_y_fixed",
    "Bot Male (Fixed)",
    "y_bot_fixed_OP_IK.fbx",
    "bot",
    ["bot", "male"],
    BIG_GIZMO,
  ),
  vendor(
    "bot_x_fixed",
    "Bot Female (Fixed)",
    "x_bot_fixed_OP_IK.fbx",
    "bot",
    ["bot", "female"],
    BIG_GIZMO,
  ),
  vendor("mixamo_ybot", "Mixamo Y Bot", "ybot_opt.fbx", "bot", ["bot"], BIG_GIZMO),
  vendor("mixamo_xbot", "Mixamo X Bot", "xbot_opt.fbx", "bot", ["bot"], BIG_GIZMO),
  vendor(
    "skeleton",
    "Skeleton",
    "skeleton_OP_IK.fbx",
    "skeleton",
    ["skeleton", "rig"],
  ),

  // --- Creatures / animals (not humanoid) -------------------------------
  vendor(
    "zombie_alien",
    "Zombie / Alien",
    "zombie_alien_OP_IK.fbx",
    "creature",
    ["zombie", "alien", "scifi"],
  ),
  vendor(
    "werewolf",
    "Werewolf",
    "werewolf_IK.fbx",
    "creature",
    ["werewolf", "fantasy"],
    { exportable: false },
  ),
  vendor(
    "female_mermaid",
    "Female Mermaid",
    "female_mermaid_IK.fbx",
    "creature",
    ["mermaid", "fantasy", "female"],
    { exportable: false },
  ),
  vendor(
    "male_mermaid",
    "Male Mermaid",
    "male_mermaid_IK.fbx",
    "creature",
    ["mermaid", "fantasy", "male"],
    { exportable: false },
  ),
  vendor(
    "horse",
    "Horse",
    "horse.fbx",
    "animal",
    ["horse", "quadruped"],
    { exportable: false },
  ),

  // --- Added with the rest of the reference library ----------------------
  vendor("realistic_muscular_male_face", "Realistic Muscular Male with Face", "realistic_muscular_male_face_OP_Y_IK.fbx", "human", ["male", "muscular", "adult"]),
  vendor("stylized_fit_male", "Stylized Fit Male", "realistic_muscular_fit_male_OP_Y_IK.fbx", "stylized", ["male", "fit"]),
  vendor("cartoon_male_1", "Cartoon Male 1", "Cartoon_Male_1_OP_Y_IK.fbx", "stylized", ["cartoon", "male"], ANIME_GIZMO),
  vendor("cartoon_male_2", "Cartoon Male 2", "Cartoon_Male_2_OP_Y_IK.fbx", "stylized", ["cartoon", "male"], ANIME_GIZMO),
  vendor("cartoon_male_3", "Cartoon Male 3", "Cartoon_Male_3_OP_Y_IK.fbx", "stylized", ["cartoon", "male"], ANIME_GIZMO),
  vendor("cartoon_male_4", "Cartoon Male 4", "Cartoon_Male_4_OP_Y_IK.fbx", "stylized", ["cartoon", "male"], ANIME_GIZMO),
  vendor("cartoon_female_1", "Cartoon Female 1", "Cartoon_Female_1_OP_Y_IK.fbx", "stylized", ["cartoon", "female"], ANIME_GIZMO),
  vendor("cartoon_female_2", "Cartoon Female 2", "Cartoon_Female_2_OP_Y_IK.fbx", "stylized", ["cartoon", "female"], ANIME_GIZMO),
  vendor("cartoon_female_4", "Cartoon Female 4", "Cartoon_Female_4_OP_Y_IK.fbx", "stylized", ["cartoon", "female"], ANIME_GIZMO),
  vendor("male_mannequin_frame", "Male Mannequin Frame", "manneuin_frame_OP_Y_IK.fbx", "bot", ["mannequin", "male"], BIG_GIZMO),
  vendor("female_mannequin_frame", "Female Mannequin Frame", "Female_Mannequin_Frame_v1_OP_Y_IK.fbx", "bot", ["mannequin", "female"], BIG_GIZMO),
  vendor("female_mannequin_frame_curvy", "Female Mannequin Frame Curvy", "Female_Mannequin_Frame_v2_OP_Y_IK.fbx", "bot", ["mannequin", "female"], BIG_GIZMO),
  vendor("womannequin", "Womannequin", "womannequin_OP_Y_IK.fbx", "bot", ["mannequin", "female"], BIG_GIZMO),
  vendor("blocky_bot", "Blocky Bot", "blocky_bot_OP_Y_IK.fbx", "bot", ["bot"], BIG_GIZMO),
  vendor("stick_bot", "Stick Bot", "stick_bot_OP_Y_IK.fbx", "bot", ["bot"], BIG_GIZMO),
  vendor("square_stick_bot", "Square Stick Bot", "square_stick_bot_OP_Y_IK.fbx", "bot", ["bot"], BIG_GIZMO),
  vendor("brute_bot_male", "Brute Bot Male", "y_bot_brute_OP_Y_IK.fbx", "bot", ["bot", "male", "brute"], BRUTE_GIZMO),
  vendor("male_simplified_skeleton", "Male Simplified Skeleton", "Male_Simplified_Skeleton_OP_Y_IK.fbx", "skeleton", ["skeleton", "male"]),
  vendor("female_simplified_skeleton", "Female Simplified Skeleton", "Female_Simplified_Skeleton_OP_Y_IK.fbx", "skeleton", ["skeleton", "female"]),
  vendor("wolf", "Wolf", "wolf.fbx", "animal", ["wolf", "quadruped"], { exportable: false }),
  vendor("bear", "Bear", "Bear_OP_Y.fbx", "animal", ["bear", "quadruped"], { exportable: false }),
  vendor("bonnet_macaque", "Bonnet Macaque", "Bonnet_Macaque_OP_Y.fbx", "animal", ["monkey", "macaque"], { exportable: false }),
  vendor("bull", "Bull", "Bull_OP_Y.fbx", "animal", ["bull", "quadruped"], { exportable: false }),
  vendor("cat", "Cat", "Cat_OP_Y.fbx", "animal", ["cat", "quadruped"], { exportable: false }),
  vendor("cow", "Cow", "Cow_OP_Y.fbx", "animal", ["cow", "quadruped"], { exportable: false }),
  vendor("deer", "Deer", "Deer_OP_Y.fbx", "animal", ["deer", "quadruped"], { exportable: false }),
  vendor("kangaroo", "Kangaroo", "Kangaroo_OP_Y.fbx", "animal", ["kangaroo"], { exportable: false }),
];

/**
 * The `_OP_Y_IK` builds of catalogue characters that the premade scenes were
 * authored on (scene model ids 38-62). Same characters as their `_OP_IK`
 * catalogue entries, so they are not listed in the model picker; scenes load
 * them by id (`<base id>_y`).
 */
const SCENE_VARIANT_BASES = [
  "mannequin_male", "anime_female", "realistic_muscular_male", "teen_female", "teen_male",
  "brute_male", "muscular_female", "stocky_female", "stocky_male", "skinny_female",
  "realistic_woman", "skinny_male", "anime_child_girl", "anime_child_boy", "male_young_teen",
  "anime_curvy_female", "anime_basic_male", "anime_basic_female", "anime_tall_curvy_female",
  "anime_tall_male", "skeleton", "bot_y_fixed", "bot_x_fixed", "chibi_male", "zombie_alien",
];
export const SCENE_MODEL_VARIANTS: readonly VendorEntry[] = SCENE_VARIANT_BASES.map((id) => {
  const base = VENDOR_CATALOG.find((m) => m.id === id);
  if (!base) throw new Error(`Unknown scene variant base: ${id}`);
  const file = base.file.replace(/_OP_IK\.fbx$/, "_OP_Y_IK.fbx");
  return { ...base, id: `${id}_y`, file, path: `${VENDOR_BASE}/${file}` };
});

export function findVendorModel(id: string): VendorEntry | undefined {
  return VENDOR_CATALOG.find((m) => m.id === id);
}
