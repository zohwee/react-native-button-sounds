import {
  constants,
  copyFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  type Stats,
} from 'node:fs';
import { join } from 'node:path';

export interface CopySoundPacksResult {
  packCount: number;
  clipCount: number;
}

interface PlannedSoundCopy {
  soundAssetsDir: string;
  soundDestDir: string;
  clips: Array<string>;
}

function isNotFoundError(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string' &&
    error.code === 'ENOENT'
  );
}

function statIfExists(targetPath: string): Stats | null {
  try {
    return lstatSync(targetPath);
  } catch (error: unknown) {
    if (isNotFoundError(error)) return null;
    throw error;
  }
}

function createCollisionError(
  message: string,
  targetPath: string,
): NodeJS.ErrnoException {
  const error: NodeJS.ErrnoException = new Error(message);
  error.code = 'EEXIST';
  error.path = targetPath;
  return error;
}

/**
 * Copy regular `.m4a` clip folders from `assetsDir` into `destDir` without
 * overwriting existing destination clips, directories, or symlinks.
 */
export function copySoundPacks(
  assetsDir: string,
  destDir: string,
  selectedNames: ReadonlyArray<string>,
): CopySoundPacksResult {
  const plan: Array<PlannedSoundCopy> = [];

  // Phase 1: Validate all requested source directories and `.m4a` clips first.
  for (const name of selectedNames) {
    const soundAssetsDir = join(assetsDir, name);
    const sourceStats = statIfExists(soundAssetsDir);
    if (!sourceStats) {
      throw new Error(
        `Missing packaged assets for "${name}" at ${soundAssetsDir}.`,
      );
    }
    if (!sourceStats.isDirectory()) {
      throw new Error(
        `Packaged assets for "${name}" at ${soundAssetsDir} is not a regular directory.`,
      );
    }

    const clips = readdirSync(soundAssetsDir, { withFileTypes: true })
      .filter(
        (entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.m4a'),
      )
      .map((entry) => entry.name)
      .sort();
    if (clips.length === 0) {
      throw new Error(
        `No .m4a clips found for "${name}" in ${soundAssetsDir}.`,
      );
    }

    plan.push({
      soundAssetsDir,
      soundDestDir: join(destDir, name),
      clips,
    });
  }

  // Phase 2: Pre-check all destination paths (including symlinks via lstatSync)
  // before writing so a collision never leaves partial copies behind.
  for (const { soundDestDir, clips } of plan) {
    const destDirStats = statIfExists(soundDestDir);
    if (destDirStats) {
      if (!destDirStats.isDirectory()) {
        throw createCollisionError(
          `Refusing to overwrite existing path: ${soundDestDir}`,
          soundDestDir,
        );
      }
      for (const clip of clips) {
        const destPath = join(soundDestDir, clip);
        if (statIfExists(destPath)) {
          throw createCollisionError(
            `Refusing to overwrite existing file: ${destPath}`,
            destPath,
          );
        }
      }
    }
  }

  // Phase 3: Create destination directories and copy each clip exclusively.
  let clipCount = 0;
  for (const { soundAssetsDir, soundDestDir, clips } of plan) {
    mkdirSync(soundDestDir, { recursive: true });
    for (const clip of clips) {
      copyFileSync(
        join(soundAssetsDir, clip),
        join(soundDestDir, clip),
        constants.COPYFILE_EXCL,
      );
      clipCount += 1;
    }
  }

  return { packCount: plan.length, clipCount };
}
