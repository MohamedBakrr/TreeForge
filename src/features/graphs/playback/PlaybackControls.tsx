import { ChevronLeft, ChevronRight, Gauge, Pause, Play, RotateCcw } from 'lucide-react';
import { PLAYBACK_SPEED_PRESETS, UsePlaybackResult } from './usePlayback';

export interface PlaybackControlsProps {
    playback: UsePlaybackResult;
    className?: string;
}

/**
 * Icon transport controls for algorithm playback: restart, step, play/pause,
 * and a speed dropdown. Labels live in tooltips + aria-labels so the output
 * sidebar stays compact; the live status line announces each step.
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
            <div className="flex flex-wrap items-center gap-1">
                <button
                    type="button"
                    onClick={reset}
                    disabled={!hasRun}
                    aria-label="Restart traversal"
                    data-tip="Restart" data-tip-pos="bottom"
                    className="tf-tip tf-icon-btn"
                >
                    <RotateCcw aria-hidden="true" size={17} />
                </button>
                <button
                    type="button"
                    onClick={stepBack}
                    disabled={isAtStart}
                    aria-label="Previous trace step"
                    data-tip="Previous step" data-tip-pos="bottom"
                    className="tf-tip tf-icon-btn"
                >
                    <ChevronLeft aria-hidden="true" size={19} />
                </button>
                <button
                    type="button"
                    onClick={togglePlay}
                    disabled={!hasRun}
                    aria-label={isPlaying ? 'Pause traversal' : 'Play traversal'}
                    data-tip={isPlaying ? 'Pause' : 'Play'} data-tip-pos="bottom"
                    className="tf-tip tf-icon-btn tf-icon-btn-primary"
                >
                    {isPlaying
                        ? <Pause aria-hidden="true" size={17} />
                        : <Play aria-hidden="true" size={17} />}
                </button>
                <button
                    type="button"
                    onClick={stepForward}
                    disabled={isAtEnd}
                    aria-label="Next trace step"
                    data-tip="Next step" data-tip-pos="bottom"
                    className="tf-tip tf-icon-btn"
                >
                    <ChevronRight aria-hidden="true" size={19} />
                </button>
                <label className="ml-1 flex items-center gap-1 text-text-muted" title="Playback speed">
                    <Gauge aria-hidden="true" size={15} />
                    <select
                        aria-label="Playback speed"
                        value={speedMs}
                        onChange={(event) => setSpeed(Number(event.target.value))}
                        className="tf-select !min-h-9 !w-auto !px-2 !py-1 text-xs"
                    >
                        {PLAYBACK_SPEED_PRESETS.map((preset) => (
                            <option key={preset.ms} value={preset.ms}>{preset.label}</option>
                        ))}
                    </select>
                </label>
                <span className="ml-auto max-w-full truncate font-mono text-xs text-text-muted" title={state.current?.type ?? 'ready'}>
                    {state.current?.type ?? 'ready'} · {stepLabel}
                </span>
            </div>
            <p role="status" aria-live="polite" className="mt-1.5 line-clamp-2 wrap-break-word text-[13px] leading-5 text-text-secondary" title={state.current?.message ?? undefined}>
                {state.current?.message ?? 'Press Run to start.'}
            </p>
        </div>
    );
}
