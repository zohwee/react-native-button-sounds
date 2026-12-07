import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SOUND_NAMES, SPRITE_DATA } from '../src/core/sprite-data';
import { getVariantIds } from '../src/core/variants';

const packageDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = join(packageDir, 'assets');
const distSoundsDir = join(packageDir, 'dist', 'sounds');

describe('packaged m4a clips and generated sound modules', () => {
  it('ships valid sliced .m4a clips for every sample of all 55 sounds', () => {
    expect(SOUND_NAMES).toHaveLength(55);

    let totalClips = 0;

    for (const name of SOUND_NAMES) {
      const soundDir = join(assetsDir, name);
      expect(existsSync(soundDir)).toBe(true);

      const spriteMap = SPRITE_DATA[name];
      const expectedIds = [
        ...getVariantIds(spriteMap, 'press'),
        ...getVariantIds(spriteMap, 'release'),
      ];
      expect(expectedIds.length).toBeGreaterThanOrEqual(8);

      for (const id of expectedIds) {
        const clipPath = join(soundDir, `${id}.m4a`);
        expect(existsSync(clipPath)).toBe(true);
        const size = statSync(clipPath).size;
        expect(size).toBeGreaterThan(256);

        // ISO BMFF (.m4a) header starts with box size followed by "ftyp".
        const header = readFileSync(clipPath).subarray(4, 8).toString('ascii');
        expect(header).toBe('ftyp');
        totalClips += 1;
      }
    }

    expect(totalClips).toBe(652);
  });

  it('contains no leftover .mp3 files in package/assets', () => {
    const entries = readdirSync(assetsDir, { recursive: true });
    const mp3s = entries.filter(
      (entry) =>
        typeof entry === 'string' && entry.toLowerCase().endsWith('.mp3'),
    );
    expect(mp3s).toEqual([]);
  });

  it('generates per-sound CJS, ESM, and declaration modules in dist/sounds', () => {
    expect(existsSync(join(distSoundsDir, 'index.cjs'))).toBe(true);
    expect(existsSync(join(distSoundsDir, 'index.mjs'))).toBe(true);
    expect(existsSync(join(distSoundsDir, 'index.d.cts'))).toBe(true);
    expect(existsSync(join(distSoundsDir, 'index.d.mts'))).toBe(true);

    for (const name of SOUND_NAMES) {
      const cjsPath = join(distSoundsDir, `${name}.cjs`);
      const mjsPath = join(distSoundsDir, `${name}.mjs`);
      const dCtsPath = join(distSoundsDir, `${name}.d.cts`);
      const dMtsPath = join(distSoundsDir, `${name}.d.mts`);

      expect(existsSync(cjsPath)).toBe(true);
      expect(existsSync(mjsPath)).toBe(true);
      expect(existsSync(dCtsPath)).toBe(true);
      expect(existsSync(dMtsPath)).toBe(true);

      const cjsSource = readFileSync(cjsPath, 'utf8');
      const spriteMap = SPRITE_DATA[name];
      const expectedIds = [
        ...getVariantIds(spriteMap, 'press'),
        ...getVariantIds(spriteMap, 'release'),
      ];
      for (const id of expectedIds) {
        expect(cjsSource).toContain(
          `require('../../assets/${name}/${id}.m4a')`,
        );
      }
    }
  });
});
