# Using the Raw Audio Files

This repository’s sounds are primarily intended to be used through the [`react-native-button-sounds`](../README.md) NPM package, which comes with pre-sliced `.m4a` clips and per-sound subpath imports. You are also welcome to use the raw audio files directly in any other context under the [MIT License](../LICENSE).

## Audio Directories

All audio assets live inside [`package/`](../package):

- **Lossless `.wav` sprite masters:** [`package/audio/`](../package/audio) — **57** stereo `.wav` files:
  - 55 files are **48kHz IEEE Float32 stereo** `.wav` recordings matching the 55 keys in `SPRITE_DATA`.
  - 2 files (`synth-off.wav` and `synth-on.wav`) are **44.1kHz Int16 PCM stereo** `.wav` recordings also in `SPRITE_DATA`.
  - 2 additional `.wav` files (`bonus-synth-cracks-trills.wav` and `lock-closed-old.wav`) exist in `package/audio/` as unmapped extras and are ignored when slicing.
- **Pre-sliced AAC `.m4a` clips:** [`package/assets/`](../package/assets) — **652** individual **128kbps AAC `.m4a`** clips organized as `package/assets/<name>/<sampleId>.m4a` (totaling **~3.74 MB** across all 55 sound packs).

If you only need individual ready-to-play clips (for example, in a non-JS project or mobile game engine), you can grab the pre-sliced `.m4a` folders directly from `package/assets/` or run the CLI:

```bash
npx react-native-button-sounds copy ./my-sounds
```

## How the `.wav` Sprite Masters & `SPRITE_DATA` Work

In `package/audio/`, each `.wav` file is a single audio sprite containing all press (`down`) and release (`up`) samples spaced at fixed millisecond offsets. Every sound shares the exact same offset cadence defined in [`package/src/core/sprite-data.ts`](../package/src/core/sprite-data.ts):

- There is **1000ms** of silence before the first sample.
- **`down` samples** (`down1`, `down2`, …) start every second (`1000ms`, `2000ms`, `3000ms`, …) with a duration of **190ms** (leaving a 10ms gap before the release sample).
- **`up` samples** (`up1`, `up2`, …) start 200ms after each down sample (`1200ms`, `2200ms`, `3200ms`, …) with a duration of **790ms** (leaving a 10ms gap before the next press sample).

Each of the 55 sounds in `SPRITE_DATA` contains between **4 and 8 pairs** of `down`/`up` samples (for a total of 8 to 16 samples per sound, and **652 clips** overall). You can inspect the exact sample count for every sound in [`package/src/core/sprite-data.ts`](../package/src/core/sprite-data.ts) or audition them on the [Sound Playground](https://buttons.joshwcomeau.com).

Here is a quick pseudo-code example for indexing into one of the `.wav` sprite masters (assuming a sound with 4 sample pairs):

```js
// Offsets and durations from SPRITE_DATA (in milliseconds)
const DOWN_PRESSES = [
  [1000, 190],
  [2000, 190],
  [3000, 190],
  [4000, 190],
];
const UP_RELEASES = [
  [1200, 790],
  [2200, 790],
  [3200, 790],
  [4200, 790],
];

function press() {
  const [startAt, duration] = pickRandom(DOWN_PRESSES);
  playAudio('/uhk-space.wav', startAt, duration);
}

function release() {
  const [startAt, duration] = pickRandom(UP_RELEASES);
  playAudio('/uhk-space.wav', startAt, duration);
}
```

## Regenerating the `.m4a` Clips (`pnpm slice-audio`)

If you modify `package/audio/*.wav` or `SPRITE_DATA`, you can regenerate all 652 clips in `package/assets/<name>/<sampleId>.m4a` using [`scripts/slice-audio.mjs`](../scripts/slice-audio.mjs):

```bash
pnpm slice-audio
```

`slice-audio.mjs`:

1. Clears `package/assets/` so stale clips never linger.
2. Parses each `.wav` master in `package/audio/` (supporting PCM Int8/16/24/32, IEEE Float32, and `WAVE_FORMAT_EXTENSIBLE`).
3. Extracts each `[startMs, durationMs]` slice defined in `SPRITE_DATA` and applies a **2ms** linear fade-out at the tail of the slice while leaving frame 0 untouched to preserve attack transients.
4. Encodes each slice to 128kbps AAC `.m4a` using `/usr/bin/afconvert` on macOS (or `ffmpeg` on Linux/Windows).

After slicing, run `pnpm build` to regenerate the per-sound TypeScript/ESM/CJS modules in `package/dist/sounds/`.
