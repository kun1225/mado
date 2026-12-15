import type { Source } from '#/features/sources/source.type';

/** The sources still waiting for a keep or delete. */
export function listUnreviewedSources(sources: Source[]): Source[] {
  return sources.filter((source) => !source.reviewedAt);
}

// *** pickRandomSource ***
export function pickRandomSource(
  sources: Source[],
  random: () => number = Math.random,
): Source | undefined {
  return sources[Math.floor(random() * sources.length)];
}
