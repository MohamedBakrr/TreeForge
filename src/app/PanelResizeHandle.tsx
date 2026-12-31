import { GripVertical } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { clampPanelWidth, type PanelResizeConfig } from './panelResize';

/**
 * Drag handle on a workspace panel's canvas-facing edge.
 *
 * - Pointer: drag to resize (pointer capture keeps the drag alive outside
 *   the thin handle); double-click resets to the default width.
 * - Keyboard: the handle is a focusable `separator` — Arrow keys move it
 *   (Shift for bigger steps), Home/End jump to min/max, Enter resets.
 * - Desktop only: on mobile the panels are drawers and this never renders
 *   visibly (`hidden lg:block`), so touch drawer gestures stay untouched.
 */

const KEY_STEP = 16;
const KEY_STEP_LARGE = 48;

export function PanelResizeHandle({
    side,
    label,
    resize,
}: {
    /** Which side of the canvas the panel sits on. */
    side: 'left' | 'right';
    /** Accessible name, e.g. "Resize settings panel". */
    label: string;
    resize: PanelResizeConfig;
}) {
    const { width, minWidth, maxWidth, onResize, onReset } = resize;
    const [dragging, setDragging] = useState(false);
    const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

    // While dragging, keep the resize cursor everywhere and stop text
    // selection from fighting the drag.
    useEffect(() => {
        if (!dragging) return;
        const previousCursor = document.body.style.cursor;
        const previousSelect = document.body.style.userSelect;
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
        return () => {
            document.body.style.cursor = previousCursor;
            document.body.style.userSelect = previousSelect;
        };
    }, [dragging]);

    const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.preventDefault();
        dragRef.current = { startX: event.clientX, startWidth: width };
        setDragging(true);
        event.currentTarget.setPointerCapture?.(event.pointerId);
    };

    const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag) return;
        const delta = event.clientX - drag.startX;
        // Left panel grows rightward; right panel grows leftward.
        onResize(side === 'left' ? drag.startWidth + delta : drag.startWidth - delta);
    };

    const endDrag = (event: PointerEvent<HTMLDivElement>) => {
        if (!dragRef.current) return;
        dragRef.current = null;
        setDragging(false);
        event.currentTarget.releasePointerCapture?.(event.pointerId);
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const step = event.shiftKey ? KEY_STEP_LARGE : KEY_STEP;
        // Arrows move the separator itself: on the right panel, ArrowLeft
        // widens and ArrowRight narrows (mirror of the left panel).
        const grow = side === 'left' ? step : -step;
        switch (event.key) {
            case 'ArrowRight':
                event.preventDefault();
                onResize(clampPanelWidth(width + grow, minWidth, maxWidth));
                break;
            case 'ArrowLeft':
                event.preventDefault();
                onResize(clampPanelWidth(width - grow, minWidth, maxWidth));
                break;
            case 'Home':
                event.preventDefault();
                onResize(minWidth);
                break;
            case 'End':
                event.preventDefault();
                onResize(maxWidth);
                break;
            case 'Enter':
                event.preventDefault();
                onReset();
                break;
            default:
                break;
        }
    };

    return (
        <div
            role="separator"
            aria-label={label}
            aria-orientation="vertical"
            aria-valuemin={minWidth}
            aria-valuemax={maxWidth}
            aria-valuenow={width}
            aria-valuetext={`${width} pixels`}
            tabIndex={0}
            title={`${label} — drag, use arrow keys, or double-click to reset`}
            data-dragging={dragging || undefined}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onDoubleClick={onReset}
            onKeyDown={handleKeyDown}
            className={[
                'tf-panel-resize-handle group absolute top-0 z-30 hidden h-full w-3 touch-none select-none lg:block',
                side === 'left' ? '-right-1.5' : '-left-1.5',
            ].join(' ')}
        >
            <span aria-hidden="true" className="tf-panel-resize-line" />
            <span aria-hidden="true" className="tf-panel-resize-grip">
                <GripVertical size={12} />
            </span>
        </div>
    );
}
