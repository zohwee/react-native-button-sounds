import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { copySoundPacks } from '../src/cli-copy';

const packageDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = join(packageDir, 'dist', 'cli.mjs');

describe('react-native-button-sounds CLI', () => {
  const tempDirs: Array<string> = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('copies requested sound packs as .m4a clip directories', () => {
    const outDir = mkdtempSync(join(tmpdir(), 'rnbs-cli-'));
    tempDirs.push(outDir);

    const stdout = execFileSync('node', [cliPath, 'copy', outDir, 'uhk-soft'], {
      encoding: 'utf8',
    });

    expect(stdout).toContain('Copied 1 sound pack(s) (12 clip(s))');
    const soundDir = join(outDir, 'uhk-soft');
    expect(existsSync(soundDir)).toBe(true);
    const clips = readdirSync(soundDir).sort();
    expect(clips).toHaveLength(12);
    expect(clips[0]).toBe('down1.m4a');
    expect(clips).toContain('up6.m4a');
  });

  it('fails with non-zero exit code on unknown sound names', () => {
    const outDir = mkdtempSync(join(tmpdir(), 'rnbs-cli-bad-'));
    tempDirs.push(outDir);

    expect(() =>
      execFileSync('node', [cliPath, 'copy', outDir, 'does-not-exist'], {
        encoding: 'utf8',
        stdio: 'pipe',
      }),
    ).toThrow(/Unknown sound name\(s\): does-not-exist/);
  });

  it('fails on unknown command or missing target directory', () => {
    expect(() =>
      execFileSync('node', [cliPath, 'nope'], {
        encoding: 'utf8',
        stdio: 'pipe',
      }),
    ).toThrow(/Unknown command: nope/);

    expect(() =>
      execFileSync('node', [cliPath, 'copy'], {
        encoding: 'utf8',
        stdio: 'pipe',
      }),
    ).toThrow(/Missing target directory/);
  });

  it('refuses to overwrite existing clips when copying twice via the CLI', () => {
    const outDir = mkdtempSync(join(tmpdir(), 'rnbs-cli-repeat-'));
    tempDirs.push(outDir);

    execFileSync('node', [cliPath, 'copy', outDir, 'uhk-soft'], {
      encoding: 'utf8',
    });

    const clipPath = join(outDir, 'uhk-soft', 'down1.m4a');
    const originalBytes = readFileSync(clipPath);

    let failed: unknown;
    try {
      execFileSync('node', [cliPath, 'copy', outDir, 'uhk-soft'], {
        stdio: 'pipe',
      });
    } catch (error: unknown) {
      failed = error;
    }

    expect(failed).toMatchObject({
      status: 1,
    });
    const stderr =
      failed && typeof failed === 'object' && 'stderr' in failed
        ? String(failed.stderr)
        : '';
    expect(stderr).toMatch(/existing file/i);
    expect(readFileSync(clipPath)).toEqual(originalBytes);
  });
});

function expectCollision(run: () => void): void {
  try {
    run();
    expect.unreachable('Expected EEXIST collision error');
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ code: 'EEXIST' });
  }
}

describe('copySoundPacks', () => {
  const tempDirs: Array<string> = [];

  function makeTempDir(prefix: string): string {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('copies only regular .m4a files and ignores symlinks, directories, and other files', () => {
    const root = makeTempDir('rnbs-copy-filter-');
    const assetsDir = join(root, 'assets');
    const externalDir = join(root, 'external');
    const destDir = join(root, 'dest');

    const packDir = join(assetsDir, 'uhk-soft');
    mkdirSync(packDir, { recursive: true });
    mkdirSync(externalDir);

    writeFileSync(join(packDir, 'down1.m4a'), 'down1-audio');
    writeFileSync(join(packDir, 'UP1.M4A'), 'up1-audio');
    writeFileSync(join(packDir, 'notes.txt'), 'not-audio');
    mkdirSync(join(packDir, 'nested.m4a'));

    const externalFile = join(externalDir, 'secret.m4a');
    writeFileSync(externalFile, 'external-audio');
    symlinkSync(externalFile, join(packDir, 'linked.m4a'));

    const result = copySoundPacks(assetsDir, destDir, ['uhk-soft']);

    expect(result).toEqual({ packCount: 1, clipCount: 2 });
    expect(readdirSync(join(destDir, 'uhk-soft')).sort()).toEqual([
      'UP1.M4A',
      'down1.m4a',
    ]);
    expect(readFileSync(join(destDir, 'uhk-soft', 'down1.m4a'), 'utf8')).toBe(
      'down1-audio',
    );
    expect(readFileSync(join(destDir, 'uhk-soft', 'UP1.M4A'), 'utf8')).toBe(
      'up1-audio',
    );
  });

  it('refuses to overwrite an existing destination clip and leaves no partial copies across packs', () => {
    const root = makeTempDir('rnbs-copy-existing-');
    const assetsDir = join(root, 'assets');
    const destDir = join(root, 'dest');

    mkdirSync(join(assetsDir, 'alpha'), { recursive: true });
    mkdirSync(join(assetsDir, 'beta'), { recursive: true });
    writeFileSync(join(assetsDir, 'alpha', 'down1.m4a'), 'new-alpha-down1');
    writeFileSync(join(assetsDir, 'beta', 'down1.m4a'), 'new-beta-down1');
    writeFileSync(join(assetsDir, 'beta', 'up1.m4a'), 'new-beta-up1');

    mkdirSync(join(destDir, 'beta'), { recursive: true });
    writeFileSync(join(destDir, 'beta', 'up1.m4a'), 'existing-beta-up1');

    expectCollision(() => {
      copySoundPacks(assetsDir, destDir, ['alpha', 'beta']);
    });

    expect(existsSync(join(destDir, 'alpha'))).toBe(false);
    expect(readdirSync(join(destDir, 'beta'))).toEqual(['up1.m4a']);
    expect(readFileSync(join(destDir, 'beta', 'up1.m4a'), 'utf8')).toBe(
      'existing-beta-up1',
    );
  });

  it('refuses destination clip symlinks (live and dangling) and sound-directory symlinks', () => {
    const root = makeTempDir('rnbs-copy-symlinks-');
    const assetsDir = join(root, 'assets');
    const externalDir = join(root, 'external');

    mkdirSync(join(assetsDir, 'uhk-soft'), { recursive: true });
    mkdirSync(externalDir);
    writeFileSync(join(assetsDir, 'uhk-soft', 'down1.m4a'), 'new-down1');
    writeFileSync(join(assetsDir, 'uhk-soft', 'up1.m4a'), 'new-up1');

    const victimFile = join(externalDir, 'victim.txt');
    writeFileSync(victimFile, 'untouched');

    // Live clip symlink
    const liveDestDir = join(root, 'dest-live');
    mkdirSync(join(liveDestDir, 'uhk-soft'), { recursive: true });
    const liveClipLink = join(liveDestDir, 'uhk-soft', 'up1.m4a');
    symlinkSync(victimFile, liveClipLink);

    expectCollision(() => {
      copySoundPacks(assetsDir, liveDestDir, ['uhk-soft']);
    });
    expect(readFileSync(victimFile, 'utf8')).toBe('untouched');
    expect(lstatSync(liveClipLink).isSymbolicLink()).toBe(true);
    expect(readdirSync(join(liveDestDir, 'uhk-soft'))).toEqual(['up1.m4a']);

    // Dangling clip symlink
    const danglingDestDir = join(root, 'dest-dangling');
    mkdirSync(join(danglingDestDir, 'uhk-soft'), { recursive: true });
    const danglingClipLink = join(danglingDestDir, 'uhk-soft', 'down1.m4a');
    symlinkSync(join(externalDir, 'missing.m4a'), danglingClipLink);

    expectCollision(() => {
      copySoundPacks(assetsDir, danglingDestDir, ['uhk-soft']);
    });
    expect(lstatSync(danglingClipLink).isSymbolicLink()).toBe(true);
    expect(readdirSync(join(danglingDestDir, 'uhk-soft'))).toEqual([
      'down1.m4a',
    ]);

    // Sound-directory symlink pointing to another directory
    const dirLinkDestDir = join(root, 'dest-dir-link');
    const linkedTargetDir = join(externalDir, 'redirected-dir');
    mkdirSync(dirLinkDestDir);
    mkdirSync(linkedTargetDir);
    const soundDirLink = join(dirLinkDestDir, 'uhk-soft');
    symlinkSync(linkedTargetDir, soundDirLink);

    expectCollision(() => {
      copySoundPacks(assetsDir, dirLinkDestDir, ['uhk-soft']);
    });
    expect(lstatSync(soundDirLink).isSymbolicLink()).toBe(true);
    expect(readdirSync(linkedTargetDir)).toEqual([]);
  });
});
