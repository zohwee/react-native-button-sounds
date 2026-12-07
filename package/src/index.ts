import {
  configureAudioMode,
  getMaxLoadedSounds,
  getPath,
  isEnabled,
  load,
  registerSound,
  registerSounds,
  setEnabled,
  setMaxLoadedSounds,
  setPath,
  trigger,
  unload,
  unloadAll,
  unregisterSound,
} from './core/player';
import type { SoundInput, TriggerOptions } from './core/types';

export type {
  AudioModeOptions,
  ButtonSoundsOptions,
  PitchVariation,
  SoundInput,
  SoundName,
  SoundPack,
  SoundVariant,
  TriggerOptions,
} from './core';
export {
  CLIP_FORMAT,
  DEFAULT_NAME,
  SOUND_NAMES,
  SPRITE_DATA,
  configureAudioMode,
  getMaxLoadedSounds,
  getPath,
  getVariantIds,
  isEnabled,
  load,
  pickSampleId,
  registerSound,
  registerSounds,
  resolveClipUrl,
  resolveSampleIndex,
  setEnabled,
  setMaxLoadedSounds,
  setPath,
  unload,
  unloadAll,
  unregisterSound,
} from './core';

export {
  useButtonSounds,
  useImperativeButtonSounds,
  type ButtonSoundPressableProps,
  type ButtonSoundTrigger,
  type ImperativeButtonSoundsOptions,
  type UseButtonSoundsOptions,
  type UseImperativeButtonSoundsResult,
} from './react';

// Play a "press" sound. Call from `<Pressable onPressIn={...} />`.
export function press(sound: SoundInput, options?: TriggerOptions): void {
  trigger('press', sound, options);
}

// Play a "release" sound. Call from `<Pressable onPressOut={...} />`.
export function release(sound: SoundInput, options?: TriggerOptions): void {
  trigger('release', sound, options);
}

// The imperative API as a single namespace object.
const ButtonSounds = {
  configureAudioMode,
  getMaxLoadedSounds,
  getPath,
  isEnabled,
  load,
  press,
  registerSound,
  registerSounds,
  release,
  setEnabled,
  setMaxLoadedSounds,
  setPath,
  unload,
  unloadAll,
  unregisterSound,
};

export default ButtonSounds;
