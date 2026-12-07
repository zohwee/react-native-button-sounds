import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioStatus } from 'expo-audio';

interface MockPlayerRecord {
  source: unknown;
  options: unknown;
  volume: number;
  playbackRate: number;
  shouldCorrectPitch: boolean;
  playCalls: number;
  pauseCalls: number;
  seekCalls: Array<number>;
  rateCalls: Array<Array<unknown>>;
  removeCalls: number;
  releaseCalls: number;
  unsubscribed: boolean;
  throwOnPlay: boolean;
  throwOnSeek: boolean;
  pendingSeekResolvers: Array<() => void>;
  deferSeek: boolean;
  emitStatus: (partial: Partial<AudioStatus>) => void;
  flushNextSeek: () => Promise<void>;
}

const mocks = vi.hoisted(() => {
  const players: Array<MockPlayerRecord> = [];
  let shouldThrowOnCreate = false;
  let createCallFilter: ((source: unknown) => boolean) | null = null;
  let setAudioModeShouldThrow = false;

  const createAudioPlayer = vi.fn((source: unknown, options: unknown) => {
    if (
      shouldThrowOnCreate &&
      (!createCallFilter || createCallFilter(source))
    ) {
      throw new Error('createAudioPlayer failed');
    }

    const listeners = new Set<(status: AudioStatus) => void>();
    const record: MockPlayerRecord = {
      source,
      options,
      volume: 1,
      playbackRate: 1,
      shouldCorrectPitch: true,
      playCalls: 0,
      pauseCalls: 0,
      seekCalls: [],
      rateCalls: [],
      removeCalls: 0,
      releaseCalls: 0,
      unsubscribed: false,
      throwOnPlay: false,
      throwOnSeek: false,
      pendingSeekResolvers: [],
      deferSeek: false,
      emitStatus(partial: Partial<AudioStatus>) {
        const fullStatus: AudioStatus = {
          id: 'mock-player',
          currentTime: 0,
          playbackState: 'ready',
          timeControlStatus: 'paused',
          reasonForWaitingToPlay: '',
          mute: false,
          duration: 0.19,
          playing: false,
          loop: false,
          didJustFinish: false,
          isBuffering: false,
          isLoaded: true,
          playbackRate: record.playbackRate,
          shouldCorrectPitch: record.shouldCorrectPitch,
          isLive: false,
          currentOffsetFromLive: null,
          error: null,
          ...partial,
        };
        for (const listener of listeners) {
          listener(fullStatus);
        }
      },
      async flushNextSeek() {
        const resolver = record.pendingSeekResolvers.shift();
        resolver?.();
        await Promise.resolve();
        await Promise.resolve();
      },
    };

    const playerObj = {
      get volume() {
        return record.volume;
      },
      set volume(v: number) {
        record.volume = v;
      },
      get playbackRate() {
        return record.playbackRate;
      },
      set playbackRate(r: number) {
        record.playbackRate = r;
      },
      get shouldCorrectPitch() {
        return record.shouldCorrectPitch;
      },
      set shouldCorrectPitch(val: boolean) {
        record.shouldCorrectPitch = val;
      },
      play() {
        record.playCalls += 1;
        if (record.throwOnPlay) {
          throw new Error('play failed');
        }
      },
      pause() {
        record.pauseCalls += 1;
      },
      seekTo(seconds: number) {
        record.seekCalls.push(seconds);
        if (record.throwOnSeek) {
          return Promise.reject(new Error('seek failed'));
        }
        if (record.deferSeek) {
          return new Promise<void>((resolve) => {
            record.pendingSeekResolvers.push(resolve);
          });
        }
        return Promise.resolve();
      },
      setPlaybackRate(...args: Array<unknown>) {
        record.rateCalls.push(args);
        if (typeof args[0] === 'number') {
          record.playbackRate = args[0];
        }
      },
      remove() {
        record.removeCalls += 1;
      },
      release() {
        record.releaseCalls += 1;
      },
      addListener(_event: string, listener: (status: AudioStatus) => void) {
        listeners.add(listener);
        return {
          remove() {
            record.unsubscribed = true;
            listeners.delete(listener);
          },
        };
      },
    };

    players.push(record);
    return playerObj;
  });

  const setAudioModeAsync = vi.fn(() => {
    if (setAudioModeShouldThrow) {
      return Promise.reject(new Error('setAudioModeAsync failed'));
    }
    return Promise.resolve();
  });

  return {
    players,
    createAudioPlayer,
    setAudioModeAsync,
    setCreateError(enabled: boolean, filter?: (source: unknown) => boolean) {
      shouldThrowOnCreate = enabled;
      createCallFilter = filter ?? null;
    },
    setAudioModeError(enabled: boolean) {
      setAudioModeShouldThrow = enabled;
    },
  };
});

vi.mock('expo-audio', () => ({
  createAudioPlayer: mocks.createAudioPlayer,
  setAudioModeAsync: mocks.setAudioModeAsync,
}));

import ButtonSounds, {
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
  press,
  registerSound,
  registerSounds,
  release,
  resolveClipUrl,
  resolveSampleIndex,
  setEnabled,
  setMaxLoadedSounds,
  setPath,
  unload,
  unloadAll,
  unregisterSound,
} from '../src/index';
import type { SoundName, SoundPack } from '../src/index';
import {
  __resetForTests,
  releaseSoundRetainer,
  retainSound,
} from '../src/core/player';

function makePack(
  name = 'test-pack',
  pressCount = 2,
  releaseCount = 2,
): SoundPack {
  return {
    name,
    press: Array.from({ length: pressCount }, (_, i) => i + 100),
    release: Array.from({ length: releaseCount }, (_, i) => i + 200),
  };
}

describe('button-sounds expo-audio engine', () => {
  beforeEach(() => {
    __resetForTests();
    mocks.players.length = 0;
    mocks.createAudioPlayer.mockClear();
    mocks.setAudioModeAsync.mockClear();
    mocks.setCreateError(false);
    mocks.setAudioModeError(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes the public API on both named exports and default namespace', () => {
    expect(typeof ButtonSounds.press).toBe('function');
    expect(typeof ButtonSounds.release).toBe('function');
    expect(typeof ButtonSounds.load).toBe('function');
    expect(typeof ButtonSounds.unload).toBe('function');
    expect(typeof ButtonSounds.unloadAll).toBe('function');
    expect(typeof ButtonSounds.registerSound).toBe('function');
    expect(typeof ButtonSounds.registerSounds).toBe('function');
    expect(typeof ButtonSounds.unregisterSound).toBe('function');
    expect(typeof ButtonSounds.setPath).toBe('function');
    expect(typeof ButtonSounds.getPath).toBe('function');
    expect(typeof ButtonSounds.setEnabled).toBe('function');
    expect(typeof ButtonSounds.isEnabled).toBe('function');
    expect(typeof ButtonSounds.setMaxLoadedSounds).toBe('function');
    expect(typeof ButtonSounds.getMaxLoadedSounds).toBe('function');
    expect(typeof ButtonSounds.configureAudioMode).toBe('function');
    expect(SOUND_NAMES).toContain(DEFAULT_NAME);
    expect(CLIP_FORMAT).toBe('m4a');
  });

  it('loads each clip once with safe defaults and shouldCorrectPitch=false', () => {
    const pack = makePack('pack-load', 2, 3);
    load(pack);
    load(pack);

    expect(mocks.createAudioPlayer).toHaveBeenCalledTimes(5);
    expect(mocks.players.map((p) => p.source)).toEqual([
      100, 101, 200, 201, 202,
    ]);
    for (const player of mocks.players) {
      expect(player.options).toEqual({
        updateInterval: 500,
        keepAudioSessionActive: false,
        allowsExternalPlayback: false,
      });
      expect(player.shouldCorrectPitch).toBe(false);
    }
  });

  it('plays fast-path synchronously on fresh slots and clamps volume and playbackRate', async () => {
    const pack = makePack('fast-path', 1, 1);

    press(pack, { volume: 1.5, playbackRate: 3.5 });
    const pressPlayer = mocks.players[0];
    expect(pressPlayer?.playCalls).toBe(1);
    expect(pressPlayer?.seekCalls).toHaveLength(0);
    expect(pressPlayer?.volume).toBe(1);
    expect(pressPlayer?.shouldCorrectPitch).toBe(false);
    expect(pressPlayer?.rateCalls).toEqual([[2]]);

    // Finish and rewind in background, then trigger again without playbackRate -> resets rate to 1.
    pressPlayer?.emitStatus({ didJustFinish: true, currentTime: 0.19 });
    await Promise.resolve();
    expect(pressPlayer?.seekCalls).toEqual([0]);

    press(pack, { volume: -0.5 });
    expect(pressPlayer?.playCalls).toBe(2);
    expect(pressPlayer?.volume).toBe(0);
    expect(pressPlayer?.rateCalls).toEqual([[2], [1]]);
  });

  it('clamps low playbackRate to Android minimum 0.1 and passes a single arg', () => {
    const pack = makePack('min-rate', 1, 1);
    release(pack, { playbackRate: 0.01 });

    const releasePlayer = mocks.players[1];
    expect(releasePlayer?.rateCalls).toEqual([[0.1]]);
    expect(releasePlayer?.rateCalls[0]).toHaveLength(1);
  });

  it('ignores transient !playing status updates while buffering or at t=0', async () => {
    const pack = makePack('transient-status', 1, 1);
    press(pack, { sampleIndex: 0 });
    const player = mocks.players[0];
    expect(player?.playCalls).toBe(1);

    // Buffering / initial frame notifications should not prematurely mark the slot idle.
    player?.emitStatus({
      playing: false,
      isBuffering: true,
      currentTime: 0.05,
    });
    player?.emitStatus({ playing: false, isBuffering: false, currentTime: 0 });

    // Re-triggering while still playing must seekTo(0) before calling play().
    press(pack, { sampleIndex: 0 });
    expect(player?.seekCalls).toEqual([0]);
    await Promise.resolve();
    expect(player?.playCalls).toBe(2);
  });

  it('protects overlapping seek-to-play calls with playToken so only latest plays', async () => {
    const pack = makePack('token-race', 1, 1);
    load(pack);
    const player = mocks.players[0];
    if (!player) throw new Error('Expected player');

    player.deferSeek = true;

    // First play is synchronous fast path.
    press(pack, { sampleIndex: 0, volume: 0.3 });
    expect(player.playCalls).toBe(1);

    // Second and third triggers overlap while seekTo(0) is pending.
    press(pack, { sampleIndex: 0, volume: 0.4 });
    press(pack, { sampleIndex: 0, volume: 0.9 });

    expect(player.seekCalls).toEqual([0, 0]);
    await player.flushNextSeek();
    // Stale token 2 must NOT play.
    expect(player.playCalls).toBe(1);

    await player.flushNextSeek();
    // Latest token 3 plays with volume 0.9.
    expect(player.playCalls).toBe(2);
    expect(player.volume).toBe(0.9);
  });

  it('prefers idle rewound slots and avoids immediate repeats during rapid taps', () => {
    const pack = makePack('polyphony', 3, 1);
    load(pack);

    // Trigger 3 consecutive presses without finishing; each press should land on a distinct idle slot.
    press(pack);
    press(pack);
    press(pack);

    const playCounts = mocks.players.slice(0, 3).map((p) => p.playCalls);
    expect(playCounts).toEqual([1, 1, 1]);
  });

  it('picks deterministic sampleIndex with wraparound including negative indices', () => {
    const pack = makePack('wrap', 3, 2);
    press(pack, { sampleIndex: 0 });
    press(pack, { sampleIndex: 4 }); // 4 % 3 === 1
    press(pack, { sampleIndex: -1 }); // (-1 % 3 + 3) % 3 === 2

    expect(mocks.players.slice(0, 3).map((p) => p.playCalls)).toEqual([
      1, 1, 1,
    ]);
  });

  it('supports sample metadata helpers', () => {
    const spriteMap = SPRITE_DATA['uhk-soft'];
    expect(getVariantIds(spriteMap, 'press')).toEqual([
      'down1',
      'down2',
      'down3',
      'down4',
      'down5',
      'down6',
    ]);
    expect(getVariantIds(spriteMap, 'release')[0]).toBe('up1');
    expect(pickSampleId(spriteMap, 'press', 0)).toBe('down1');
    expect(pickSampleId(spriteMap, 'press', 6)).toBe('down1');
    expect(getVariantIds(spriteMap, 'release')).toContain(
      pickSampleId(spriteMap, 'release'),
    );

    expect(resolveSampleIndex(0, 0)).toBe(-1);
    expect(resolveSampleIndex(1)).toBe(0);
    expect(resolveSampleIndex(4, -1)).toBe(3);
    for (let i = 0; i < 20; i += 1) {
      expect(resolveSampleIndex(3, undefined, 1)).not.toBe(1);
    }
  });

  it('shares a single pool across direct SoundPack and registered name and cleans up on unregisterSound', () => {
    const pack = makePack('uhk-soft', 2, 2);
    registerSound(pack);

    load(pack);
    press('uhk-soft');
    // Still only 4 players created because direct pack and registered name share the same pool.
    expect(mocks.createAudioPlayer).toHaveBeenCalledTimes(4);

    unregisterSound('uhk-soft');
    for (const player of mocks.players) {
      expect(player.unsubscribed).toBe(true);
      expect(player.pauseCalls).toBe(1);
      expect(player.removeCalls).toBe(1);
      expect(player.releaseCalls).toBe(1);
    }
  });

  it('registers multiple sounds with registerSounds', () => {
    const a = makePack('sound-a', 1, 1);
    const b = makePack('sound-b', 1, 1);
    registerSounds([a, b]);

    press('sound-a' as SoundName);
    release('sound-b' as SoundName);

    expect(mocks.createAudioPlayer).toHaveBeenCalledTimes(4);
    expect(mocks.players[0]?.playCalls).toBe(1);
    expect(mocks.players[3]?.playCalls).toBe(1);
  });

  it('resolves remote URLs via setPath and resolveClipUrl', () => {
    expect(resolveClipUrl('uhk-soft', 'down1', 'https://cdn.example.com')).toBe(
      'https://cdn.example.com/uhk-soft/down1.m4a',
    );
    expect(
      resolveClipUrl('uhk-soft', 'up2', 'https://cdn.example.com/clips/'),
    ).toBe('https://cdn.example.com/clips/uhk-soft/up2.m4a');

    setPath('https://cdn.example.com/clips');
    expect(getPath()).toBe('https://cdn.example.com/clips');

    load('uhk-soft');
    expect(mocks.createAudioPlayer).toHaveBeenCalledTimes(12);
    expect(mocks.players[0]?.source).toEqual({
      uri: 'https://cdn.example.com/clips/uhk-soft/down1.m4a',
    });
    expect(mocks.players[6]?.source).toEqual({
      uri: 'https://cdn.example.com/clips/uhk-soft/up1.m4a',
    });

    setPath('');
    expect(getPath()).toBeUndefined();
  });

  it('warns once for unknown or unregistered sound names and no-ops safely', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    load('nope' as SoundName);
    load('nope' as SoundName);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      '[react-native-button-sounds] Unknown sound name: "nope"',
    );

    press('uhk-soft');
    press('uhk-soft');
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenLastCalledWith(
      expect.stringContaining('Sound "uhk-soft" is not registered'),
    );
    expect(mocks.createAudioPlayer).not.toHaveBeenCalled();
  });

  it('respects global setEnabled and per-call enabled flags', () => {
    const pack = makePack('mute-test', 1, 1);
    setEnabled(false);
    expect(isEnabled()).toBe(false);

    press(pack);
    expect(mocks.createAudioPlayer).not.toHaveBeenCalled();

    setEnabled(true);
    expect(isEnabled()).toBe(true);
    press(pack, { enabled: false });
    expect(mocks.createAudioPlayer).not.toHaveBeenCalled();

    press(pack);
    expect(mocks.players[0]?.playCalls).toBe(1);
  });

  it('cancels deferred playback when globally muted while seekTo(0) is pending', async () => {
    const pack = makePack('deferred-mute', 1, 1);
    load(pack);
    const player = mocks.players[0];
    if (!player) throw new Error('Expected player');

    player.deferSeek = true;

    // Initial tap plays synchronously.
    press(pack, { sampleIndex: 0 });
    expect(player.playCalls).toBe(1);

    // Retrigger while playing -> deferred until seekTo(0) resolves.
    press(pack, { sampleIndex: 0 });
    expect(player.seekCalls).toEqual([0]);

    setEnabled(false);
    await player.flushNextSeek();
    expect(player.playCalls).toBe(1);

    // Also verify a mute-then-unmute toggle cancels the stale pre-mute request.
    setEnabled(true);
    press(pack, { sampleIndex: 0 });
    expect(player.seekCalls).toEqual([0, 0]);
    await player.flushNextSeek();
    expect(player.playCalls).toBe(2);

    press(pack, { sampleIndex: 0 });
    expect(player.seekCalls).toEqual([0, 0, 0]);

    setEnabled(false);
    setEnabled(true);
    await player.flushNextSeek();
    expect(player.playCalls).toBe(2);

    // Subsequent fresh presses still play normally once re-enabled.
    press(pack, { sampleIndex: 0 });
    expect(player.seekCalls).toEqual([0, 0, 0, 0]);
    await player.flushNextSeek();
    expect(player.playCalls).toBe(3);
  });

  it('unloads single sound and all sounds cleanly', () => {
    const a = makePack('a', 1, 1);
    const b = makePack('b', 1, 1);
    load(a);
    load(b);

    unload(a);
    expect(mocks.players[0]?.releaseCalls).toBe(1);
    expect(mocks.players[1]?.releaseCalls).toBe(1);
    expect(mocks.players[2]?.releaseCalls).toBe(0);

    unloadAll();
    expect(mocks.players[2]?.releaseCalls).toBe(1);
    expect(mocks.players[3]?.releaseCalls).toBe(1);
  });

  it('evicts least-recently-used unretained pools when exceeding maxLoadedSounds', () => {
    setMaxLoadedSounds(2);
    expect(getMaxLoadedSounds()).toBe(2);

    const a = makePack('lru-a', 1, 1);
    const b = makePack('lru-b', 1, 1);
    const c = makePack('lru-c', 1, 1);

    // Retain `a` so LRU must evict `b` instead of `a` when `c` is loaded.
    load(a);
    const retainedKey = retainSound(a);
    load(b);
    load(c);

    // `a` (players 0..1) retained; `b` (players 2..3) evicted; `c` (players 4..5) active.
    expect(mocks.players[0]?.releaseCalls).toBe(0);
    expect(mocks.players[2]?.releaseCalls).toBe(1);
    expect(mocks.players[3]?.releaseCalls).toBe(1);
    expect(mocks.players[4]?.releaseCalls).toBe(0);

    // Shrinking cap after releasing retainer evicts remaining oldest unretained pools.
    releaseSoundRetainer(retainedKey);
    expect(mocks.players[0]?.releaseCalls).toBe(1);
  });

  it('configures expo-audio mode with silent-switch-respecting defaults', async () => {
    await configureAudioMode();
    expect(mocks.setAudioModeAsync).toHaveBeenCalledWith({
      playsInSilentMode: false,
      interruptionMode: 'mixWithOthers',
    });

    await configureAudioMode({ playsInSilentMode: true });
    expect(mocks.setAudioModeAsync).toHaveBeenLastCalledWith({
      playsInSilentMode: true,
      interruptionMode: 'mixWithOthers',
    });
  });

  it('swallows native audio creation, playback, seek, and mode errors', async () => {
    mocks.setAudioModeError(true);
    await expect(configureAudioMode()).resolves.toBeUndefined();

    // Failing on first clip leaves second clip usable.
    mocks.setCreateError(true, (src) => src === 100);
    const pack = makePack('resilient', 2, 1);
    load(pack);
    expect(() => press(pack)).not.toThrow();
    expect(mocks.players).toHaveLength(2); // 101 and 200 succeeded

    const player = mocks.players[0];
    if (!player) throw new Error('Expected second press player');
    player.throwOnPlay = true;
    expect(() => press(pack)).not.toThrow();

    player.throwOnPlay = false;
    player.throwOnSeek = true;
    player.emitStatus({ didJustFinish: true, currentTime: 0.19 });
    await Promise.resolve();
    expect(() => press(pack)).not.toThrow();
  });
});
