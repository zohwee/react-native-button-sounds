// @vitest-environment happy-dom

import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GestureResponderEvent } from 'react-native';

interface HookMockPlayer {
  volume: number;
  playbackRate: number;
  shouldCorrectPitch: boolean;
  playCalls: number;
  rateCalls: Array<Array<unknown>>;
  releaseCalls: number;
}

const mocks = vi.hoisted(() => {
  const players: Array<HookMockPlayer> = [];

  const createAudioPlayer = vi.fn(() => {
    const record: HookMockPlayer = {
      volume: 1,
      playbackRate: 1,
      shouldCorrectPitch: true,
      playCalls: 0,
      rateCalls: [],
      releaseCalls: 0,
    };

    players.push(record);
    return {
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
      },
      pause() {},
      seekTo() {
        return Promise.resolve();
      },
      setPlaybackRate(...args: Array<unknown>) {
        record.rateCalls.push(args);
        if (typeof args[0] === 'number') {
          record.playbackRate = args[0];
        }
      },
      remove() {},
      release() {
        record.releaseCalls += 1;
      },
      addListener() {
        return { remove() {} };
      },
    };
  });

  return { players, createAudioPlayer };
});

vi.mock('expo-audio', () => ({
  createAudioPlayer: mocks.createAudioPlayer,
  setAudioModeAsync: vi.fn(() => Promise.resolve()),
}));

import { __resetForTests } from '../src/core/player';
import {
  useButtonSounds,
  useImperativeButtonSounds,
  type SoundPack,
} from '../src/react';

function makePack(name = 'hook-pack'): SoundPack {
  return {
    name,
    press: [1],
    release: [2],
  };
}

function fakePressEvent(): GestureResponderEvent {
  return {
    nativeEvent: { identifier: 1 },
  } as unknown as GestureResponderEvent;
}

describe('useButtonSounds', () => {
  beforeEach(() => {
    __resetForTests();
    mocks.players.length = 0;
    mocks.createAudioPlayer.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it('preloads on mount, returns stable handlers, and triggers press/release with user callbacks', () => {
    const pack = makePack('declarative');
    const userPressIn = vi.fn();
    const userPressOut = vi.fn();

    const { result, rerender } = renderHook(
      ({ volume }: { volume: number }) =>
        useButtonSounds(pack, {
          volume,
          pitchVariation: [0.85, 1.15],
          onPressIn: userPressIn,
          onPressOut: userPressOut,
        }),
      { initialProps: { volume: 0.4 } },
    );

    expect(mocks.createAudioPlayer).toHaveBeenCalledTimes(2);
    const firstResult = result.current;

    const downEvent = fakePressEvent();
    const upEvent = fakePressEvent();
    act(() => {
      result.current.onPressIn(downEvent);
      result.current.onPressOut(upEvent);
    });

    expect(userPressIn).toHaveBeenCalledWith(downEvent);
    expect(userPressOut).toHaveBeenCalledWith(upEvent);

    const pressPlayer = mocks.players[0];
    const releasePlayer = mocks.players[1];
    expect(pressPlayer?.playCalls).toBe(1);
    expect(pressPlayer?.volume).toBe(0.4);
    expect(releasePlayer?.playCalls).toBe(1);
    expect(releasePlayer?.volume).toBe(0.4);

    const pressRate = pressPlayer?.rateCalls[0]?.[0] as number;
    expect(pressRate).toBeGreaterThanOrEqual(0.85);
    expect(pressRate).toBeLessThanOrEqual(1.15);

    rerender({ volume: 0.7 });
    expect(result.current).toBe(firstResult);
    expect(result.current.onPressIn).toBe(firstResult.onPressIn);
    expect(result.current.onPressOut).toBe(firstResult.onPressOut);
  });

  it('supports numeric pitchVariation range', () => {
    const pack = makePack('numeric-pitch');
    const { result } = renderHook(() =>
      useButtonSounds(pack, { pitchVariation: 0.2 }),
    );

    act(() => {
      result.current.onPressIn(fakePressEvent());
    });

    const rate = mocks.players[0]?.rateCalls[0]?.[0] as number;
    expect(rate).toBeGreaterThanOrEqual(0.8);
    expect(rate).toBeLessThanOrEqual(1.2);
  });

  it('skips preload and sound playback when enabled is false, while still firing user handlers', () => {
    const pack = makePack('disabled');
    const userPressIn = vi.fn();
    const userPressOut = vi.fn();

    const { result } = renderHook(() =>
      useButtonSounds(pack, {
        enabled: false,
        onPressIn: userPressIn,
        onPressOut: userPressOut,
      }),
    );

    expect(mocks.createAudioPlayer).not.toHaveBeenCalled();

    const downEvent = fakePressEvent();
    const upEvent = fakePressEvent();
    act(() => {
      result.current.onPressIn(downEvent);
      result.current.onPressOut(upEvent);
    });

    expect(mocks.createAudioPlayer).not.toHaveBeenCalled();
    expect(userPressIn).toHaveBeenCalledWith(downEvent);
    expect(userPressOut).toHaveBeenCalledWith(upEvent);
  });

  it('skips preload on mount when preload is false', () => {
    const pack = makePack('lazy-load');
    const { result } = renderHook(() =>
      useButtonSounds(pack, { preload: false }),
    );

    expect(mocks.createAudioPlayer).not.toHaveBeenCalled();

    act(() => {
      result.current.onPressIn(fakePressEvent());
    });
    expect(mocks.createAudioPlayer).toHaveBeenCalledTimes(2);
    expect(mocks.players[0]?.playCalls).toBe(1);
  });

  it('uses ref-counted unloadOnUnmount across sibling hooks', () => {
    const pack = makePack('shared-unmount');
    const hookA = renderHook(() =>
      useButtonSounds(pack, { unloadOnUnmount: true }),
    );
    const hookB = renderHook(() =>
      useButtonSounds(pack, { unloadOnUnmount: true }),
    );

    expect(mocks.createAudioPlayer).toHaveBeenCalledTimes(2);

    hookA.unmount();
    expect(mocks.players[0]?.releaseCalls).toBe(0);
    expect(mocks.players[1]?.releaseCalls).toBe(0);

    hookB.unmount();
    expect(mocks.players[0]?.releaseCalls).toBe(1);
    expect(mocks.players[1]?.releaseCalls).toBe(1);
  });
});

describe('useImperativeButtonSounds', () => {
  beforeEach(() => {
    __resetForTests();
    mocks.players.length = 0;
    mocks.createAudioPlayer.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it('supports imperative overrides and ignores React Native event objects', () => {
    const pack = makePack('imperative');
    const { result, unmount } = renderHook(() =>
      useImperativeButtonSounds(pack, {
        volume: 0.6,
        unloadOnUnmount: true,
      }),
    );

    expect(mocks.createAudioPlayer).toHaveBeenCalledTimes(2);

    // Passing a GestureResponderEvent directly should keep hook defaults.
    act(() => {
      result.current.press(fakePressEvent());
    });
    expect(mocks.players[0]?.playCalls).toBe(1);
    expect(mocks.players[0]?.volume).toBe(0.6);

    // Passing TriggerOptions should override hook defaults.
    act(() => {
      result.current.release({ volume: 0.2, pitchVariation: [1.1, 1.1] });
    });
    expect(mocks.players[1]?.playCalls).toBe(1);
    expect(mocks.players[1]?.volume).toBe(0.2);
    expect(mocks.players[1]?.rateCalls).toEqual([[1.1]]);

    unmount();
    expect(mocks.players[0]?.releaseCalls).toBe(1);
    expect(mocks.players[1]?.releaseCalls).toBe(1);
  });

  it('respects enabled: false in useImperativeButtonSounds', () => {
    const pack = makePack('imperative-disabled');
    const { result } = renderHook(() =>
      useImperativeButtonSounds(pack, { enabled: false }),
    );

    expect(mocks.createAudioPlayer).not.toHaveBeenCalled();

    act(() => {
      result.current.press();
      result.current.release();
    });

    expect(mocks.createAudioPlayer).not.toHaveBeenCalled();
  });
});
