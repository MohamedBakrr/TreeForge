import type { Point } from './selectionGeometry';

export type PopoverPlacementSide = 'above' | 'below' | 'bottom';

export interface PopoverPlacement {
    left: number;
    top: number;
    width: number;
    side: PopoverPlacementSide;
}

export interface PopoverPlacementInput {
    /** Anchor point in container (screen) coordinates. */
    anchor: Point;
    /** Screen px to keep clear around the anchor (e.g. node radius). */
    clearance: number;
    container: { width: number; height: number };
    popover: { width: number; height: number };
    margin?: number;
    gap?: number;
    /** At or below this container width the popover docks to the bottom. */
    smallScreenWidth?: number;
    /** Distance from the container bottom when docked (clears canvas controls). */
    bottomOffset?: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Place a small editor popover next to its anchor without covering it:
 * centred on the anchor, above it when there is room, flipped below near
 * the top edge, and clamped inside the container on every side. On small
 * screens it docks centred near the bottom instead, within thumb reach
 * and clear of the canvas controls in the corners.
 */
export function placePopover({
    anchor,
    clearance,
    container,
    popover,
    margin = 8,
    gap = 12,
    smallScreenWidth = 560,
    bottomOffset = 72,
}: PopoverPlacementInput): PopoverPlacement {
    const width = Math.min(popover.width, Math.max(0, container.width - margin * 2));
    const maxLeft = container.width - width - margin;
    const maxTop = container.height - popover.height - margin;

    if (container.width <= smallScreenWidth) {
        return {
            left: clamp((container.width - width) / 2, margin, maxLeft),
            top: clamp(container.height - popover.height - bottomOffset, margin, maxTop),
            width,
            side: 'bottom',
        };
    }

    const left = clamp(anchor.x - width / 2, margin, maxLeft);
    const aboveTop = anchor.y - clearance - gap - popover.height;
    const belowTop = anchor.y + clearance + gap;

    if (aboveTop >= margin) return { left, top: aboveTop, width, side: 'above' };
    if (belowTop <= maxTop) return { left, top: belowTop, width, side: 'below' };

    // Neither side fits whole: take the roomier side and clamp inside.
    const roomAbove = anchor.y - clearance - gap - margin;
    const roomBelow = container.height - margin - belowTop;
    const side = roomAbove >= roomBelow ? 'above' : 'below';
    return { left, top: clamp(side === 'above' ? aboveTop : belowTop, margin, maxTop), width, side };
}
