import { ArrowLeft, ArrowRight, Pause, Play, RotateCcw } from 'lucide-react';
import { PLAYBACK_SPEED_PRESETS, UsePlaybackResult } from './usePlayback';

export interface PlaybackControlsProps {
    playback: UsePlaybackResult;
    className?: string;
}

/**
 * Transport controls for algorithm playback: restart, step, play/pause, speed.
 *
 * Markup, classes, and aria labels deliberately mirror the Workspace trace
 * playback so both experiences behave the same for keyboard and screen
 * reader users. The live status region announces the current event message on
 * every step.
 */
export function PlaybackControls({ playback, className = '' }: PlaybackControlsProps) {
    const {
        index,
        maxIndex,
        isPlaying,
        isAtStart,
        isAtEnd,
        speedMs,
        state,
        stepForward,
        stepBack,
        togglePlay,
        setSpeed,
        reset,
    } = playback;

    const hasRun = maxIndex >= 0;
    const stepLabel = hasRun ? `${index + 1} / ${maxIndex + 1}` : 'No run';

    return (
        <div className={className}>
            <p role="status" aria-live="polite" className="mb-3 text-sm leading-6 text-text-secondary">
                {state.current?.message ?? 'Run an algorithm to load its trace.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
                <button
                    type="button"
                    onClick={reset}
                    disabled={!hasRun}
                    aria-label="Restart traversal"
                    className="tf-button tf-button-secondary min-h-9 px-3 disabled:opacity-40"
                >
                    <RotateCcw aria-hidden="true" size={14} /> Restart
                </button>
                <button
                    type="button"
                    onClick={stepBack}
                    disabled={isAtStart}
                    aria-label="Previous trace step"
                    className="tf-button tf-button-secondary min-h-9 px-3 disabled:opacity-40"
                >
                    <ArrowLeft aria-hidden="true" size={14} /> Previous
                </button>
                <button
                    type="button"
                    onClick={togglePlay}
                    disabled={!hasRun}
                    aria-label={isPlaying ? 'Pause traversal' : 'Play traversal'}
                    className="tf-button tf-button-secondary min-h-9 px-3 disabled:opacity-40"
                >
                    {isPlaying
                        ? <><Pause aria-hidden="true" size={14} /> Pause</>
                        : <><Play aria-hidden="true" size={14} /> Play</>}
                </button>
                <button
                    type="button"
                    onClick={stepForward}
                    disabled={isAtEnd}
                    aria-label="Next trace step"
                    className="tf-button tf-button-secondary min-h-9 px-3 disabled:opacity-40"
                >
                    Next <ArrowRight aria-hidden="true" size={14} />
                </button>
                <div role="group" aria-label="Playback speed" className="flex items-center gap-1">
                    {PLAYBACK_SPEED_PRESETS.map((preset) => (
                        <button
                            key={preset.ms}
                            type="button"
                            onClick={() => setSpeed(preset.ms)}
                            aria-pressed={speedMs === preset.ms}
                            className={`tf-button tf-button-secondary min-h-9 px-2 text-xs ${speedMs === preset.ms
                                ? 'border-accent-lime text-accent-lime'
                                : 'text-text-muted'}`}
                        >
                            {preset.label}
                        </button>
                    ))}
                </div>
                <span className="ml-auto font-mono text-xs text-text-muted">
                    {state.current?.type ?? 'ready'} · {stepLabel}
                </span>
            </div>
        </div>
    );
}
