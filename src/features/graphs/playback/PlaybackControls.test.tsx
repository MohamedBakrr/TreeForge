import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AlgorithmEvent } from '../../../graphs/core/types';
import { PlaybackTimeline } from '../../../graphs/playback/playback';
import { PlaybackControls } from './PlaybackControls';
import { PLAYBACK_SPEED_PRESETS, UsePlaybackResult } from './usePlayback';

/**
 * Component contract: callback wiring, disabled states, aria labels, speed
 * presets, and the live status region. Playback logic itself is covered by
 * usePlayback.test.tsx; here the hook result is stubbed so rendering is
 * deterministic and timer-free.
 */
const events: AlgorithmEvent[] = [
    { type: 'run-started', algorithm: 'bfs', message: 'start' },
    { type: 'frontier-pushed', nodeId: 'A', g: 0, h: null, f: null, frontierSize: 1, message: 'push A' },
    { type: 'frontier-popped', nodeId: 'A', g: 0, h: null, f: null, frontierSize: 0, message: 'pop A' },
    { type: 'run-completed', outcome: 'exhausted', message: 'done' },
];

function makePlayback(overrides: Partial<UsePlaybackResult> = {}): UsePlaybackResult {
    const timeline = new PlaybackTimeline(events);
    const index = 0;
    return {
        timeline,
        index,
        maxIndex: events.length - 1,
        isPlaying: false,
        isAtStart: false,
        isAtEnd: false,
        speedMs: PLAYBACK_SPEED_PRESETS[1].ms,
        state: timeline.at(index),
        stepForward: vi.fn(),
        stepBack: vi.fn(),
        togglePlay: vi.fn(),
        setSpeed: vi.fn(),
        reset: vi.fn(),
        ...overrides,
    };
}

describe('PlaybackControls', () => {
    it('shows the current event message, type, and step counter', () => {
        render(<PlaybackControls playback={makePlayback()} />);

        expect(screen.getByRole('status').textContent).toBe('start');
        expect(screen.getByText(/· 1 \/ 4/)).toBeTruthy();
    });

    it('falls back to a ready placeholder before any event', () => {
        const timeline = new PlaybackTimeline(events);
        render(
            <PlaybackControls
                playback={makePlayback({ index: -1, state: timeline.at(-1), isAtStart: true })}
            />,
        );

        expect(screen.getByRole('status').textContent).toBe('Run an algorithm to load its trace.');
        expect(screen.getByText(/· 0 \/ 4/)).toBeTruthy();
    });

    it('invokes the transport callbacks on click', () => {
        const playback = makePlayback();
        render(<PlaybackControls playback={playback} />);

        fireEvent.click(screen.getByRole('button', { name: 'Previous trace step' }));
        expect(playback.stepBack).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: 'Next trace step' }));
        expect(playback.stepForward).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: 'Play traversal' }));
        expect(playback.togglePlay).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: 'Restart traversal' }));
        expect(playback.reset).toHaveBeenCalledTimes(1);
    });

    it('disables stepping at the boundaries', () => {
        const atStart = render(
            <PlaybackControls
                playback={makePlayback({ index: -1, isAtStart: true, isAtEnd: false })}
            />,
        );
        expect(
            (screen.getByRole('button', { name: 'Previous trace step' }) as HTMLButtonElement).disabled,
        ).toBe(true);
        expect(
            (screen.getByRole('button', { name: 'Next trace step' }) as HTMLButtonElement).disabled,
        ).toBe(false);
        atStart.unmount();

        render(
            <PlaybackControls playback={makePlayback({ index: 3, isAtEnd: true })} />,
        );
        expect(
            (screen.getByRole('button', { name: 'Next trace step' }) as HTMLButtonElement).disabled,
        ).toBe(true);
        expect(
            (screen.getByRole('button', { name: 'Previous trace step' }) as HTMLButtonElement).disabled,
        ).toBe(false);
    });

    it('disables every transport control when there is no run', () => {
        const emptyTimeline = new PlaybackTimeline([]);
        render(
            <PlaybackControls
                playback={makePlayback({
                    timeline: emptyTimeline,
                    index: -1,
                    maxIndex: -1,
                    isAtStart: true,
                    isAtEnd: true,
                    state: emptyTimeline.at(-1),
                })}
            />,
        );

        for (const name of [
            'Restart traversal',
            'Previous trace step',
            'Play traversal',
            'Next trace step',
        ]) {
            expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
        }
        expect(screen.getByRole('status').textContent).toBe('Run an algorithm to load its trace.');
        expect(screen.getByText(/· No run/)).toBeTruthy();
    });

    it('flips the play/pause label and aria state while playing', () => {
        const { rerender } = render(<PlaybackControls playback={makePlayback()} />);
        expect(screen.queryByRole('button', { name: 'Pause traversal' })).toBeNull();

        rerender(<PlaybackControls playback={makePlayback({ isPlaying: true })} />);
        expect(screen.getByRole('button', { name: 'Pause traversal' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Play traversal' })).toBeNull();
    });

    it('marks the active speed preset with aria-pressed and reports changes', () => {
        const playback = makePlayback();
        render(<PlaybackControls playback={playback} />);

        const group = screen.getByRole('group', { name: 'Playback speed' });
        const normal = group.querySelector('button[aria-pressed="true"]');
        expect(normal?.textContent).toBe('Normal');

        const slow = screen.getByRole('button', { name: 'Slow' });
        fireEvent.click(slow);
        expect(playback.setSpeed).toHaveBeenCalledWith(PLAYBACK_SPEED_PRESETS[0].ms);
    });
});
