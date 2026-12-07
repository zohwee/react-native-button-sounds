// Generates per-sound ESM/CJS modules and TypeScript declarations in
// `package/dist/sounds/` after `tsdown` builds `package/dist/index.{mjs,cjs}`.
//
// Each sound module (`<name>.{cjs,mjs,d.cts,d.mts}`) uses static string-literal
// `require()` / `import` references to `../../assets/<name>/<sampleId>.m4a` so
// Metro and other bundlers statically include only the sounds an app imports.
//
// Also generates `package/dist/sounds/index.{cjs,mjs,d.cts,d.mts}` exporting
// `ALL_SOUNDS`, `ALL_SOUND_LIST`, and `registerAllSounds()`.
//
// Run automatically by `package/package.json`'s `build` script:
//   tsdown && node ../scripts/generate-sound-modules.mjs

import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const packageDir = join(repoRoot, 'package');
const distDir = join(packageDir, 'dist');
const distIndexPath = join(distDir, 'index.mjs');
const spriteDataPath = join(packageDir, 'src', 'core', 'sprite-data.ts');
const assetsDir = join(packageDir, 'assets');
const soundsOutDir = join(distDir, 'sounds');

if (!existsSync(distIndexPath)) {
  throw new Error(
    `Missing built entry at ${distIndexPath}. Run tsdown before generate-sound-modules.mjs.`,
  );
}

const { SOUND_NAMES, SPRITE_DATA } = await import(
  pathToFileURL(spriteDataPath).href
);

const trailingNumber = (id) => Number(/\d+$/.exec(id)?.[0] ?? 0);

function getVariantIds(spriteMap, variant) {
  const prefix = variant === 'press' ? 'down' : 'up';
  return Object.keys(spriteMap)
    .filter((id) => id.startsWith(prefix))
    .sort((a, b) => trailingNumber(a) - trailingNumber(b));
}

function escapeSingleQuotes(value) {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function toSafeIdentifier(raw, prefix = '') {
  const candidate = `${prefix}${raw.replace(/[^a-zA-Z0-9_$]/g, '_')}`;
  return /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(candidate)
    ? candidate
    : `_${candidate}`;
}

function formatCjsModule(name, pressIds, releaseIds) {
  const safeName = escapeSingleQuotes(name);
  const formatRequires = (ids) => {
    if (ids.length === 0) return '[]';
    const lines = ids
      .map(
        (id) =>
          `    require('../../assets/${safeName}/${escapeSingleQuotes(id)}.m4a'),`,
      )
      .join('\n');
    return `[\n${lines}\n  ]`;
  };

  return [
    "'use strict';",
    '',
    "Object.defineProperty(exports, '__esModule', { value: true });",
    '',
    'const sound = {',
    `  name: '${safeName}',`,
    `  press: ${formatRequires(pressIds)},`,
    `  release: ${formatRequires(releaseIds)},`,
    '};',
    '',
    'exports.sound = sound;',
    'exports.default = sound;',
    '',
  ].join('\n');
}

function formatEsmModule(name, pressIds, releaseIds) {
  const safeName = escapeSingleQuotes(name);
  const allIds = [...pressIds, ...releaseIds];
  const idToVar = new Map();
  const usedVars = new Set();

  for (const id of allIds) {
    if (idToVar.has(id)) continue;
    let varName = toSafeIdentifier(id);
    if (usedVars.has(varName)) {
      let suffix = 2;
      while (usedVars.has(`${varName}_${suffix}`)) suffix++;
      varName = `${varName}_${suffix}`;
    }
    usedVars.add(varName);
    idToVar.set(id, varName);
  }

  const imports = Array.from(idToVar.entries()).map(
    ([id, varName]) =>
      `import ${varName} from '../../assets/${safeName}/${escapeSingleQuotes(id)}.m4a';`,
  );

  const formatVarList = (ids) => {
    if (ids.length === 0) return '[]';
    const lines = ids.map((id) => `    ${idToVar.get(id)},`).join('\n');
    return `[\n${lines}\n  ]`;
  };

  return [
    ...imports,
    '',
    'export const sound = {',
    `  name: '${safeName}',`,
    `  press: ${formatVarList(pressIds)},`,
    `  release: ${formatVarList(releaseIds)},`,
    '};',
    '',
    'export default sound;',
    '',
  ].join('\n');
}

function formatDtsModule(name, indexExt) {
  const safeName = escapeSingleQuotes(name);
  return [
    `import type { SoundPack } from '../index.${indexExt}';`,
    '',
    `export declare const sound: SoundPack<'${safeName}'>;`,
    'export default sound;',
    '',
  ].join('\n');
}

function formatIndexCjs(soundEntries) {
  const requires = soundEntries.map(
    ({ name, varName }) =>
      `const ${varName} = require('./${escapeSingleQuotes(name)}.cjs').sound;`,
  );
  const mapLines = soundEntries.map(
    ({ name, varName }) => `  '${escapeSingleQuotes(name)}': ${varName},`,
  );
  const listLines = soundEntries.map(({ varName }) => `  ${varName},`);

  return [
    "'use strict';",
    '',
    "Object.defineProperty(exports, '__esModule', { value: true });",
    '',
    "const { registerSounds } = require('../index.cjs');",
    ...requires,
    '',
    'const ALL_SOUNDS = {',
    ...mapLines,
    '};',
    '',
    'const ALL_SOUND_LIST = [',
    ...listLines,
    '];',
    '',
    'function registerAllSounds() {',
    '  registerSounds(ALL_SOUND_LIST);',
    '  return ALL_SOUNDS;',
    '}',
    '',
    'exports.ALL_SOUNDS = ALL_SOUNDS;',
    'exports.ALL_SOUND_LIST = ALL_SOUND_LIST;',
    'exports.registerAllSounds = registerAllSounds;',
    '',
  ].join('\n');
}

function formatIndexEsm(soundEntries) {
  const imports = soundEntries.map(
    ({ name, varName }) =>
      `import ${varName} from './${escapeSingleQuotes(name)}.mjs';`,
  );
  const mapLines = soundEntries.map(
    ({ name, varName }) => `  '${escapeSingleQuotes(name)}': ${varName},`,
  );
  const listLines = soundEntries.map(({ varName }) => `  ${varName},`);

  return [
    "import { registerSounds } from '../index.mjs';",
    ...imports,
    '',
    'export const ALL_SOUNDS = {',
    ...mapLines,
    '};',
    '',
    'export const ALL_SOUND_LIST = [',
    ...listLines,
    '];',
    '',
    'export function registerAllSounds() {',
    '  registerSounds(ALL_SOUND_LIST);',
    '  return ALL_SOUNDS;',
    '}',
    '',
  ].join('\n');
}

function formatIndexDts(indexExt) {
  return [
    `import type { SoundName, SoundPack } from '../index.${indexExt}';`,
    '',
    'export declare const ALL_SOUNDS: {',
    '  readonly [K in SoundName]: SoundPack<K>;',
    '};',
    '',
    'export declare const ALL_SOUND_LIST: ReadonlyArray<SoundPack<SoundName>>;',
    '',
    'export declare function registerAllSounds(): typeof ALL_SOUNDS;',
    '',
  ].join('\n');
}

function main() {
  rmSync(soundsOutDir, { recursive: true, force: true });
  mkdirSync(soundsOutDir, { recursive: true });

  const sortedNames = [...SOUND_NAMES].sort();
  const usedSoundVars = new Set();
  const soundEntries = [];

  for (const name of sortedNames) {
    if (name.includes('/') || name.includes('\\') || name === '..') {
      throw new Error(`Invalid sound name: "${name}"`);
    }

    const spriteMap = SPRITE_DATA[name];
    if (!spriteMap) {
      throw new Error(`Missing SPRITE_DATA entry for "${name}"`);
    }

    const pressIds = getVariantIds(spriteMap, 'press');
    const releaseIds = getVariantIds(spriteMap, 'release');

    for (const id of [...pressIds, ...releaseIds]) {
      const assetPath = join(assetsDir, name, `${id}.m4a`);
      if (!existsSync(assetPath)) {
        throw new Error(
          `Missing sound asset ${assetPath}. Run "pnpm slice-audio" first.`,
        );
      }
    }

    writeFileSync(
      join(soundsOutDir, `${name}.cjs`),
      formatCjsModule(name, pressIds, releaseIds),
    );
    writeFileSync(
      join(soundsOutDir, `${name}.mjs`),
      formatEsmModule(name, pressIds, releaseIds),
    );
    writeFileSync(
      join(soundsOutDir, `${name}.d.cts`),
      formatDtsModule(name, 'cjs'),
    );
    writeFileSync(
      join(soundsOutDir, `${name}.d.mts`),
      formatDtsModule(name, 'mjs'),
    );

    let varName = toSafeIdentifier(name, 'sound_');
    if (usedSoundVars.has(varName)) {
      let suffix = 2;
      while (usedSoundVars.has(`${varName}_${suffix}`)) suffix++;
      varName = `${varName}_${suffix}`;
    }
    usedSoundVars.add(varName);
    soundEntries.push({ name, varName });
  }

  writeFileSync(join(soundsOutDir, 'index.cjs'), formatIndexCjs(soundEntries));
  writeFileSync(join(soundsOutDir, 'index.mjs'), formatIndexEsm(soundEntries));
  writeFileSync(join(soundsOutDir, 'index.d.cts'), formatIndexDts('cjs'));
  writeFileSync(join(soundsOutDir, 'index.d.mts'), formatIndexDts('mjs'));

  console.log(
    `[generate-sound-modules] generated ${soundEntries.length} sound module(s) + index in ${soundsOutDir}`,
  );
}

main();
