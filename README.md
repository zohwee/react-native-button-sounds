# React Native Button Sounds

A React Native and Expo (`expo-audio`) adaptation of [Josh Comeau’s](https://www.joshwcomeau.com/) MIT-licensed [`button-sounds`](https://github.com/joshwcomeau/button-sounds) collection — **55** professionally recorded, multi-sampled tactile clicks and toggles, packaged as **652** pre-sliced `.m4a` audio clips (**~3.74 MB** total). 🎵

- [Sound Playground (listen to all sounds)](https://buttons.joshwcomeau.com)
- [Upstream web library (`joshwcomeau/button-sounds`)](https://github.com/joshwcomeau/button-sounds)

## Why multi-sampled button sounds?

Most UI sound effects out there are “one-shots”: a single recording played identically every time a button is pressed, which quickly feels robotic and artificial.

Instead, every sound in this collection includes **4 to 8 pairs** of distinct press (`down`) and release (`up`) samples. Whenever a press or release triggers, a different sample is selected at random (avoiding immediate repeats), giving buttons a subtle, natural, physical variation.

Each sound was recorded by Josh Comeau in an acoustically treated room using a Zoom H4 recorder, with room noise reduced in Adobe Audition. For React Native and Expo, those stereo masters are pre-sliced into compact 128kbps AAC `.m4a` clips (`package/assets/<name>/<sampleId>.m4a`) so Metro only bundles the exact sounds you import and `expo-audio` plays them with zero seek latency.

## Installation

`react-native-button-sounds` relies on [`expo-audio`](https://docs.expo.dev/versions/latest/sdk/audio/) (`>=0.4.0`), `react` (`>=18`), and `react-native` (`>=0.72`) as peer dependencies.

```bash
npx expo install expo-audio
npm install react-native-button-sounds
```

<details>
<summary>Using a local checkout / monorepo in an Expo app</summary>

If you cloned this repository locally alongside an Expo app, build the package first (`pnpm build` from the repo root) and reference `package/` in your app’s `package.json`:

```json
{
  "dependencies": {
    "react-native-button-sounds": "file:../react-native-button-sounds/package"
  }
}
```

Then reinstall dependencies in your Expo app (and run `npx expo start --clear` if Metro caches stale module mappings).

</details>

## Quick Start

Import individual sounds from `react-native-button-sounds/sounds/<name>` so Metro only bundles that sound’s `.m4a` clips (typically **~70–90 KB**; `uhk-soft` is ~70 KB) instead of all 55 sounds (~3.74 MB).

```tsx
import { Pressable, Text } from 'react-native';
import { useButtonSounds } from 'react-native-button-sounds';
import uhkSoft from 'react-native-button-sounds/sounds/uhk-soft';

export function TactileButton({ onPress }: { onPress: () => void }) {
  const soundProps = useButtonSounds(uhkSoft);

  return (
    <Pressable onPress={onPress} {...soundProps}>
      <Text>Press me</Text>
    </Pressable>
  );
}
```

Want to call `press()` / `release()` manually or override options per tap? See `useImperativeButtonSounds` and the imperative API in the [React Native & Expo guide](./docs/react-native.md).

## Documentation

- [React Native & Expo API Guide](./docs/react-native.md) — Hooks (`useButtonSounds`, `useImperativeButtonSounds`), imperative API, per-sound vs full-bundle imports, Android `AudioPlayer` LRU limits, and iOS audio mode configuration.
- [Using the Raw Audio Files](./docs/raw-audio-files.md) — Details on the lossless `.wav` sprite masters, `SPRITE_DATA` timings, and the 652 pre-sliced `.m4a` clips (`pnpm slice-audio`).
- [Self-Hosting the Audio Files](./docs/self-hosting-audio-files.md) — Copying `.m4a` clip folders with the CLI and streaming them from your own CDN via `setPath()` without bundling assets into your app binary.

## Respecting user preferences & mobile audio etiquette

UI sound effects should feel delightful without ever surprising users or disrupting other audio on their device:

1. **Quiet default volume (`0.5`).** Playback defaults to `0.5` (50% volume) so taps remain subtle and never startle someone with high system volume. You can adjust this per hook or per trigger via `volume` (`0` to `1`).
2. **Easy global and per-button opt-out.** Expose an in-app “Sound effects” toggle backed by `setEnabled(false)` (or disable individual buttons with `{ enabled: false }`) so users can silence UI clicks without muting their phone.
3. **Respect the iOS silent switch & background music.** `configureAudioMode()` is opt-in and defaults to `{ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }` — keeping the iOS hardware mute switch respected and allowing music or podcasts to continue playing uninterrupted.
4. **Microphone & recording sessions.** If your app records audio or runs voice chat, call `setEnabled(false)` while a recording session is active (and `setEnabled(true)` once finished) so UI clicks don’t bleed into the mic. Never call `configureAudioMode()` while a recording session owns the audio category, as changing the audio session mode can interrupt active capture.

## Differences from upstream web `button-sounds`

This package adapts [`joshwcomeau/button-sounds`](https://github.com/joshwcomeau/button-sounds) specifically for React Native and Expo:

- **React Native press props instead of DOM `wireUp`:** Uses `useButtonSounds`, `useImperativeButtonSounds`, and `press()` / `release()` wired to `<Pressable>` / `<TouchableOpacity>` `onPressIn` and `onPressOut` rather than DOM refs and `pointerdown`/`keydown` listeners.
- **Per-sound subpath imports & pre-sliced `.m4a` clips instead of CDN MP3 sprites:** Sounds are sliced ahead of time into `.m4a` clips and imported via `react-native-button-sounds/sounds/<name>` so Metro tree-shakes unused sounds out of your app binary. (Remote hosting is still supported via `setPath()`.)
- **No `lofi` Web Audio bitcrusher:** Playback runs through `expo-audio`’s native `AudioPlayer`, supporting `volume`, `playbackRate` (clamped to `[0.1, 2.0]` with `shouldCorrectPitch = false`), `pitchVariation`, and `sampleIndex`, without the Web Audio API `AudioWorklet` bitcrusher.
- **Android native pool management:** Includes an LRU sound pool cache (`setMaxLoadedSounds`, defaulting to `4`) and hook ref-counting (`unloadOnUnmount: true`) to stay well within Android’s native player instance limits.

## Attribution & License

Original sound recordings, sprite timings, and API design by **Josh Comeau** ([`joshwcomeau/button-sounds`](https://github.com/joshwcomeau/button-sounds)).

Released under the [MIT License](./LICENSE).
