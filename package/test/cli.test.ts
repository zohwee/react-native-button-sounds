import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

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
});
