export type {
  AudioModeOptions,
  ButtonSoundsOptions,
  PitchVariation,
  SoundInput,
  SoundPack,
  SoundVariant,
  TriggerOptions,
} from './types';
export type { SoundName } from './sprite-data';
export { SPRITE_DATA, SOUND_NAMES, DEFAULT_NAME } from './sprite-data';
export { CLIP_FORMAT, resolveClipUrl } from './resolve-url';
export { getVariantIds, pickSampleId, resolveSampleIndex } from './variants';
export {
  configureAudioMode,
  getMaxLoadedSounds,
  getPath,
  isEnabled,
  load,
  pitchToRate,
  registerSound,
  registerSounds,
  releaseSoundRetainer,
  retainSound,
  setEnabled,
  setMaxLoadedSounds,
  setPath,
  trigger,
  unload,
  unloadAll,
  unregisterSound,
} from './player';
