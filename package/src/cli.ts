#!/usr/bin/env node
// `react-native-button-sounds copy <dir> [sound-names...]` — copies the
// packaged `.m4a` sound clip directories out of node_modules into a directory
// you choose (e.g. an app assets folder for custom hosting or inspection).
//
//   npx react-native-button-sounds copy ./assets/sounds
//   npx react-native-button-sounds copy ./assets/sounds uhk-soft ps5-clicky

import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPRITE_DATA } from './core/sprite-data';

function fail(message: string): never {
  console.error(message);
  console.error(
    '\nUsage: react-native-button-sounds copy <directory> [sound-names...]',
  );
  process.exit(1);
}

const [command, target, ...requestedNames] = process.argv.slice(2);

if (command !== 'copy') {
  fail(command ? `Unknown command: ${command}` : 'No command given.');
}
if (!target) {
  fail('Missing target directory.');
}

const unknownNames: Array<string> = requestedNames.filter(
  (name) => !Object.hasOwn(SPRITE_DATA, name),
);
if (unknownNames.length > 0) {
  fail(`Unknown sound name(s): ${unknownNames.join(', ')}`);
}

const selectedNames: Array<string> =
  requestedNames.length > 0
    ? Array.from(new Set(requestedNames))
    : Object.keys(SPRITE_DATA);

// This file is published as dist/cli.mjs; the sound folders sit in ../assets.
const assetsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const destDir = resolve(process.cwd(), target);

let totalClips = 0;

for (const name of selectedNames) {
  const soundAssetsDir = join(assetsDir, name);
  if (!existsSync(soundAssetsDir)) {
    fail(`Missing packaged assets for "${name}" at ${soundAssetsDir}.`);
  }

  const clips = readdirSync(soundAssetsDir)
    .filter((file) => file.toLowerCase().endsWith('.m4a'))
    .sort();
  if (clips.length === 0) {
    fail(`No .m4a clips found for "${name}" in ${soundAssetsDir}.`);
  }

  const soundDestDir = join(destDir, name);
  mkdirSync(soundDestDir, { recursive: true });
  for (const clip of clips) {
    copyFileSync(join(soundAssetsDir, clip), join(soundDestDir, clip));
  }
  totalClips += clips.length;
}

console.info(
  `Copied ${selectedNames.length} sound pack(s) (${totalClips} clip(s)) → ${destDir}`,
);
