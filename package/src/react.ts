import * as React from 'react';
import type { GestureResponderEvent } from 'react-native';
import { load, releaseSoundRetainer, retainSound, trigger } from './core';
import type {
  ButtonSoundsOptions,
  PitchVariation,
  SoundInput,
  SoundName,
  SoundPack,
  SoundVariant,
  TriggerOptions,
} from './core';

export type {
  ButtonSoundsOptions,
  PitchVariation,
  SoundInput,
  SoundName,
  SoundPack,
  SoundVariant,
  TriggerOptions,
};

export interface UseButtonSoundsOptions<
  TEvent = GestureResponderEvent,
> extends ButtonSoundsOptions {
  // Optional consumer handler called alongside the press sound.
  onPressIn?: (event: TEvent) => void;
  // Optional consumer handler called alongside the release sound.
  onPressOut?: (event: TEvent) => void;
}

export interface ButtonSoundPressableProps<TEvent = GestureResponderEvent> {
  onPressIn: (event: TEvent) => void;
  onPressOut: (event: TEvent) => void;
}

// Callable as `press({ volume: 0.5 })`, or passed directly to `<Pressable onPressIn={press} />`.
export type ButtonSoundTrigger = (
  override?: TriggerOptions | GestureResponderEvent,
) => void;

export interface ImperativeButtonSoundsOptions extends TriggerOptions {
  // Whether to preload the sound's clip players on mount. Defaults to true.
  preload?: boolean;
  // Whether to release the loaded clip players when no mounted hooks retain the sound. Defaults to false.
  unloadOnUnmount?: boolean;
}

export interface UseImperativeButtonSoundsResult {
  press: ButtonSoundTrigger;
  release: ButtonSoundTrigger;
}

function isEventLike(value: unknown): boolean {
  if (value == null || typeof value !== 'object') return false;
  if ('nativeEvent' in value) return true;
  return typeof Event !== 'undefined' && value instanceof Event;
}

// Event handlers pass a GestureResponderEvent (or DOM Event on RN Web) as the first argument.
// Ignore event objects so `onPressIn={press}` works while `press({ volume: 0.3 })` overrides defaults.
function resolveTriggerOptions(
  defaults: TriggerOptions,
  override?: TriggerOptions | GestureResponderEvent,
): TriggerOptions {
  if (
    override == null ||
    typeof override !== 'object' ||
    isEventLike(override)
  ) {
    return defaults;
  }
  return { ...defaults, ...override };
}

// Declarative React Native hook returning `{ onPressIn, onPressOut }` ready to spread onto `<Pressable>` or `<TouchableOpacity>`.
// Preloads the sound immediately (unless `enabled: false` or `preload: false`), composes optional user `onPressIn` / `onPressOut` callbacks,
// and optionally releases unused pools on unmount via ref-counting (`unloadOnUnmount: true`).
export function useButtonSounds<TEvent = GestureResponderEvent>(
  sound: SoundInput,
  options: UseButtonSoundsOptions<TEvent> = {},
): ButtonSoundPressableProps<TEvent> {
  const { enabled = true, preload = true, unloadOnUnmount = false } = options;

  const latestRef = React.useRef({ sound, options });

  React.useEffect(() => {
    latestRef.current = { sound, options };
  }, [sound, options]);

  React.useEffect(() => {
    if (!enabled || !preload) {
      return;
    }
    load(sound);
  }, [sound, enabled, preload]);

  React.useEffect(() => {
    if (!unloadOnUnmount) {
      return;
    }
    const retainedKey = retainSound(sound);
    return () => {
      releaseSoundRetainer(retainedKey);
    };
  }, [sound, unloadOnUnmount]);

  const onPressIn = React.useCallback((event: TEvent) => {
    const { sound: currentSound, options: currentOptions } = latestRef.current;
    if (currentOptions.enabled !== false) {
      trigger('press', currentSound, {
        volume: currentOptions.volume,
        pitchVariation: currentOptions.pitchVariation,
        enabled: currentOptions.enabled,
      });
    }
    currentOptions.onPressIn?.(event);
  }, []);

  const onPressOut = React.useCallback((event: TEvent) => {
    const { sound: currentSound, options: currentOptions } = latestRef.current;
    if (currentOptions.enabled !== false) {
      trigger('release', currentSound, {
        volume: currentOptions.volume,
        pitchVariation: currentOptions.pitchVariation,
        enabled: currentOptions.enabled,
      });
    }
    currentOptions.onPressOut?.(event);
  }, []);

  return React.useMemo(
    () => ({ onPressIn, onPressOut }),
    [onPressIn, onPressOut],
  );
}

// Lower-level imperative React Native hook returning stable `{ press, release }` callbacks.
// Each call can optionally pass per-trigger overrides such as `press({ volume: 0.2 })`.
export function useImperativeButtonSounds(
  sound: SoundInput,
  options: ImperativeButtonSoundsOptions = {},
): UseImperativeButtonSoundsResult {
  const {
    preload = true,
    unloadOnUnmount = false,
    ...triggerDefaults
  } = options;
  const enabled = triggerDefaults.enabled ?? true;

  const latestRef = React.useRef({ sound, triggerDefaults });

  React.useEffect(() => {
    latestRef.current = { sound, triggerDefaults };
  }, [sound, triggerDefaults]);

  React.useEffect(() => {
    if (!enabled || !preload) {
      return;
    }
    load(sound);
  }, [sound, enabled, preload]);

  React.useEffect(() => {
    if (!unloadOnUnmount) {
      return;
    }
    const retainedKey = retainSound(sound);
    return () => {
      releaseSoundRetainer(retainedKey);
    };
  }, [sound, unloadOnUnmount]);

  const pressSound = React.useCallback<ButtonSoundTrigger>((override) => {
    const { sound: currentSound, triggerDefaults: defaults } =
      latestRef.current;
    trigger('press', currentSound, resolveTriggerOptions(defaults, override));
  }, []);

  const releaseSound = React.useCallback<ButtonSoundTrigger>((override) => {
    const { sound: currentSound, triggerDefaults: defaults } =
      latestRef.current;
    trigger('release', currentSound, resolveTriggerOptions(defaults, override));
  }, []);

  return React.useMemo(
    () => ({ press: pressSound, release: releaseSound }),
    [pressSound, releaseSound],
  );
}
