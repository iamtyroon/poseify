// Picker thumbnails: small WebP files in public/thumbs/<kind>/, written by
// tools/build-thumbs.ts (and tools/render-model-thumbs.ts for models). Each
// keeps its source image's base name, so the indexes need no rewriting.

import { site } from "./assets.ts";

export type ThumbKind = "models" | "poses" | "hand-poses" | "scenes" | "props" | "animations";

const baseName = (source: string): string =>
  source.split("/").pop()!.replace(/\.(png|gif|webp|jpe?g)$/i, "");

/** Path under public/thumbs/ for a source image (any folder prefix is dropped). */
export const thumbTarget = (kind: ThumbKind, source: string): string =>
  `${kind}/${baseName(source)}.webp`;

/** Site URL of a picker thumbnail. */
export const thumbUrl = (kind: ThumbKind, source: string): string =>
  site(`thumbs/${kind}/${encodeURIComponent(baseName(source))}.webp`);
