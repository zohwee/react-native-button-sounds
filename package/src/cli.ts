#!/usr/bin/env node
// `react-native-button-sounds copy <dir> [sound-names...]` — copies the
// packaged `.m4a` sound clip directories out of node_modules into a directory
// you choose (e.g. an app assets folder for custom hosting or inspection).
// Existing destination `.m4a` files and colliding paths are not overwritten;
// the command exits with a non-zero error on collision.
//
//   npx react-native-button-sounds copy ./assets/sounds
//   npx react-native-button-sounds copy ./assets/sounds uhk-soft ps5-clicky

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copySoundPacks } from './cli-copy';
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

try {
  const { packCount, clipCount } = copySoundPacks(
    assetsDir,
    destDir,
    selectedNames,
  );
  console.info(
    `Copied ${packCount} sound pack(s) (${clipCount} clip(s)) → ${destDir}`,
  );
} catch (error: unknown) {
  if (error instanceof Error) {
    if ('code' in error && error.code === 'EEXIST') {
      console.error(error.message);
      console.error(
        'Remove existing sound files or choose a different directory and try again.',
      );
      process.exit(1);
    }
    fail(error.message);
  }
  throw error;
}
