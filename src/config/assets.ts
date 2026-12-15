// One place that decides where assets come from.
//
// Picked asset data (models, poses, scenes, props, clips) streams from the
// Hugging Face dataset at a pinned commit, so a code commit always loads the
// same files. The picker layer (indexes and WebP thumbnails in public/catalog
// and public/thumbs) ships with the app and is served from the site itself.

export const ASSET_DATASET = "Tesfaalem/poseify-assets";
export const ASSET_REVISION = "c82723b32da05702b8ff476c36f8d51d86854e29";
const DEFAULT_BASE = `https://huggingface.co/datasets/${ASSET_DATASET}/resolve/${ASSET_REVISION}`;

/** "" = serve data from this checkout's public/ folder (offline / asset authoring). */
const ASSET_BASE: string = import.meta.env?.VITE_ASSET_BASE ?? DEFAULT_BASE;
/** Where the app is served from: "/" in dev, "/poseify/" on GitHub Pages. */
const SITE_BASE: string = import.meta.env?.BASE_URL ?? "/";

export function joinBase(base: string, path: string): string {
  return `${base.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
}

/** URL of a data file in the asset dataset, e.g. asset("reference/library/x.fbx"). */
export const asset = (path: string): string => joinBase(ASSET_BASE, path);

/** URL of a file served with the app, e.g. site("thumbs/poses/x.webp"). */
export const site = (path: string): string => joinBase(SITE_BASE, path);
