import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AlgorithmEvent } from '../../../graphs/core/types';
import { PlaybackState, PlaybackTimeline } from '../../../graphs/playback/playback';

/**
 * Playback speed presets as milliseconds per step. `Normal` deliberately
 * matches the 650ms cadence the Workspace trace playback has always used.
 */
export const PLAYBACK_SPEED_PRESETS = [
    { label: 'Slow', ms: 1200 },
    { label: 'Normal', ms: 650 },
    { label: 'Fast', ms: 300 },
] as const;

export interface UsePlaybackResult {
    /** The memoized timeline backing this playback. */
    timeline: PlaybackTimeline;
    /** Current event index; -1 = initial state before any event. */
    index: number;
    /** Index of the last event; -1 when the run is empty. */
    maxIndex: number;
    isPlaying: boolean;
    isAtStart: boolean;
    isAtEnd: boolean;
    speedMs: number;
    /** Folded playback state at `index` (identity-stable per index). */
    state: PlaybackState;
    stepForward: () => void;
    stepBack: () => void;
    togglePlay: () => void;
    setSpeed: (ms: number) => void;
    reset: () => void;
}

export interface UsePlaybackOptions {
    initialSpeedMs?: number;
    /**
     * Start playing as soon as a new event list is loaded. The workspace Run
     * button relies on this: loading a run restarts playback and rolls.
     */
    autoPlay?: boolean;
}

/**
 * Drives step-by-step playback over an immutable algorithm event list.
 *
 * Mirrors the Workspace trace playback pattern (a `setTimeout` that advances
 * one step per tick while playing), but the state itself is the memoized fold
 * from `graphs/playback` — stepping backward or jumping is an O(1) lookup.
 *
 * The `events` array must be referentially stable while a run is displayed
 * (hold the run in state / memoize it): a new array identity resets playback
 * to the initial state, exactly like loading a new trace.
 */
export function usePlayback(
    events: AlgorithmEvent[],
    options: UsePlaybackOptions = {},
): UsePlaybackResult {
    const { initialSpeedMs, autoPlay = false } = options;
    const timeline = useMemo(() => new PlaybackTimeline(events), [events]);
    const [index, setIndex] = useState(-1);
    const [isPlaying, setIsPlaying] = useState(false);
    const [speedMs, setSpeedMs] = useState(initialSpeedMs ?? PLAYBACK_SPEED_PRESETS[1].ms);

    // Loading a new run resets playback to the initial state; with autoPlay
    // it starts rolling instead of waiting for the Play button. An empty
    // timeline never plays — there is nothing to advance to, and starting
    // would only trip the "stop at the end" effect below.
    useEffect(() => {
        setIndex(-1);
        setIsPlaying(autoPlay && timeline.length > 0);
    }, [timeline, autoPlay]);

    const maxIndex = timeline.length - 1;

    const stepForward = useCallback(() => {
        setIndex((current) => Math.min(current + 1, maxIndex));
    }, [maxIndex]);

    const stepBack = useCallback(() => {
        setIndex((current) => Math.max(current - 1, -1));
    }, []);

    const togglePlay = useCallback(() => {
        if (isPlaying) {
            setIsPlaying(false);
            return;
        }
        // Pressing play while looking at the end restarts from the beginning.
        if (maxIndex >= 0 && index >= maxIndex) {
            setIndex(-1);
        }
        setIsPlaying(true);
    }, [isPlaying, index, maxIndex]);

    const setSpeed = useCallback((ms: number) => {
        setSpeedMs(ms);
    }, []);

    const reset = useCallback(() => {
        setIndex(-1);
        setIsPlaying(false);
    }, []);

    // Auto-advance: one event per tick, stopping at the end of the run.
    useEffect(() => {
        if (!isPlaying) return;
        if (index >= maxIndex) {
            setIsPlaying(false);
            return;
        }
        const timer = window.setTimeout(
            () => setIndex((current) => Math.min(current + 1, maxIndex)),
            speedMs,
        );
        return () => window.clearTimeout(timer);
    }, [isPlaying, index, maxIndex, speedMs]);

    const state = useMemo(() => timeline.at(index), [timeline, index]);

    return {
        timeline,
        index,
        maxIndex,
        isPlaying,
        isAtStart: index <= -1,
        isAtEnd: index >= maxIndex,
        speedMs,
        state,
        stepForward,
        stepBack,
        togglePlay,
        setSpeed,
        reset,
    };
}
