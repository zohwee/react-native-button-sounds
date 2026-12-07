import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { info } from 'node:console';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';

const archive = process.argv[2];
assert.ok(archive, 'Usage: node package/test/packed-smoke.mjs <tarball>');
const temp = mkdtempSync(join(tmpdir(), 'rnbs-pack-'));

try {
  execFileSync('tar', ['-xzf', resolve(archive), '-C', temp]);
  const installed = join(temp, 'package');
  const localDeps = join(installed, 'node_modules');
  const resolveDependency = createRequire(import.meta.url).resolve;
  mkdirSync(localDeps);

  symlinkSync(
    dirname(resolveDependency('react/package.json')),
    join(localDeps, 'react'),
    'junction',
  );

  // Provide a minimal expo-audio shim so ESM + CJS runtime checks run under plain Node.
  const expoAudioDir = join(localDeps, 'expo-audio');
  mkdirSync(expoAudioDir);
  writeFileSync(
    join(expoAudioDir, 'package.json'),
    JSON.stringify(
      {
        name: 'expo-audio',
        version: '0.0.0',
        type: 'module',
        main: './index.cjs',
        exports: {
          '.': {
            import: './index.mjs',
            require: './index.cjs',
          },
        },
      },
      null,
      2,
    ),
  );
  writeFileSync(
    join(expoAudioDir, 'index.cjs'),
    `
      const key = Symbol.for('rnbs-smoke-expo-audio');
      const players = (globalThis[key] ??= []);
      exports.createAudioPlayer = function createAudioPlayer(source) {
        const record = { source, released: false, removed: false };
        players.push(record);
        return {
          volume: 1,
          playbackRate: 1,
          shouldCorrectPitch: true,
          play() {},
          pause() {},
          seekTo() { return Promise.resolve(); },
          setPlaybackRate(rate) { this.playbackRate = rate; },
          remove() { record.removed = true; },
          release() { record.released = true; },
          addListener() { return { remove() {} }; },
        };
      };
      exports.setAudioModeAsync = function setAudioModeAsync() {
        return Promise.resolve();
      };
    `,
  );
  writeFileSync(
    join(expoAudioDir, 'index.mjs'),
    `
      import { createRequire } from 'node:module';
      const require = createRequire(import.meta.url);
      const cjs = require('./index.cjs');
      export const createAudioPlayer = cjs.createAudioPlayer;
      export const setAudioModeAsync = cjs.setAudioModeAsync;
    `,
  );

  execFileSync(process.execPath, ['--input-type=module'], {
    cwd: installed,
    input: `
      import assert from 'node:assert/strict';
      import { createRequire } from 'node:module';
      import defaultApi, * as esm from 'react-native-button-sounds';
      import {
        useButtonSounds,
        useImperativeButtonSounds,
      } from 'react-native-button-sounds/react';

      const require = createRequire(import.meta.url);
      const cjs = require('react-native-button-sounds');
      const reactCjs = require('react-native-button-sounds/react');

      assert.equal(defaultApi.load, esm.load);
      assert.equal(typeof useButtonSounds, 'function');
      assert.equal(typeof useImperativeButtonSounds, 'function');
      assert.equal(typeof reactCjs.useButtonSounds, 'function');
      assert.equal(typeof reactCjs.useImperativeButtonSounds, 'function');

      esm.setPath('https://cdn.example.com/sounds');
      assert.equal(cjs.getPath(), 'https://cdn.example.com/sounds');
      cjs.setPath(undefined);
      assert.equal(esm.getPath(), undefined);

      esm.setEnabled(false);
      assert.equal(cjs.isEnabled(), false);
      cjs.setEnabled(true);
      assert.equal(esm.isEnabled(), true);

      const players = globalThis[Symbol.for('rnbs-smoke-expo-audio')];
      assert.ok(Array.isArray(players));

      const pack = { name: 'smoke-pack', press: [1], release: [2] };
      esm.registerSound(pack);
      cjs.load('smoke-pack');
      assert.equal(players.length, 2);

      esm.load('smoke-pack');
      assert.equal(players.length, 2);

      esm.unload('smoke-pack');
      assert.equal(players.every((p) => p.released === true), true);
    `,
  });

  assert.equal(
    existsSync(join(installed, 'dist', 'sounds', 'uhk-soft.cjs')),
    true,
  );
  assert.equal(
    existsSync(join(installed, 'dist', 'sounds', 'index.cjs')),
    true,
  );

  const target = join(temp, 'copied-audio');
  const cli = join(installed, 'dist', 'cli.mjs');
  execFileSync(process.execPath, [cli, 'copy', target, 'uhk-soft']);

  const packagedPack = join(installed, 'assets', 'uhk-soft');
  const copiedPack = join(target, 'uhk-soft');
  const clips = readdirSync(packagedPack).sort();
  assert.equal(clips.length, 12);
  assert.deepEqual(readdirSync(copiedPack).sort(), clips);
  for (const clip of clips) {
    assert.deepEqual(
      readFileSync(join(copiedPack, clip)),
      readFileSync(join(packagedPack, clip)),
    );
  }

  assert.throws(
    () =>
      execFileSync(process.execPath, [cli, 'copy', target, 'uhk-soft'], {
        stdio: 'pipe',
      }),
    (error) => {
      assert.ok(typeof error.status === 'number' && error.status !== 0);
      assert.match(String(error.stderr), /existing file/i);
      return true;
    },
  );
  for (const clip of clips) {
    assert.deepEqual(
      readFileSync(join(copiedPack, clip)),
      readFileSync(join(packagedPack, clip)),
    );
  }

  info('Packed ESM, CJS, React, sound modules, and CLI checks passed.');
} finally {
  rmSync(temp, { force: true, recursive: true });
}
