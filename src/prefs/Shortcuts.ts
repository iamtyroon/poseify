// Keyboard shortcuts, resolved as pure data so they can be unit tested without
// a DOM. `resolveShortcut` returns the action name, or null when the event
// should be left alone (text entry, browser-reserved chords, unknown keys).

export type ShortcutAction =
  | "undo"
  | "redo"
  | "delete"
  | "resetPose"
  | "gizmoTranslate"
  | "gizmoRotate"
  | "gizmoScale"
  | "duplicateObject"
  | "toggleHidden"
  | "toggleLock"
  | "switchPoseSides"
  | "resetJoint"
  | "toggleFavorites"
  | "openSettings"
  | "togglePlayback"
  | "frameScene"
  | "cancelAttach"
  | "help";

interface Chord {
  action: ShortcutAction;
  /** Lower-case key, as reported by KeyboardEvent.key. */
  key: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
}

const CHARTS: readonly Chord[] = [
  { action: "undo", key: "z", ctrl: true, shift: false },
  { action: "redo", key: "z", ctrl: true, shift: true },
  { action: "redo", key: "y", ctrl: true },
  { action: "delete", key: "delete" },
  { action: "delete", key: "backspace" },
  { action: "resetPose", key: "r" },
  // Phase 1 object gizmo. R and H are already reset-pose and frame-scene, so
  // the object equivalents are Shift+R and Shift+H. Modifier matching is exact
  // in resolveShortcut, so these never shadow the bare keys.
  { action: "gizmoTranslate", key: "g" },
  { action: "gizmoRotate", key: "r", shift: true },
  { action: "gizmoScale", key: "s" },
  { action: "duplicateObject", key: "d", shift: true },
  { action: "toggleHidden", key: "h", shift: true },
  { action: "toggleLock", key: "l" },
  // Switch Pose Sides is f/x on the reference library. F is already the favourites
  // filter here, so the flip binds to X and F stays put.
  { action: "switchPoseSides", key: "x" },
  { action: "resetJoint", key: "r", alt: true },
  { action: "toggleFavorites", key: "f" },
  { action: "openSettings", key: "," , ctrl: true },
  { action: "togglePlayback", key: " " },
  { action: "frameScene", key: "h" },
  // Escape backs out of attach mode before it deselects anything, so a
  // half-finished attach can be abandoned without losing the selection.
  { action: "cancelAttach", key: "escape" },
  { action: "help", key: "?" },
];

/** True when the event originated in a field the user is typing into. */
export function isTextEntry(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable === true;
}

export function resolveShortcut(event: KeyboardEvent): ShortcutAction | null {
  if (isTextEntry(event.target)) return null;
  // A modifier combination we do not map must not fall through to a bare-key
  // match, or Cmd+R would reframe the camera instead of reloading.
  const ctrl = event.ctrlKey || event.metaKey;
  const key = (event.key ?? "").toLowerCase();
  if (!key) return null;

  for (const chord of CHARTS) {
    if (chord.key !== key) continue;
    // Modifiers must match exactly. Testing "was shift required" rather than
    // "does shift match" makes plain Ctrl+Z shadow Ctrl+Shift+Z, because undo
    // is listed first.
    if (chord.ctrl === true && !ctrl) continue;
    if (chord.ctrl !== true && ctrl) continue;
    if ((chord.shift ?? false) !== event.shiftKey) continue;
    if ((chord.alt ?? false) !== event.altKey) continue;
    return chord.action;
  }
  return null;
}

export const SHORTCUT_GROUPS: readonly {
  title: string;
  rows: readonly { label: string; keys: readonly string[] }[];
}[] = [
  { title: "Pose", rows: [
    { label: "Reset pose", keys: ["R"] },
    { label: "Reset the selected joint", keys: ["Alt", "R"] },
    { label: "Swap left and right", keys: ["X"] },
    { label: "Play or pause the animation", keys: ["Space"] },
  ] },
  { title: "Selected object", rows: [
    { label: "Move", keys: ["G"] },
    { label: "Rotate", keys: ["Shift", "R"] },
    { label: "Scale", keys: ["S"] },
    { label: "Duplicate", keys: ["Shift", "D"] },
    { label: "Hide or show", keys: ["Shift", "H"] },
    { label: "Lock or unlock", keys: ["L"] },
    { label: "Delete", keys: ["Del"] },
  ] },
  { title: "Workspace", rows: [
    { label: "Undo", keys: ["Ctrl", "Z"] },
    { label: "Redo", keys: ["Ctrl", "Shift", "Z"] },
    { label: "Frame the scene", keys: ["H"] },
    { label: "Favourite figures only", keys: ["F"] },
    { label: "Close a panel, then deselect", keys: ["Esc"] },
    { label: "Settings", keys: ["Ctrl", ","] },
    { label: "This list", keys: ["?"] },
  ] },
];
