// Theme tokens, so a label with no colors yet still fits light and dark.
export const TAG_CANVAS_NEUTRAL_GRADIENT =
  'linear-gradient(135deg, var(--color-muted), var(--color-border))';

const MAX_STOPS = 4;

/**
 * A label's gradient from the palettes of its sources.
 * Each source's main color comes first, so a few sources all show up before
 * one source's minor colors do.
 */
export function toLabelGradient(palettes: string[][]): string {
  const colors = pickColors(palettes);
  if (colors.length === 0) return TAG_CANVAS_NEUTRAL_GRADIENT;

  const stops = colors.length === 1 ? [colors[0], colors[0]] : colors;
  return `linear-gradient(135deg, ${stops.join(', ')})`;
}

// *** pickColors ***
function pickColors(palettes: string[][]): string[] {
  const depth = Math.max(0, ...palettes.map((palette) => palette.length));
  const roundRobin = Array.from({ length: depth }, (_, rank) =>
    palettes.flatMap((palette) => palette.slice(rank, rank + 1)),
  ).flat();

  return [...new Set(roundRobin)].slice(0, MAX_STOPS);
}
