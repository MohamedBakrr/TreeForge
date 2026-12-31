import {
    ChevronLeft,
    ChevronRight,
    Gauge,
    ListTree,
    PanelRightClose,
    PanelRightOpen,
    Pause,
    Play,
    RotateCcw,
    X,
} from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { PanelResizeHandle } from './PanelResizeHandle';
import type { PanelResizeConfig } from './panelResize';
import { isMobileViewport } from './settingsPanelUtils';

/**
 * Right-hand output & tracing sidebar, shared by the tree, custom-tree,
 * and graph workspaces. It replaces the old bottom dock so playback,
 * results, and the event trace never cover the canvas.
 *
 * - Desktop (lg+): an in-flow sidebar column on the right. Hiding it
 *   removes the column from the grid, so the canvas stretches.
 * - Mobile: a slide-in drawer from the right with a backdrop, a close
 *   button, and Escape to close. Opening it closes the left settings
 *   drawer (callers enforce that), so the two never stack.
 *
 * The panel starts closed and auto-opens when a run starts; the toggle
 * (`OutputPanelToggle`) floats at the canvas's top-right corner and stays
 * reachable either way. On desktop its left edge carries a drag handle
 * (`resize`) to widen/narrow the column; the width persists via
 * `useResizablePanel`. Mobile drawers are not resized.
 */

export function OutputPanelToggle({
    open,
    onToggle,
    panelId,
    hasRun = false,
}: {
    open: boolean;
    onToggle: () => void;
    panelId: string;
    /** Shows a dot when a run exists behind the closed panel. */
    hasRun?: boolean;
}) {
    return (
        <button
            id={`${panelId}-toggle`}
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={open ? 'Hide output' : 'Output'}
            className="tf-expand tf-tool-btn relative shrink-0"
        >
            {open
                ? <PanelRightClose aria-hidden="true" size={17} />
                : <PanelRightOpen aria-hidden="true" size={17} />}
            <span aria-hidden="true" className="tf-expand-label">Output</span>
            {hasRun && !open && (
                <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent-lime" />
            )}
        </button>
    );
}

export interface OutputPanelProps {
    id: string;
    open: boolean;
    onClose: () => void;
    /** Accessible name for the panel region. */
    label: string;
    /** Header text, e.g. "Output & trace". */
    title?: string;
    /** Small mono readout in the header, e.g. the step counter. */
    meta?: string;
    /** Desktop drag-to-resize config; omit for a fixed-width panel. */
    resize?: PanelResizeConfig;
    children: ReactNode;
}

export function OutputPanel({
    id,
    open,
    onClose,
    label,
    title = 'Output & trace',
    meta,
    resize,
    children,
}: OutputPanelProps) {
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const wasOpenRef = useRef(open);

    // Escape closes the drawer; focus moves to the close button when the
    // drawer opens on mobile so keyboard users land inside it.
    useEffect(() => {
        if (!open) {
            wasOpenRef.current = false;
            return;
        }
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && isMobileViewport()) {
                onClose();
                document.getElementById(`${id}-toggle`)?.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        if (!wasOpenRef.current && isMobileViewport()) {
            closeButtonRef.current?.focus();
        }
        wasOpenRef.current = true;
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [open, onClose, id]);

    return (
        <>
            {open && (
                <button
                    type="button"
                    aria-label="Close output"
                    onClick={onClose}
                    className="fixed inset-0 z-40 cursor-default bg-black/60 lg:hidden"
                />
            )}
            <aside
                id={id}
                aria-label={label}
                aria-hidden={!open}
                inert={!open}
                className={[
                    // Mobile drawer from the right.
                    'tf-output fixed inset-y-0 right-0 z-50 flex w-[min(88vw,360px)] flex-col overflow-hidden border-l border-white/10 p-3 shadow-[0_24px_60px_rgb(0_0_0/55%)] transition-[transform,visibility] duration-200',
                    open ? 'visible translate-x-0' : 'invisible translate-x-full',
                    // Desktop sidebar column; hidden removes it from the grid.
                    'lg:relative lg:z-auto lg:h-full lg:min-h-0 lg:w-auto lg:min-w-0 lg:overflow-visible lg:translate-x-0 lg:shadow-none',
                    open ? 'lg:flex' : 'lg:hidden',
                ].join(' ')}
            >
                <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
                    <h2 className="tf-eyebrow flex min-w-0 items-center gap-2">
                        <ListTree aria-hidden="true" size={13} className="shrink-0" />
                        <span className="truncate">{title}</span>
                    </h2>
                    <span className="flex shrink-0 items-center gap-1">
                        {meta && (
                            <span className="whitespace-nowrap font-mono text-[11px] text-text-muted">{meta}</span>
                        )}
                        {resize && resize.width !== resize.defaultWidth && (
                            <button
                                type="button"
                                onClick={resize.onReset}
                                aria-label="Reset output panel width"
                                data-tip="Reset panel width" data-tip-pos="bottom"
                                className="tf-tip tf-icon-btn !h-9 !w-9 max-lg:hidden"
                            >
                                <RotateCcw aria-hidden="true" size={15} />
                            </button>
                        )}
                        <button
                            ref={closeButtonRef}
                            type="button"
                            onClick={() => {
                                onClose();
                                document.getElementById(`${id}-toggle`)?.focus();
                            }}
                            aria-label="Hide output panel"
                            data-tip="Hide output" data-tip-pos="bottom"
                            className="tf-tip tf-icon-btn !h-9 !w-9"
                        >
                            <X aria-hidden="true" size={16} />
                        </button>
                    </span>
                </div>
                <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
                {resize && open && (
                    <PanelResizeHandle side="right" label="Resize output panel" resize={resize} />
                )}
            </aside>
        </>
    );
}

/** One labelled block inside the output sidebar (Output, Trace, …). */
export function OutputSection({
    title,
    className = '',
    children,
}: {
    title: string;
    className?: string;
    children: ReactNode;
}) {
    return (
        <section aria-label={title} className={className}>
            <h3 className="tf-eyebrow mb-2">{title}</h3>
            {children}
        </section>
    );
}

export interface TraceListItem {
    type?: string;
    message: string;
}

/**
 * Step-by-step event trace. The current step is highlighted and scrolled
 * into view (block: 'nearest', so the list only moves when the step would
 * leave the visible area; reduced-motion users get an instant jump).
 */
export function TraceList({
    items,
    currentIndex,
    label = 'Event trace',
    emptyText = 'No run yet.',
    className = '',
}: {
    items: TraceListItem[];
    currentIndex: number;
    label?: string;
    emptyText?: string;
    className?: string;
}) {
    const currentRef = useRef<HTMLLIElement>(null);

    useEffect(() => {
        const element = currentRef.current;
        if (!element || currentIndex < 0) return;
        const reducedMotion = typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        element.scrollIntoView?.({
            block: 'nearest',
            behavior: reducedMotion ? 'auto' : 'smooth',
        });
    }, [currentIndex, items.length]);

    if (items.length === 0) {
        return <p className="text-[13px] text-text-muted">{emptyText}</p>;
    }

    return (
        <ol
            aria-label={label}
            className={`tf-scroll min-h-0 flex-1 divide-y divide-white/5 overflow-y-auto pr-1 ${className}`}
        >
            {items.map((item, index) => {
                const isCurrent = index === currentIndex;
                return (
                    <li
                        key={index}
                        ref={isCurrent ? currentRef : undefined}
                        aria-current={isCurrent ? 'step' : undefined}
                        className={`flex gap-2.5 border-l-2 px-2 py-1.5 text-xs leading-5 ${isCurrent
                            ? 'border-accent-lime bg-white/[0.06] text-text-primary'
                            : index < currentIndex
                                ? 'border-transparent text-text-muted'
                                : 'border-transparent text-text-secondary'
                            }`}
                    >
                        <span className="shrink-0 font-mono text-text-muted">
                            {String(index + 1).padStart(2, '0')}
                        </span>
                        {item.type && (
                            <span
                                title={item.type}
                                className={`max-w-28 shrink-0 truncate font-mono ${isCurrent ? 'text-accent-lime' : ''}`}
                            >
                                {item.type}
                            </span>
                        )}
                        <span className="min-w-0 flex-1 wrap-break-word">{item.message}</span>
                    </li>
                );
            })}
        </ol>
    );
}

const SPEED_OPTIONS = [
    { ms: 1200, label: '0.5×' },
    { ms: 650, label: '1×' },
    { ms: 300, label: '2×' },
];

/**
 * Icon transport controls for the tree workspaces: restart, step,
 * play/pause, and a speed dropdown, with the live step message below.
 * (Graphs use their own PlaybackControls against the playback hook.)
 */
export function TracePlaybackControls({
    index,
    length,
    isPlaying,
    message,
    status,
    speedMs,
    onRestart,
    onPrevious,
    onNext,
    onTogglePlay,
    onSpeedChange,
    previousLabel = 'Previous trace step',
    nextLabel = 'Next trace step',
}: {
    index: number;
    length: number;
    isPlaying: boolean;
    message?: string;
    /** Short state readout, e.g. the current event type. */
    status?: string;
    speedMs: number;
    onRestart: () => void;
    onPrevious: () => void;
    onNext: () => void;
    onTogglePlay: () => void;
    onSpeedChange: (speedMs: number) => void;
    previousLabel?: string;
    nextLabel?: string;
}) {
    const hasRun = length > 0;
    const atEnd = !hasRun || index >= length - 1;

    return (
        <div className="shrink-0 border-b border-white/10 pb-3">
            <div className="flex flex-wrap items-center gap-1">
                <button
                    type="button"
                    onClick={onRestart}
                    disabled={!hasRun || index <= 0}
                    aria-label="Restart playback"
                    data-tip="Restart" data-tip-pos="bottom"
                    className="tf-tip tf-icon-btn"
                >
                    <RotateCcw aria-hidden="true" size={17} />
                </button>
                <button
                    type="button"
                    onClick={onPrevious}
                    disabled={!hasRun || index <= 0}
                    aria-label={previousLabel}
                    data-tip="Previous step" data-tip-pos="bottom"
                    className="tf-tip tf-icon-btn"
                >
                    <ChevronLeft aria-hidden="true" size={19} />
                </button>
                <button
                    type="button"
                    onClick={onTogglePlay}
                    disabled={atEnd && !isPlaying}
                    aria-label={isPlaying ? 'Pause playback' : 'Play playback'}
                    data-tip={isPlaying ? 'Pause' : 'Play'} data-tip-pos="bottom"
                    className="tf-tip tf-icon-btn tf-icon-btn-primary"
                >
                    {isPlaying
                        ? <Pause aria-hidden="true" size={17} />
                        : <Play aria-hidden="true" size={17} />}
                </button>
                <button
                    type="button"
                    onClick={onNext}
                    disabled={atEnd}
                    aria-label={nextLabel}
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
                        onChange={(event) => onSpeedChange(Number(event.target.value))}
                        className="tf-select !min-h-9 !w-auto !px-2 !py-1 text-xs"
                    >
                        {SPEED_OPTIONS.map((option) => (
                            <option key={option.ms} value={option.ms}>{option.label}</option>
                        ))}
                    </select>
                </label>
                <span className="ml-auto max-w-full truncate font-mono text-xs text-text-muted" title={status}>
                    {status ? `${status} · ` : ''}{hasRun ? `${index + 1} / ${length}` : 'No run'}
                </span>
            </div>
            <p role="status" aria-live="polite" className="mt-1.5 wrap-break-word text-[13px] leading-5 text-text-secondary">
                {message || 'Press Run to start.'}
            </p>
        </div>
    );
}
