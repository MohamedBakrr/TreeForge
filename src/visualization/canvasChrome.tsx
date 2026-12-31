import { useState, type ReactNode } from 'react';
import { Crosshair, Hand, Info, Maximize2, MousePointer2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { MAX_ZOOM, MIN_ZOOM, Rect, ViewportTransform, dotGrid } from './selectionGeometry';
import type { CanvasTool } from './canvasViewport';

/**
 * Miro-like dot background: dots are painted with CSS background-size /
 * background-position derived from the camera transform, so they pan 1:1
 * with the content and respacing/fading follows zoom — no extra DOM nodes
 * and no repaint of the SVG scene.
 */
export function DotBackground({ transform }: { transform: ViewportTransform }) {
    const grid = dotGrid(transform);
    return (
        <div
            aria-hidden="true"
            data-canvas-dots="true"
            className="pointer-events-none absolute inset-0"
            style={{
                backgroundImage: `radial-gradient(circle, rgb(244 246 239 / ${(0.11 * grid.opacity).toFixed(3)}) ${grid.radius}px, transparent ${grid.radius + 0.15}px)`,
                backgroundSize: `${grid.spacing}px ${grid.spacing}px`,
                backgroundPosition: `${grid.offsetX}px ${grid.offsetY}px`,
            }}
        />
    );
}

interface CanvasControlsProps {
    zoom: number;
    onZoomStep: (direction: 1 | -1) => void;
    onFit: () => void;
    onCenter: () => void;
    tool?: CanvasTool;
    onToolChange?: (tool: CanvasTool) => void;
    /** Hide the V/H toggle when the page already owns a tool rail. */
    showTools?: boolean;
}

/** Floating tool + zoom/fit/center controls, bottom-right of the canvas. */
export function CanvasControls({ zoom, onZoomStep, onFit, onCenter, tool, onToolChange, showTools = true }: CanvasControlsProps) {
    const buttonClass = 'tf-tip inline-flex h-10 w-10 items-center justify-center text-text-secondary transition-colors hover:bg-surface hover:text-text-primary disabled:opacity-40';
    const pressedClass = 'bg-[rgb(196_255_104/14%)] !text-accent-lime';
    return (
        <div
            aria-label="Canvas controls"
            className="absolute bottom-3 right-3 z-20 flex border border-border-main bg-main-bg"
        >
            {showTools && tool && onToolChange && (
                <>
                    <button
                        type="button"
                        data-tip="Select tool (V) — click or drag a marquee" data-tip-pos="top"
                        aria-label="Select tool"
                        aria-pressed={tool === 'select'}
                        onClick={() => onToolChange('select')}
                        className={`${buttonClass} border-r border-border-main ${tool === 'select' ? pressedClass : ''}`}
                    >
                        <MousePointer2 aria-hidden="true" size={16} />
                    </button>
                    <button
                        type="button"
                        data-tip="Pan tool (H) — drag to move the canvas, or hold Space" data-tip-pos="top"
                        aria-label="Pan tool"
                        aria-pressed={tool === 'pan'}
                        onClick={() => onToolChange('pan')}
                        className={`${buttonClass} border-r border-border-main ${tool === 'pan' ? pressedClass : ''}`}
                    >
                        <Hand aria-hidden="true" size={16} />
                    </button>
                </>
            )}
            <button
                type="button"
                data-tip="Zoom out" data-tip-pos="top"
                aria-label="Zoom out"
                disabled={zoom <= MIN_ZOOM + 0.001}
                onClick={() => onZoomStep(-1)}
                className={`${buttonClass} border-r border-border-main`}
            >
                <ZoomOut aria-hidden="true" size={16} />
            </button>
            <button
                type="button"
                data-tip="Fit view" data-tip-pos="top"
                aria-label="Fit view"
                onClick={onFit}
                className={`${buttonClass} border-r border-border-main`}
            >
                <Maximize2 aria-hidden="true" size={15} />
            </button>
            <button
                type="button"
                data-tip="Center view" data-tip-pos="top"
                aria-label="Center view"
                onClick={onCenter}
                className={`${buttonClass} border-r border-border-main`}
            >
                <Crosshair aria-hidden="true" size={15} />
            </button>
            <button
                type="button"
                data-tip="Zoom in" data-tip-pos="top"
                aria-label="Zoom in"
                disabled={zoom >= MAX_ZOOM - 0.001}
                onClick={() => onZoomStep(1)}
                className={buttonClass}
            >
                <ZoomIn aria-hidden="true" size={16} />
            </button>
        </div>
    );
}

interface SelectionBarProps {
    count: number;
    onClear: () => void;
    /** Icon actions available for this selection (e.g. bulk delete). */
    children?: ReactNode;
}

/** Small floating bar shown while nodes are selected: count + actions. */
export function SelectionBar({ count, onClear, children }: SelectionBarProps) {
    if (count === 0) return null;
    return (
        <div
            role="status"
            aria-live="polite"
            aria-label={`${count} node${count === 1 ? '' : 's'} selected`}
            className="tf-float absolute bottom-16 left-1/2 z-30 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-1 py-1 pl-3 pr-1 sm:bottom-3"
        >
            <span className="whitespace-nowrap font-mono text-xs text-text-secondary">
                {count} selected
            </span>
            {children}
            <button
                type="button"
                data-tip="Clear selection (Esc)" data-tip-pos="top"
                aria-label="Clear selection"
                onClick={onClear}
                className="tf-tip tf-icon-btn !h-9 !w-9"
            >
                <X aria-hidden="true" size={15} />
            </button>
        </div>
    );
}

/** Rubber-band rectangle, in world coordinates. */
export function MarqueeRect({ rect }: { rect: Rect }) {
    return (
        <rect
            aria-hidden="true"
            data-marquee="true"
            x={rect.x}
            y={rect.y}
            width={rect.width}
            height={rect.height}
            fill="rgb(196 255 104 / 8%)"
            stroke="#c4ff68"
            strokeWidth={1}
            strokeDasharray="5 4"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
        />
    );
}


/**
 * Canvas legend as a small info button: the explanation stays hidden
 * until hover / keyboard focus, and a tap toggles it on touch devices
 * (where there is no hover), so the meaning is never lost.
 */
export function CanvasLegend({ text }: { text: string }) {
    const [shown, setShown] = useState(false);
    return (
        <button
            type="button"
            aria-label={`Legend: ${text}`}
            aria-expanded={shown}
            data-tip={text}
            data-tip-pos="top-left"
            onClick={() => setShown((value) => !value)}
            onBlur={() => setShown(false)}
            className={`tf-legend-btn tf-tip ${shown ? 'tf-tip-show' : ''}`}
        >
            <Info aria-hidden="true" size={15} />
        </button>
    );
}
