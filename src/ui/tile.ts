export interface Tile {
  id: string;
  name: string;
  thumb?: string | null;
  /** The thumbnail is still being drawn. */
  pending?: boolean;
  /** Being added right now. */
  busy?: boolean;
  badge?: string;
}
