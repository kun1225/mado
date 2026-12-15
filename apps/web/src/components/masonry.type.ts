export type MasonrySlot = { column: number; top: number };

export type MasonryPlacement = {
  /** In the order of the heights. */
  slots: MasonrySlot[];
  height: number;
};

/** Where an item was, in px, so it can slide from there to its new slot. */
export type MasonryPoint = { left: number; top: number };

export type MasonryPlacer = {
  /** Call after items are added, removed or reordered. */
  update: () => void;
  destroy: () => void;
};
