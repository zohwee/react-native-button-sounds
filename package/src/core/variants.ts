import type { SoundVariant } from './types';
import { sampleOne } from '../utils';

type SpriteMap = Record<string, [number, number]>;

const trailingNumber = (id: string): number =>
  Number(/\d+$/.exec(id)?.[0] ?? 0);

// The sprite sample ids for a given variant, ordered by their trailing number (down1, down2, … for a press; up1, up2, … for a release).
export function getVariantIds(
  spriteMap: SpriteMap,
  variant: SoundVariant,
): Array<string> {
  const prefix = variant === 'press' ? 'down' : 'up';
  return Object.keys(spriteMap)
    .filter((id) => id.startsWith(prefix))
    .sort((a, b) => trailingNumber(a) - trailingNumber(b));
}

// Choose which sample id to play. Random by default; pass sampleIndex to pick a specific one (0-based, wraps around). Returns undefined if the sound has no samples for the variant.
export function pickSampleId(
  spriteMap: SpriteMap,
  variant: SoundVariant,
  sampleIndex?: number,
): string | undefined {
  const ids = getVariantIds(spriteMap, variant);
  if (ids.length === 0) return undefined;

  if (typeof sampleIndex === 'number') {
    // Wrap so any integer maps to a valid sample.
    const wrapped = ((sampleIndex % ids.length) + ids.length) % ids.length;
    return ids[wrapped];
  }

  return sampleOne(ids);
}

// Pick an index into a clip array. When sampleIndex is provided it wraps around deterministically;
// otherwise chooses uniformly at random while avoiding `excludeIndex` when multiple options exist.
export function resolveSampleIndex(
  length: number,
  sampleIndex?: number,
  excludeIndex?: number,
): number {
  if (length <= 0) return -1;

  if (typeof sampleIndex === 'number' && Number.isFinite(sampleIndex)) {
    const intIndex = Math.trunc(sampleIndex);
    return ((intIndex % length) + length) % length;
  }

  if (length === 1) return 0;

  if (
    typeof excludeIndex === 'number' &&
    excludeIndex >= 0 &&
    excludeIndex < length
  ) {
    const offset = Math.floor(Math.random() * (length - 1));
    return offset >= excludeIndex ? offset + 1 : offset;
  }

  return Math.floor(Math.random() * length);
}
