import type { AudioMode, AudioSource } from 'expo-audio';
import type { SoundName } from './sprite-data';

// The two moments a button can make a sound.
export type SoundVariant = 'press' | 'release';

// Randomize pitch on each trigger.
// A number `n` picks a random playbackRate in [1 - n, 1 + n] (e.g. 0.2 → [0.8, 1.2]).
// A tuple `[min, max]` picks a random playbackRate in that range.
export type PitchVariation = number | [number, number];

// A bundled or custom sound pack containing pre-sliced press and release clips.
export interface SoundPack<TName extends string = string> {
  name: TName;
  press: ReadonlyArray<AudioSource>;
  release: ReadonlyArray<AudioSource>;
}

// Sounds can be passed directly as an imported SoundPack (recommended for Metro tree-shaking)
// or referenced by SoundName after registration or setPath().
export type SoundInput = SoundName | SoundPack;

// Options for a single press() / release() trigger.
export interface TriggerOptions {
  // Play one specific sample instead of a random one (0-based, wraps around).
  sampleIndex?: number;
  // Volume, from 0 (silent) to 1 (full). Defaults to 0.5.
  volume?: number;
  // Play the sample faster/slower without pitch correction (clamped to [0.1, 2.0] on mobile). 1 is normal speed.
  playbackRate?: number;
  // Randomize pitch on each trigger when playbackRate is not explicitly provided.
  pitchVariation?: PitchVariation;
  // When false, the trigger is a no-op. Defaults to true.
  enabled?: boolean;
}

// Options shared by the React Native hooks.
export interface ButtonSoundsOptions {
  volume?: number;
  pitchVariation?: PitchVariation;
  // When false, sounds are skipped (and preloading is skipped unless enabled becomes true). Defaults to true.
  enabled?: boolean;
  // Whether to preload the sound's clip players on mount. Defaults to true.
  preload?: boolean;
  // Whether to release the loaded clip players when no mounted hooks retain the sound. Defaults to false.
  unloadOnUnmount?: boolean;
}

export type AudioModeOptions = Partial<AudioMode>;
