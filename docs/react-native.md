# React Native & Expo Documentation

`react-native-button-sounds` provides React hooks, an imperative playback API, and Metro-friendly per-sound imports built on [`expo-audio`](https://docs.expo.dev/versions/latest/sdk/audio/).

All hooks and functions are exported from the root entrypoint (`react-native-button-sounds`), and the React hooks are also available from `react-native-button-sounds/react`.

## Table of Contents

- [Importing Sounds](#importing-sounds)
  - [Per-sound imports (recommended)](#per-sound-imports-recommended)
  - [Opt-in full catalog (`react-native-button-sounds/sounds`)](#opt-in-full-catalog-react-native-button-soundssounds)
  - [Custom `SoundPack` objects](#custom-soundpack-objects)
- [`useButtonSounds`](#usebuttonsounds)
- [`useImperativeButtonSounds`](#useimperativebuttonsounds)
- [Imperative API](#imperative-api)
  - [Playback (`press`, `release`)](#playback-press-release)
  - [Pool Lifecycle (`load`, `unload`, `unloadAll`)](#pool-lifecycle-load-unload-unloadall)
  - [Sound Registry (`registerSound`, `registerSounds`, `unregisterSound`)](#sound-registry-registersound-registersounds-unregistersound)
  - [Global Mute (`setEnabled`, `isEnabled`)](#global-mute-setenabled-isenabled)
  - [Resource Limits (`setMaxLoadedSounds`, `getMaxLoadedSounds`)](#resource-limits-setmaxloadedsounds-getmaxloadedsounds)
  - [Audio Session (`configureAudioMode`)](#audio-session-configureaudiomode)
  - [Remote Base Path (`setPath`, `getPath`)](#remote-base-path-setpath-getpath)
  - [Catalog Metadata & Namespace Export](#catalog-metadata--namespace-export)
- [Android Resource Management](#android-resource-management)
- [iOS Silent Switch, Audio Mixing & Microphone Recording](#ios-silent-switch-audio-mixing--microphone-recording)

---

## Importing Sounds

### Per-sound imports (recommended)

Every built-in sound has its own subpath export at `react-native-button-sounds/sounds/<name>`. Each module exports a `SoundPack` containing static references to that sound’s pre-sliced `.m4a` clips:

```tsx
import uhkSoft from 'react-native-button-sounds/sounds/uhk-soft';
import ps5Clicky from 'react-native-button-sounds/sounds/ps5-clicky';
```

Named export `sound` is also provided (`import { sound as uhkSoft } from 'react-native-button-sounds/sounds/uhk-soft'`).

Because Metro evaluates static `require()` / `import` statements at bundle time, importing individual subpaths ensures **only the sounds you actually import are bundled into your app** (typically ~70–90 KB per sound; `uhk-soft` is ~70 KB, and all 55 packs range from ~41 KB to ~173 KB).

You can pass imported `SoundPack` objects directly to hooks and imperative functions, or register them once with `registerSound()` / `registerSounds()` so you can reference them by string `SoundName` anywhere in your app:

```ts
import { registerSounds } from 'react-native-button-sounds';
import uhkSoft from 'react-native-button-sounds/sounds/uhk-soft';
import ps5Clicky from 'react-native-button-sounds/sounds/ps5-clicky';

registerSounds([uhkSoft, ps5Clicky]);
```

### Opt-in full catalog (`react-native-button-sounds/sounds`)

If you’re building a sound picker, settings screen, or playground where you want all 55 built-in sounds available at once, import from `react-native-button-sounds/sounds`:

```ts
import {
  ALL_SOUNDS,
  ALL_SOUND_LIST,
  registerAllSounds,
} from 'react-native-button-sounds/sounds';

// Registers every sound pack globally so `press('uhk-soft')` works by name,
// and returns `ALL_SOUNDS`.
registerAllSounds();
```

- `ALL_SOUNDS`: Record mapping every `SoundName` (`'asus-kbd-hard'` … `'uhk-space'`) to its `SoundPack`.
- `ALL_SOUND_LIST`: `ReadonlyArray<SoundPack<SoundName>>` containing all 55 packs.
- `registerAllSounds()`: Calls `registerSounds(ALL_SOUND_LIST)` and returns `ALL_SOUNDS`.

> [!WARNING]
> Importing `react-native-button-sounds/sounds` pulls all **652 `.m4a` clips (~3.74 MB)** into your Metro bundle. Prefer per-sound imports (`react-native-button-sounds/sounds/<name>`) or [self-hosted remote clips](./self-hosting-audio-files.md) in production apps that only use a handful of sounds.

### Custom `SoundPack` objects

You can supply your own recordings by constructing a `SoundPack`:

```ts
import type { SoundPack } from 'react-native-button-sounds';

const customClick: SoundPack<'custom-click'> = {
  name: 'custom-click',
  press: [require('./assets/down-1.m4a'), require('./assets/down-2.m4a')],
  release: [require('./assets/up-1.m4a'), require('./assets/up-2.m4a')],
};
```

Each entry in `press` and `release` can be any `expo-audio` `AudioSource` (local `require(...)` asset IDs or `{ uri: 'https://...' }`). Either array can also be empty (`[]`) if you only want a press sound or a release sound.

---

## `useButtonSounds`

Declarative hook that returns `{ onPressIn, onPressOut }` props ready to spread onto `<Pressable>`, `<TouchableOpacity>`, or any component accepting press-in/press-out handlers.

```tsx
import { Pressable, Text } from 'react-native';
import { useButtonSounds } from 'react-native-button-sounds';
import ps5Clicky from 'react-native-button-sounds/sounds/ps5-clicky';

export function ActionButton({ onPress }: { onPress: () => void }) {
  const soundProps = useButtonSounds(ps5Clicky, {
    volume: 0.4,
    pitchVariation: 0.1,
    onPressIn: () => {
      console.log('Pressed down');
    },
  });

  return (
    <Pressable onPress={onPress} {...soundProps}>
      <Text>Confirm</Text>
    </Pressable>
  );
}
```

### Signature

```ts
function useButtonSounds<TEvent = GestureResponderEvent>(
  sound: SoundInput,
  options?: UseButtonSoundsOptions<TEvent>,
): ButtonSoundPressableProps<TEvent>;
```

- **`sound`**: A `SoundPack` (recommended) or a `SoundName` string (registered via `registerSound`/`registerSounds` or resolved via `setPath`).
- **`options`**:

| Option            | Type                         | Default | Description                                                                                                                 |
| ----------------- | ---------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------- |
| `volume`          | `number`                     | `0.5`   | Volume from `0` (silent) to `1` (max), clamped automatically.                                                               |
| `pitchVariation`  | `number \| [number, number]` | —       | Randomizes playback rate on each trigger. A number `n` picks in `[1 - n, 1 + n]`; a tuple `[min, max]` picks in that range. |
| `enabled`         | `boolean`                    | `true`  | When `false`, skips playback and skips preloading on mount until `enabled` becomes `true`.                                  |
| `preload`         | `boolean`                    | `true`  | Preloads the sound’s clip players on mount so the first tap plays immediately without loading delay.                        |
| `unloadOnUnmount` | `boolean`                    | `false` | Uses ref-counting so the sound pool is unloaded automatically when the last mounted hook retaining that sound unmounts.     |
| `onPressIn`       | `(event: TEvent) => void`    | —       | Optional handler composed with the press sound. Receives the press event alongside playing the `press` clip.                |
| `onPressOut`      | `(event: TEvent) => void`    | —       | Optional handler composed with the release sound. Receives the release event alongside playing the `release` clip.          |

---

## `useImperativeButtonSounds`

Lower-level hook returning memoized `{ press, release }` callbacks (`ButtonSoundTrigger`) for cases where you want to trigger sounds inside custom logic or override options per call, while still benefiting from automatic `preload` and optional `unloadOnUnmount` ref-counting.

```tsx
import { Pressable, Text } from 'react-native';
import { useImperativeButtonSounds } from 'react-native-button-sounds';
import haloSoft from 'react-native-button-sounds/sounds/halo-soft';

export function CustomTriggers() {
  const { press, release } = useImperativeButtonSounds(haloSoft, {
    volume: 0.45,
    unloadOnUnmount: true,
  });

  return (
    <>
      {/* Pass directly as Pressable handlers (events are ignored as overrides) */}
      <Pressable onPressIn={press} onPressOut={release}>
        <Text>Standard tap</Text>
      </Pressable>

      {/* Or call imperatively with per-trigger overrides */}
      <Pressable
        onPressIn={() => press({ volume: 0.8, pitchVariation: [0.95, 1.05] })}
        onPressOut={() => release({ sampleIndex: 0 })}
      >
        <Text>Accented tap</Text>
      </Pressable>
    </>
  );
}
```

### Signature

```ts
function useImperativeButtonSounds(
  sound: SoundInput,
  options?: ImperativeButtonSoundsOptions,
): UseImperativeButtonSoundsResult;
```

- **`ImperativeButtonSoundsOptions`**: Supports `preload` (default `true`), `unloadOnUnmount` (default `false`), plus all [`TriggerOptions`](#playback-press-release) (`volume`, `playbackRate`, `pitchVariation`, `sampleIndex`, `enabled`) as defaults.
- **Returns `{ press, release }`**: Each callback has signature `(override?: TriggerOptions | GestureResponderEvent) => void`. Passing a React Native `GestureResponderEvent` (or DOM `Event`) directly via `onPressIn={press}` leaves your hook defaults intact; passing a `TriggerOptions` object merges overrides on top of the hook’s defaults.

---

## Imperative API

All imperative functions are available as named exports from `react-native-button-sounds` and on the default `ButtonSounds` namespace object (`import ButtonSounds from 'react-native-button-sounds'`).

### Playback (`press`, `release`)

```ts
import { press, release } from 'react-native-button-sounds';
import uhkSoft from 'react-native-button-sounds/sounds/uhk-soft';

press(uhkSoft, { volume: 0.6, pitchVariation: 0.1 });
release(uhkSoft, { volume: 0.4 });
```

#### `TriggerOptions`

| Option           | Type                         | Default | Description                                                                                                                            |
| ---------------- | ---------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `sampleIndex`    | `number`                     | random  | Play a specific 0-based sample instead of choosing randomly (wraps via modulo).                                                        |
| `volume`         | `number`                     | `0.5`   | Output volume from `0` to `1` (clamped).                                                                                               |
| `playbackRate`   | `number`                     | `1`     | Playback speed without pitch correction (`shouldCorrectPitch = false`), clamped to `[0.1, 2.0]`. Overrides `pitchVariation` if set.    |
| `pitchVariation` | `number \| [number, number]` | —       | Randomizes playback rate when `playbackRate` is not set. Number `n` samples `[1 - n, 1 + n]`; tuple `[min, max]` samples `[min, max]`. |
| `enabled`        | `boolean`                    | `true`  | When `false`, the trigger is a no-op.                                                                                                  |

### Pool Lifecycle (`load`, `unload`, `unloadAll`)

- **`load(sound: SoundInput): void`**: Preloads the `expo-audio` `AudioPlayer` pool for `sound` so its first `press` / `release` fires without player initialization delay.
- **`unload(sound: SoundInput): void`**: Disposes all native `AudioPlayer` instances for `sound` and removes its pool (and retainer count).
- **`unloadAll(): void`**: Disposes and removes all currently loaded sound pools across the entire app.

### Sound Registry (`registerSound`, `registerSounds`, `unregisterSound`)

- **`registerSound(pack: SoundPack): void`**: Registers `pack` under `pack.name` so you can pass `'uhk-soft'` (string) instead of the object reference.
- **`registerSounds(packs: ReadonlyArray<SoundPack>): void`**: Registers multiple `SoundPack` objects at once.
- **`unregisterSound(name: string): void`**: Removes `name` from the registry and disposes its loaded pool if no other registered name references the same pack.

### Global Mute (`setEnabled`, `isEnabled`)

- **`setEnabled(enabled: boolean): void`**: Globally enables or disables all button sound triggers (`press`, `release`, and hook callbacks). Defaults to `true`.
- **`isEnabled(): boolean`**: Returns whether button sounds are globally enabled.

### Resource Limits (`setMaxLoadedSounds`, `getMaxLoadedSounds`)

- **`setMaxLoadedSounds(max: number): void`**: Sets the maximum number of sound pools kept loaded simultaneously in the LRU cache (clamped to integer `>= 1`). Immediately evicts older unretained pools if the current pool count exceeds `max`.
- **`getMaxLoadedSounds(): number`**: Returns the current limit (defaults to `4`).

### Audio Session (`configureAudioMode`)

```ts
import { configureAudioMode } from 'react-native-button-sounds';

await configureAudioMode({
  playsInSilentMode: false,
  interruptionMode: 'mixWithOthers',
});
```

- **`configureAudioMode(options?: AudioModeOptions): Promise<void>`**: Opt-in wrapper around `expo-audio`’s `setAudioModeAsync`. Defaults to `{ playsInSilentMode: false, interruptionMode: 'mixWithOthers', ...options }`. Never called automatically by the library.

### Remote Base Path (`setPath`, `getPath`)

- **`setPath(path: string | undefined): void`**: Configures a base URL for self-hosted `.m4a` clips when referencing unregistered built-in `SoundName` strings. Passing `undefined` or `''` clears the configured base URL. See [Self-Hosting the Audio Files](./self-hosting-audio-files.md).
- **`getPath(): string | undefined`**: Returns the configured base URL, or `undefined` if unset.

### Catalog Metadata & Namespace Export

- **`SOUND_NAMES`**: `Array<SoundName>` listing all 55 built-in sound names.
- **`DEFAULT_NAME`**: `'uhk-soft'`.
- **`SPRITE_DATA`**: Authoring map of `[startMs, durationMs]` entries (`down1..downN`, `up1..upN`) for all 55 built-in sounds.
- **`CLIP_FORMAT`**: `'m4a'`.
- **`resolveClipUrl(name, sampleId, baseUrl, format?)`**: Resolves `<baseUrl>/<name>/<sampleId>.<format>` (defaults `format` to `'m4a'`).
- **`getVariantIds(spriteMap, variant)`**, **`pickSampleId(spriteMap, variant, sampleIndex?)`**, **`resolveSampleIndex(length, sampleIndex?, excludeIndex?)`**: Low-level helpers used for sprite/sample indexing.
- **Default export (`ButtonSounds`)**: Object containing `{ configureAudioMode, getMaxLoadedSounds, getPath, isEnabled, load, press, registerSound, registerSounds, release, setEnabled, setMaxLoadedSounds, setPath, unload, unloadAll, unregisterSound }`.

---

## Android Resource Management

Each loaded sound creates one `expo-audio` `AudioPlayer` per sample clip (`8` to `16` players per sound, covering all `press` and `release` variations) so taps can overlap polyphonically with zero seek latency.

On Android, ExoPlayer / `MediaSession` resources are finite — keeping dozens of `AudioPlayer` instances allocated simultaneously can exhaust native codecs or audio tracks on some devices.

`react-native-button-sounds` prevents this in two ways:

1. **LRU Pool Cache (`setMaxLoadedSounds`, default `4`):** Up to 4 sound pools stay loaded at once by default. Loading or playing a 5th distinct sound automatically disposes the least-recently-used unretained pool. If your app uses many sounds across screens, leave this at `4` (or lower it to `2`–`3` on memory-constrained targets). If you intentionally keep more active sounds on a single screen, raise the cap with `setMaxLoadedSounds(8)`.
2. **Automatic Ref-Counted Cleanup (`unloadOnUnmount: true`):** For sounds only needed in specific screens (such as a sound picker, onboarding flow, or modal), enable `unloadOnUnmount: true` in `useButtonSounds` or `useImperativeButtonSounds`:

   ```tsx
   const soundProps = useButtonSounds(soundPack, { unloadOnUnmount: true });
   ```

   Multiple mounted components using the same sound increment a shared retainer count; once the last retaining hook unmounts, the pool is disposed automatically. Note that retained pools are protected from LRU eviction while mounted, so avoid mounting dozens of distinct `unloadOnUnmount: true` sounds simultaneously—or call `unload()` / `unloadAll()` when leaving a preview screen.

---

## iOS Silent Switch, Audio Mixing & Microphone Recording

`react-native-button-sounds` never calls `setAudioModeAsync` automatically on import, load, or playback so it will never unexpectedly alter your app’s audio category.

If you want to configure the audio session explicitly for UI clicks at app startup, call `configureAudioMode()`:

```ts
import { useEffect } from 'react';
import { configureAudioMode } from 'react-native-button-sounds';

export function App() {
  useEffect(() => {
    void configureAudioMode();
  }, []);

  // ...
}
```

### Default behavior

`configureAudioMode()` calls `setAudioModeAsync` with:

- **`playsInSilentMode: false`**: Respects the iOS hardware Ring/Silent switch. Flip this to `true` only if you intentionally want UI clicks to play while the device is muted.
- **`interruptionMode: 'mixWithOthers'`**: Ensures short button clicks mix cleanly over background music, podcasts, or navigation audio instead of pausing other apps.

### Coexisting with microphone & recording sessions

If your app uses `expo-audio` recording (`AudioRecorder` / `allowsRecording: true`) or WebRTC / voice chat:

1. **Mute UI clicks during active recording:** Call `setEnabled(false)` when recording starts and `setEnabled(true)` after recording stops so button taps aren’t picked up by the microphone or compete for audio focus.
2. **Do not call `configureAudioMode()` while recording is active:** Calling `setAudioModeAsync` while a recording session owns the audio category can deactivate or interrupt the active recording session. Configure audio mode once at startup (before recording begins) or let your recording manager own the audio category exclusively.
