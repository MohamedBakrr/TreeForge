import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlgorithmEvent } from '../../../graphs/core/types';
import { PLAYBACK_SPEED_PRESETS, usePlayback } from './usePlayback';

/**
 * Hook contract: index bookkeeping, clamping, timer-driven auto-advance,
 * speed, and reset-on-new-run. All timer assertions run under fake timers so
 * the 650ms cadence is verified exactly, not approximately.
 */
const events: AlgorithmEvent[] = [
    { type: 'run-started', algorithm: 'bfs', message: 'start' },
    { type: 'frontier-pushed', nodeId: 'A', g: 0, h: null, f: null, frontierSize: 1, message: 'push A' },
    { type: 'frontier-popped', nodeId: 'A', g: 0, h: null, f: null, frontierSize: 0, message: 'pop A' },
    { type: 'run-completed', outcome: 'exhausted', message: 'done' },
];

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

describe('usePlayback', () => {
    it('starts at the initial state before any event', () => {
        const { result } = renderHook(() => usePlayback(events));

        expect(result.current.index).toBe(-1);
        expect(result.current.maxIndex).toBe(3);
        expect(result.current.isAtStart).toBe(true);
        expect(result.current.isAtEnd).toBe(false);
        expect(result.current.isPlaying).toBe(false);
        expect(result.current.state.phase).toBe('ready');
        expect(result.current.state.current).toBeNull();
    });

    it('steps forward and back with clamping at both ends', () => {
        const { result } = renderHook(() => usePlayback(events));

        act(() => result.current.stepForward());
        expect(result.current.index).toBe(0);

        act(() => result.current.stepBack());
        expect(result.current.index).toBe(-1);

        act(() => result.current.stepBack());
        expect(result.current.index).toBe(-1);

        act(() => {
            result.current.stepForward();
            result.current.stepForward();
            result.current.stepForward();
            result.current.stepForward();
        });
        expect(result.current.index).toBe(3);
        expect(result.current.isAtEnd).toBe(true);

        act(() => result.current.stepForward());
        expect(result.current.index).toBe(3);
    });

    it('auto-advances one event per tick at the configured speed and stops at the end', () => {
        const { result } = renderHook(() => usePlayback(events));

        act(() => result.current.togglePlay());
        expect(result.current.isPlaying).toBe(true);

        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms - 1);
        });
        expect(result.current.index).toBe(-1);

        act(() => {
            vi.advanceTimersByTime(1);
        });
        expect(result.current.index).toBe(0);

        // React flushes at most one tick per act(), so advance one cadence at a
        // time — exactly the Workspace auto-advance cadence.
        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms);
        });
        expect(result.current.index).toBe(1);

        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms);
        });
        expect(result.current.index).toBe(2);

        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms);
        });
        expect(result.current.index).toBe(3);
        expect(result.current.isPlaying).toBe(false);

        // No stray ticks once stopped.
        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms * 5);
        });
        expect(result.current.index).toBe(3);
    });

    it('pauses on toggle and resumes from the same index', () => {
        const { result } = renderHook(() => usePlayback(events));

        act(() => result.current.togglePlay());
        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms);
        });
        act(() => result.current.togglePlay());
        expect(result.current.isPlaying).toBe(false);
        expect(result.current.index).toBe(0);

        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms * 4);
        });
        expect(result.current.index).toBe(0);

        act(() => result.current.togglePlay());
        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms);
        });
        expect(result.current.index).toBe(1);
    });

    it('restarts from the beginning when play is pressed at the end', () => {
        const { result } = renderHook(() => usePlayback(events));

        act(() => {
            result.current.stepForward();
            result.current.stepForward();
            result.current.stepForward();
            result.current.stepForward();
        });
        expect(result.current.index).toBe(3);

        act(() => result.current.togglePlay());
        expect(result.current.index).toBe(-1);
        expect(result.current.isPlaying).toBe(true);
    });

    it('honours speed changes for subsequent ticks', () => {
        const { result } = renderHook(() => usePlayback(events));

        act(() => result.current.setSpeed(300));
        expect(result.current.speedMs).toBe(300);

        act(() => result.current.togglePlay());
        act(() => {
            vi.advanceTimersByTime(300);
        });
        expect(result.current.index).toBe(0);
    });

    it('reset returns to the initial state and stops playback', () => {
        const { result } = renderHook(() => usePlayback(events));

        act(() => result.current.togglePlay());
        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms);
        });
        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms);
        });
        expect(result.current.index).toBe(1);

        act(() => result.current.reset());
        expect(result.current.index).toBe(-1);
        expect(result.current.isPlaying).toBe(false);
        expect(result.current.state.phase).toBe('ready');
    });

    it('a new event list resets index and playback', () => {
        const { result, rerender } = renderHook(
            ({ list }) => usePlayback(list),
            { initialProps: { list: events } },
        );

        act(() => {
            result.current.stepForward();
            result.current.stepForward();
        });
        expect(result.current.index).toBe(1);

        rerender({ list: [...events] });
        expect(result.current.index).toBe(-1);
        expect(result.current.isPlaying).toBe(false);
    });

    it('treats an empty run as permanently at the end', () => {
        const { result } = renderHook(() => usePlayback([]));

        expect(result.current.maxIndex).toBe(-1);
        expect(result.current.isAtEnd).toBe(true);

        act(() => result.current.stepForward());
        expect(result.current.index).toBe(-1);

        act(() => result.current.togglePlay());
        expect(result.current.isPlaying).toBe(false);
        expect(result.current.index).toBe(-1);
    });

    it('autoPlay starts a loaded run from the initial state', () => {
        const { result } = renderHook(() => usePlayback(events, { autoPlay: true }));

        expect(result.current.index).toBe(-1);
        expect(result.current.isPlaying).toBe(true);

        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms);
        });
        expect(result.current.index).toBe(0);
        expect(result.current.isPlaying).toBe(true);
    });

    it('autoPlay on an empty run never stays playing', () => {
        const { result } = renderHook(() => usePlayback([], { autoPlay: true }));

        expect(result.current.index).toBe(-1);
        expect(result.current.isPlaying).toBe(false);

        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms * 3);
        });
        expect(result.current.isPlaying).toBe(false);
        expect(result.current.index).toBe(-1);
    });

    it('autoPlay restarts a fresh run while a previous one was mid-flight', () => {
        const { result, rerender } = renderHook(
            ({ list }) => usePlayback(list, { autoPlay: true }),
            { initialProps: { list: events } },
        );

        // React flushes effects at act's end, so each tick needs its own act:
        // one cadence lands index at 0, a second lands it at 1.
        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms);
        });
        act(() => {
            vi.advanceTimersByTime(PLAYBACK_SPEED_PRESETS[1].ms);
        });
        expect(result.current.index).toBe(1);
        expect(result.current.isPlaying).toBe(true);

        rerender({ list: [...events] });
        expect(result.current.index).toBe(-1);
        expect(result.current.isPlaying).toBe(true);
    });
});
