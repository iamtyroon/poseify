// The library's own tags are mostly noise ("pose", "reference", "drawing"), so
// the filter chips look for a few useful words in each name and tag list.

const words = (...list: string[]): RegExp => new RegExp(`\\b(${list.join("|")})`, "i");

export const POSE_FILTERS: Record<string, RegExp> = {
  Standing: words("stand"),
  Sitting: words("sit", "seated", "kneel", "crouch"),
  Walking: words("walk"),
  Running: words("run(?!e)"),
  Jumping: words("jump", "leap", "fly"),
  Fighting: words("fight", "punch", "kick", "battle", "attack", "box(er|ing)"),
  Dancing: words("danc", "ballet"),
  Weapons: words("sword", "gun", "bow\\b", "katana", "archer", "rifle", "pistol"),
};

export const SCENE_FILTERS: Record<string, RegExp> = {
  Fighting: POSE_FILTERS.Fighting,
  Sitting: POSE_FILTERS.Sitting,
  Dancing: POSE_FILTERS.Dancing,
  Couples: words("couple", "kiss", "hug", "two"),
  Animals: words("horse", "dog", "wolf", "cat\\b", "bear\\b", "animal"),
};

export const MOTION_FILTERS: Record<string, RegExp> = {
  Walking: words("walk"),
  Running: words("run"),
  Steps: words("step", "turn", "shift"),
  "Fast moves": words("quick", "kick", "punch", "fighting"),
  "Falls and flips": words("fall", "flip", "down and up", "get up", "upside"),
  "Sitting and low": words("sit", "kneel", "crouch", "bend", "lying", "on all fours", "stand up"),
  Standing: words("standing", "gesture", "arms", "leg raised"),
  "Still poses": words("pose"),
};

/** The prop library's own families that artists look for most. */
export const PROP_FAMILIES = ["Furniture", "Weapons", "Guns", "Accessories", "Music", "Sport", "Kitchen"];

export const matchesWords = (text: string, filter: RegExp): boolean => filter.test(text);
