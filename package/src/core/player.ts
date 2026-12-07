import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import type { AudioPlayer, AudioSource, AudioStatus } from 'expo-audio';
import { random } from '../utils';
import { resolveClipUrl } from './resolve-url';
import { SPRITE_DATA } from './sprite-data';
import type {
  AudioModeOptions,
  PitchVariation,
  SoundInput,
  SoundPack,
  SoundVariant,
  TriggerOptions,
} from './types';
import { getVariantIds } from './variants';

// Playback engine built on expo-audio (`createAudioPlayer`).
// Pre-sliced `.m4a` clips are pooled per sound so press/release sounds play with zero seek latency
// on normal taps and support overlapping polyphony across rapid presses.

const DEFAULT_VOLUME = 0.5;
const DEFAULT_MAX_LOADED_SOUNDS = 4;
const MIN_PLAYBACK_RATE = 0.1;
const MAX_PLAYBACK_RATE = 2.0;

interface ClipSlot {
  source: AudioSource;
  player: AudioPlayer | null;
  subscription: { remove: () => void } | null;
  playing: boolean;
  needsRewind: boolean;
  rewindPromise: Promise<void> | null;
  playToken: number;
  disposed: boolean;
}

interface VariantPool {
  slots: Array<ClipSlot>;
  lastIndex: number | undefined;
}

interface SoundPool {
  key: string;
  press: VariantPool;
  release: VariantPool;
}

interface PlayerState {
  currentPath: string | undefined;
  globalEnabled: boolean;
  muteGeneration: number;
  maxLoadedSounds: number;
  nextPackId: number;
  packIds: WeakMap<SoundPack, number>;
  registeredSounds: Map<string, SoundPack>;
  pools: Map<string, SoundPool>;
  retainers: Map<string, number>;
  warnedKeys: Set<string>;
}

// The ESM and CJS entry points are separate bundles but share registered packs,
// configuration, and active pools when both are loaded in the same runtime.
const stateKey = Symbol.for('react-native-button-sounds:player');
const shared = globalThis as typeof globalThis & { [stateKey]?: PlayerState };
const state: PlayerState = (shared[stateKey] ??= {
  currentPath: undefined,
  globalEnabled: true,
  muteGeneration: 0,
  maxLoadedSounds: DEFAULT_MAX_LOADED_SOUNDS,
  nextPackId: 1,
  packIds: new WeakMap(),
  registeredSounds: new Map(),
  pools: new Map(),
  retainers: new Map(),
  warnedKeys: new Set(),
});

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function warnOnce(key: string, message: string): void {
  if (state.warnedKeys.has(key)) return;
  state.warnedKeys.add(key);
  console.warn(message);
}

function getPackId(pack: SoundPack): number {
  let id = state.packIds.get(pack);
  if (id === undefined) {
    id = state.nextPackId;
    state.nextPackId += 1;
    state.packIds.set(pack, id);
  }
  return id;
}

function isKnownSound(name: string): name is keyof typeof SPRITE_DATA {
  return Object.hasOwn(SPRITE_DATA, name);
}

function isSoundPack(sound: SoundInput): sound is SoundPack {
  return typeof sound === 'object' && sound !== null;
}

function buildRemotePack(
  name: keyof typeof SPRITE_DATA,
  baseUrl: string,
): SoundPack {
  const spriteMap = SPRITE_DATA[name];
  const press = getVariantIds(spriteMap, 'press').map((id) => ({
    uri: resolveClipUrl(name, id, baseUrl),
  }));
  const release = getVariantIds(spriteMap, 'release').map((id) => ({
    uri: resolveClipUrl(name, id, baseUrl),
  }));
  return { name, press, release };
}

function resolveSound(
  sound: SoundInput,
): { key: string; pack: SoundPack } | null {
  if (isSoundPack(sound)) {
    return {
      key: `pack:${getPackId(sound)}`,
      pack: sound,
    };
  }

  const registered = state.registeredSounds.get(sound);
  if (registered) {
    return {
      key: `pack:${getPackId(registered)}`,
      pack: registered,
    };
  }

  if (!isKnownSound(sound)) {
    const unknownName: string = sound;
    warnOnce(
      `unknown:${unknownName}`,
      `[react-native-button-sounds] Unknown sound name: "${unknownName}"`,
    );
    return null;
  }

  if (typeof state.currentPath === 'string' && state.currentPath.length > 0) {
    return {
      key: `remote:${sound}::${state.currentPath}`,
      pack: buildRemotePack(sound, state.currentPath),
    };
  }

  warnOnce(
    `unregistered:${sound}`,
    `[react-native-button-sounds] Sound "${sound}" is not registered. Import it from "react-native-button-sounds/sounds/${sound}" and pass it directly or call registerSounds([...]), or configure setPath(baseUrl) for self-hosted clips.`,
  );
  return null;
}

function startRewind(slot: ClipSlot): Promise<void> {
  if (slot.disposed || !slot.player) return Promise.resolve();
  if (slot.rewindPromise) return slot.rewindPromise;

  const tokenAtStart = slot.playToken;
  const promise = Promise.resolve(slot.player.seekTo(0)).then(
    () => {
      if (slot.rewindPromise === promise) {
        slot.rewindPromise = null;
      }
      if (!slot.disposed && slot.playToken === tokenAtStart) {
        slot.needsRewind = false;
      }
    },
    () => {
      // Progressive enhancement: ignore rewind failures.
      if (slot.rewindPromise === promise) {
        slot.rewindPromise = null;
      }
    },
  );

  slot.rewindPromise = promise;
  return promise;
}

function createSlot(source: AudioSource): ClipSlot {
  const slot: ClipSlot = {
    source,
    player: null,
    subscription: null,
    playing: false,
    needsRewind: false,
    rewindPromise: null,
    playToken: 0,
    disposed: false,
  };

  try {
    const player = createAudioPlayer(source, {
      updateInterval: 500,
      keepAudioSessionActive: false,
      allowsExternalPlayback: false,
    });
    player.shouldCorrectPitch = false;
    slot.player = player;

    if (typeof player.addListener === 'function') {
      slot.subscription = player.addListener(
        'playbackStatusUpdate',
        (status: AudioStatus) => {
          if (slot.disposed) return;
          if (status.didJustFinish) {
            slot.playing = false;
            void startRewind(slot);
          } else if (
            status.error != null ||
            (!status.playing && !status.isBuffering && status.currentTime > 0)
          ) {
            slot.playing = false;
          }
        },
      );
    }
  } catch {
    // Progressive enhancement: ignore native audio creation failures.
  }

  return slot;
}

function disposeSlot(slot: ClipSlot): void {
  if (slot.disposed) return;
  slot.disposed = true;
  slot.playing = false;
  slot.rewindPromise = null;

  try {
    slot.subscription?.remove();
  } catch {
    // Ignore listener cleanup errors.
  }
  slot.subscription = null;

  const player = slot.player;
  slot.player = null;
  if (!player) return;

  try {
    player.pause();
  } catch {
    // Ignore pause errors during disposal.
  }
  try {
    player.remove();
  } catch {
    // Ignore remove errors during disposal.
  }
  try {
    const releasable = player as AudioPlayer & { release?: () => void };
    releasable.release?.();
  } catch {
    // Ignore release errors during disposal.
  }
}

function disposePool(pool: SoundPool): void {
  for (const slot of pool.press.slots) {
    disposeSlot(slot);
  }
  for (const slot of pool.release.slots) {
    disposeSlot(slot);
  }
}

function evictIfNeeded(protectedKey?: string): void {
  while (state.pools.size > state.maxLoadedSounds) {
    let victimKey: string | undefined;
    for (const key of state.pools.keys()) {
      if (key !== protectedKey && (state.retainers.get(key) ?? 0) === 0) {
        victimKey = key;
        break;
      }
    }
    if (!victimKey) break;

    const victim = state.pools.get(victimKey);
    state.pools.delete(victimKey);
    if (victim) {
      disposePool(victim);
    }
  }
}

function getOrCreatePool(key: string, pack: SoundPack): SoundPool {
  const existing = state.pools.get(key);
  if (existing) {
    // Refresh LRU order.
    state.pools.delete(key);
    state.pools.set(key, existing);
    return existing;
  }

  const pool: SoundPool = {
    key,
    press: {
      slots: pack.press.map(createSlot),
      lastIndex: undefined,
    },
    release: {
      slots: pack.release.map(createSlot),
      lastIndex: undefined,
    },
  };

  state.pools.set(key, pool);
  evictIfNeeded(key);
  return pool;
}

function selectSlotIndex(
  variantPool: VariantPool,
  sampleIndex?: number,
): number {
  const { slots, lastIndex } = variantPool;
  if (slots.length === 0) return -1;

  if (typeof sampleIndex === 'number' && Number.isFinite(sampleIndex)) {
    const intIndex = Math.trunc(sampleIndex);
    return ((intIndex % slots.length) + slots.length) % slots.length;
  }

  // Prefer completely idle, already-rewound slots for zero-latency synchronous playback.
  const readyIdle: Array<number> = [];
  const idle: Array<number> = [];

  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (!slot || slot.disposed || !slot.player) continue;
    if (!slot.playing) {
      idle.push(i);
      if (!slot.needsRewind && !slot.rewindPromise) {
        readyIdle.push(i);
      }
    }
  }

  const tier =
    readyIdle.length > 0
      ? readyIdle
      : idle.length > 0
        ? idle
        : slots.map((_, index) => index);

  const candidates =
    tier.length > 1 && lastIndex !== undefined
      ? tier.filter((index) => index !== lastIndex)
      : tier;

  const chosenPool = candidates.length > 0 ? candidates : tier;
  const picked = chosenPool[Math.floor(Math.random() * chosenPool.length)];
  return picked ?? 0;
}

function applyParamsAndPlay(
  slot: ClipSlot,
  volume: number,
  playbackRate: number | undefined,
): void {
  const player = slot.player;
  if (!player || slot.disposed) return;

  try {
    player.volume = Number.isFinite(volume)
      ? clamp(volume, 0, 1)
      : DEFAULT_VOLUME;

    if (typeof playbackRate === 'number' && Number.isFinite(playbackRate)) {
      const clampedRate = clamp(
        playbackRate,
        MIN_PLAYBACK_RATE,
        MAX_PLAYBACK_RATE,
      );
      player.shouldCorrectPitch = false;
      player.setPlaybackRate(clampedRate);
    } else if (player.playbackRate !== 1) {
      player.shouldCorrectPitch = false;
      player.setPlaybackRate(1);
    }

    slot.playing = true;
    slot.needsRewind = true;
    player.play();
  } catch {
    slot.playing = false;
  }
}

function playSlot(
  slot: ClipSlot,
  volume: number,
  playbackRate: number | undefined,
): void {
  const player = slot.player;
  if (!player || slot.disposed) return;

  slot.playToken += 1;
  const myToken = slot.playToken;
  const myMuteGeneration = state.muteGeneration;

  if (!slot.playing && !slot.needsRewind && !slot.rewindPromise) {
    applyParamsAndPlay(slot, volume, playbackRate);
    return;
  }

  const seekPromise = slot.playing
    ? Promise.resolve(player.seekTo(0))
    : (slot.rewindPromise ?? Promise.resolve(player.seekTo(0)));

  void seekPromise
    .then(() => {
      if (slot.disposed || slot.playToken !== myToken) return;
      slot.needsRewind = false;
      if (!state.globalEnabled || state.muteGeneration !== myMuteGeneration) {
        return;
      }
      applyParamsAndPlay(slot, volume, playbackRate);
    })
    .catch(() => {
      // Progressive enhancement: ignore seek/playback errors.
    });
}

// Resolve a pitchVariation setting into a concrete playbackRate.
export function pitchToRate(
  pitchVariation: PitchVariation | undefined,
): number | undefined {
  if (pitchVariation == null) return undefined;
  const [min, max] = Array.isArray(pitchVariation)
    ? pitchVariation
    : [1 - pitchVariation, 1 + pitchVariation];
  return random(min, max, { rounded: false });
}

// Register a SoundPack so it can be referenced by its `name` string (e.g. `press('uhk-soft')`).
export function registerSound(pack: SoundPack): void {
  state.registeredSounds.set(pack.name, pack);
}

// Register multiple SoundPacks at once so their names can be used globally.
export function registerSounds(packs: ReadonlyArray<SoundPack>): void {
  for (const pack of packs) {
    registerSound(pack);
  }
}

// Remove a registered SoundPack by name and unload its pool if no other registered name references the same pack.
export function unregisterSound(name: string): void {
  const pack = state.registeredSounds.get(name);
  if (!pack) return;
  state.registeredSounds.delete(name);

  for (const other of state.registeredSounds.values()) {
    if (other === pack) return;
  }

  const key = `pack:${getPackId(pack)}`;
  const pool = state.pools.get(key);
  if (!pool) return;
  state.pools.delete(key);
  state.retainers.delete(key);
  disposePool(pool);
}

// Override the base URL used to resolve self-hosted `.m4a` clip files for unregistered string sound names.
export function setPath(path: string | undefined): void {
  state.currentPath = path && path.length > 0 ? path : undefined;
}

// The current self-hosted base URL, or undefined when unset.
export function getPath(): string | undefined {
  return state.currentPath;
}

// Enable or disable all button sounds globally (e.g. user Settings mute toggle or active mic recording).
export function setEnabled(enabled: boolean): void {
  state.globalEnabled = enabled;
  if (!enabled) {
    state.muteGeneration += 1;
  }
}

// Whether button sounds are globally enabled.
export function isEnabled(): boolean {
  return state.globalEnabled;
}

// Configure the maximum number of sound pools kept loaded simultaneously (LRU eviction).
// Defaults to 4 to stay well within Android's native ExoPlayer / MediaSession limits.
export function setMaxLoadedSounds(max: number): void {
  if (!Number.isFinite(max) || max < 1) {
    state.maxLoadedSounds = 1;
  } else {
    state.maxLoadedSounds = Math.floor(max);
  }
  evictIfNeeded();
}

// The current maximum number of simultaneously loaded sound pools.
export function getMaxLoadedSounds(): number {
  return state.maxLoadedSounds;
}

// Opt-in helper to configure `expo-audio`'s audio session for UI sound effects.
// Defaults to respecting the hardware silent switch (`playsInSilentMode: false`) and mixing cleanly (`interruptionMode: 'mixWithOthers'`).
// Call explicitly at app startup if desired; never invoked automatically so existing recording/playback sessions aren't disturbed.
export async function configureAudioMode(
  options: AudioModeOptions = {},
): Promise<void> {
  try {
    await setAudioModeAsync({
      playsInSilentMode: false,
      interruptionMode: 'mixWithOthers',
      ...options,
    });
  } catch {
    // Progressive enhancement: ignore audio session configuration failures.
  }
}

// Preload a sound's clip players so the first press/release plays immediately.
export function load(sound: SoundInput): void {
  const resolved = resolveSound(sound);
  if (!resolved) return;
  getOrCreatePool(resolved.key, resolved.pack);
}

// Dispose and remove a single sound's loaded clip players.
export function unload(sound: SoundInput): void {
  const resolved = resolveSound(sound);
  if (!resolved) return;
  const pool = state.pools.get(resolved.key);
  if (!pool) return;
  state.pools.delete(resolved.key);
  state.retainers.delete(resolved.key);
  disposePool(pool);
}

// Dispose and remove all loaded clip players across every sound.
export function unloadAll(): void {
  for (const pool of state.pools.values()) {
    disposePool(pool);
  }
  state.pools.clear();
  state.retainers.clear();
}

// Internal helper for ref-counted hook unmount cleanup. Returns a retained pool key if resolved.
export function retainSound(sound: SoundInput): string | null {
  const resolved = resolveSound(sound);
  if (!resolved) return null;
  state.retainers.set(
    resolved.key,
    (state.retainers.get(resolved.key) ?? 0) + 1,
  );
  return resolved.key;
}

// Release a previously retained pool key; unloads the pool once no mounted hook retains it.
export function releaseSoundRetainer(key: string | null): void {
  if (!key) return;
  const current = state.retainers.get(key) ?? 0;
  if (current <= 1) {
    state.retainers.delete(key);
    const pool = state.pools.get(key);
    if (pool) {
      state.pools.delete(key);
      disposePool(pool);
    }
  } else {
    state.retainers.set(key, current - 1);
  }
}

// Play a sample of the given variant (`'press'` or `'release'`) for a sound.
export function trigger(
  variant: SoundVariant,
  sound: SoundInput,
  options: TriggerOptions = {},
): void {
  if (!state.globalEnabled || options.enabled === false) return;

  const resolved = resolveSound(sound);
  if (!resolved) return;

  const {
    sampleIndex,
    volume = DEFAULT_VOLUME,
    playbackRate,
    pitchVariation,
  } = options;

  const pool = getOrCreatePool(resolved.key, resolved.pack);
  const variantPool = variant === 'press' ? pool.press : pool.release;
  const index = selectSlotIndex(variantPool, sampleIndex);
  if (index < 0) return;

  const slot = variantPool.slots[index];
  if (!slot || slot.disposed) return;

  variantPool.lastIndex = index;

  const effectiveRate =
    typeof playbackRate === 'number'
      ? playbackRate
      : pitchToRate(pitchVariation);

  playSlot(slot, volume, effectiveRate);
}

// Test-only helper to reset all module-level state cleanly between test cases.
export function __resetForTests(): void {
  unloadAll();
  state.registeredSounds.clear();
  state.warnedKeys.clear();
  state.currentPath = undefined;
  state.globalEnabled = true;
  state.muteGeneration = 0;
  state.maxLoadedSounds = DEFAULT_MAX_LOADED_SOUNDS;
}
