// State shared by the toolbars, the dock and the two side panels: what is open,
// what is selected, and the short confirmations. App.vue provides one of these.

import { computed, inject, ref, type InjectionKey } from "vue";
import type { usePosing } from "../composables/usePosing";
import type { CatalogEntry } from "../models/ModelCatalog";
import { isHidden, isLocked } from "../scene/ObjectState";

export type LibraryTab = "figures" | "poses" | "hands" | "animations" | "props" | "scenes";
export type ToolPanel = "camera" | "light" | "export" | "groups" | "pins";
export type Posing = ReturnType<typeof usePosing>;

const TOAST_MS = 2600;
const UNDO_TOAST_MS = 6000;
const DEFAULT_FIGURE = "mannequin_male";
/** Below this both panels would leave too little room for the figure. */
const ONE_PANEL_WIDTH = 1100;

const RECENT_KEY = "poseify.recentModels";
const RECENT_LIMIT = 4;
function readRecent(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function createWorkspace(posing: Posing) {
  const library = ref<LibraryTab | null>(null);
  const tool = ref<ToolPanel | null>(null);
  /** The figures list replaces the selected figure instead of adding one. */
  const swapping = ref(false);

  function openLibrary(tab: LibraryTab, swap = false): void {
    const isOpen = library.value === tab && swapping.value === swap;
    library.value = isOpen ? null : tab;
    swapping.value = swap;
    if (library.value && innerWidth < ONE_PANEL_WIDTH) tool.value = null;
  }
  function openTool(name: ToolPanel): void {
    tool.value = tool.value === name ? null : name;
    if (tool.value && innerWidth < ONE_PANEL_WIDTH) library.value = null;
  }

  // ------------------------------------------------------------ messages
  const toast = ref<{ text: string; undo: boolean } | null>(null);
  let toastTimer: number | undefined;
  function showToast(text: string, undo = false): void {
    toast.value = { text, undo };
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toast.value = null), undo ? UNDO_TOAST_MS : TOAST_MS);
  }

  // ----------------------------------------------------------- selection
  const selected = computed(() => {
    const id = posing.selectedObjectId.value;
    const root = posing.selectableObjects().find((object) => object.id === id)?.root;
    if (!id || !root) return null;
    const model = posing.models.value.find((m) => m.instanceId === id);
    const prop = posing.props.value.find((p) => p.id === id);
    return {
      id,
      name: model?.config.name ?? prop?.config.name ?? "Object",
      modelId: model?.config.id ?? null,
      hidden: isHidden(root),
      locked: isLocked(root),
      attached: !!prop?.attach,
    };
  });
  const isEmpty = computed(
    () => !posing.models.value.length && !posing.props.value.length && !posing.imagePlanes.value.length,
  );

  // ------------------------------------------------------------- figures
  const recentModelIds = ref(readRecent());
  function rememberRecent(id: string): void {
    recentModelIds.value = [id, ...recentModelIds.value.filter((other) => other !== id)].slice(0, RECENT_LIMIT);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(recentModelIds.value));
    } catch {
      // Storage unavailable: recents still work for this session.
    }
  }

  async function addFigure(config: CatalogEntry): Promise<boolean> {
    posing.error.value = null;
    const swap = swapping.value && !!selected.value?.modelId;
    try {
      const posed = await (swap ? posing.swapSelectedModel(config) : posing.attachModel(config));
      posing.setActive(posed.instanceId);
      posing.selectObject(posed.instanceId);
      if (!swap) posing.frameScene();
      if (!config.path?.startsWith("blob:")) rememberRecent(config.id);
      showToast(swap ? `Swapped to ${config.name}` : `Added ${config.name}`);
      return true;
    } catch (err) {
      posing.error.value = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  /** Poses need a figure: use the one there is, or add the mannequin. */
  async function ensureFigure(): Promise<boolean> {
    if (posing.activeModelId.value) return true;
    const first = posing.models.value[0];
    if (first) {
      posing.setActive(first.instanceId);
      posing.selectObject(first.instanceId);
      return true;
    }
    const config = posing.catalog.find((m) => m.id === DEFAULT_FIGURE) ?? posing.catalog[0];
    return config ? addFigure(config) : false;
  }

  return {
    library, tool, swapping, openLibrary, openTool,
    toast, showToast,
    selected, isEmpty,
    recentModelIds, addFigure, ensureFigure,
  };
}

export type Workspace = ReturnType<typeof createWorkspace>;
export const POSING: InjectionKey<Posing> = Symbol("posing");
export const WORKSPACE: InjectionKey<Workspace> = Symbol("workspace");

/** The posing engine and workspace provided by App.vue. */
export function useWorkspace(): { posing: Posing; workspace: Workspace } {
  const posing = inject(POSING);
  const workspace = inject(WORKSPACE);
  if (!posing || !workspace) throw new Error("useWorkspace needs App.vue as an ancestor.");
  return { posing, workspace };
}
