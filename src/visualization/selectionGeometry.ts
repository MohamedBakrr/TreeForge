/**
 * Pure geometry + selection math shared by every workspace canvas.
 *
 * Coordinate model (one model for BST/AVL, the free tree, the graph editor
 * and the read-only example/conversion views):
 *
 *     screen = world * zoom + pan        (pan is in screen pixels)
 *     world  = (screen - pan) / zoom
 *
 * The SVG viewBox is derived from that transform, so marquee hit-testing,
 * wheel-zoom-around-the-cursor, pinch, and the Miro-style dot grid all read
 * from the same numbers and can be unit-tested without a DOM.
 */

export interface Point {
    x: number;
    y: number;
}

export interface Rect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface SelectableNode<Id extends string = string> {
    id: Id;
    x: number;
    y: number;
    /** Half-extents for intersection tests; defaults to a point node. */
    radiusX?: number;
    radiusY?: number;
}

export interface ViewportTransform {
    zoom: number;
    panX: number;
    panY: number;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 3;
/** Screen-pixel distance a press must travel before it counts as a drag. */
export const DRAG_THRESHOLD_PX = 4;
/** World-unit spacing of the dot grid at zoom 1. */
export const DOT_GRID_SPACING = 24;

export function clampZoom(zoom: number, min = MIN_ZOOM, max = MAX_ZOOM): number {
    if (!Number.isFinite(zoom)) return 1;
    return Math.min(max, Math.max(min, zoom));
}

/** Rectangle spanned by two opposite corners, in any drag direction. */
export function normalizeRect(a: Point, b: Point): Rect {
    return {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(b.x - a.x),
        height: Math.abs(b.y - a.y),
    };
}

export function rectContainsPoint(rect: Rect, point: Point): boolean {
    return (
        point.x >= rect.x
        && point.x <= rect.x + rect.width
        && point.y >= rect.y
        && point.y <= rect.y + rect.height
    );
}

/** True when the node's bounding ellipse box overlaps the rectangle. */
export function rectIntersectsNode<Id extends string>(rect: Rect, node: SelectableNode<Id>): boolean {
    const radiusX = node.radiusX ?? 0;
    const radiusY = node.radiusY ?? 0;
    return (
        node.x + radiusX >= rect.x
        && node.x - radiusX <= rect.x + rect.width
        && node.y + radiusY >= rect.y
        && node.y - radiusY <= rect.y + rect.height
    );
}

/**
 * Ids caught by a marquee rectangle. `center` (the default, Miro/Figma-like
 * for node diagrams) requires the node centre inside the band; `intersect`
 * also catches nodes the band merely touches.
 */
export function nodeIdsInRect<Id extends string>(
    nodes: readonly SelectableNode<Id>[],
    rect: Rect,
    mode: 'center' | 'intersect' = 'center',
): Id[] {
    return nodes
        .filter((node) => (mode === 'center' ? rectContainsPoint(rect, node) : rectIntersectsNode(rect, node)))
        .map((node) => node.id);
}

export function isDragDistance(start: Point, current: Point, threshold = DRAG_THRESHOLD_PX): boolean {
    return Math.hypot(current.x - start.x, current.y - start.y) >= threshold;
}

/** Shift+click semantics: add when absent, remove when present. */
export function toggleSelection<Id extends string>(current: ReadonlySet<Id>, id: Id): Set<Id> {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
}

/**
 * Marquee result: replace the selection, or union with the selection that
 * existed when the drag started when Shift is held.
 */
export function applyMarqueeSelection<Id extends string>(
    base: ReadonlySet<Id>,
    hitIds: readonly Id[],
    additive: boolean,
): Set<Id> {
    if (!additive) return new Set(hitIds);
    const next = new Set(base);
    for (const id of hitIds) next.add(id);
    return next;
}

/** Drop ids that no longer exist (after deletes / model swaps). */
export function pruneSelection<Id extends string>(
    current: ReadonlySet<Id>,
    existingIds: ReadonlySet<Id>,
): Set<Id> {
    const next = new Set<Id>();
    for (const id of current) {
        if (existingIds.has(id)) next.add(id);
    }
    return next;
}

export function screenToWorld(point: Point, transform: ViewportTransform): Point {
    return {
        x: (point.x - transform.panX) / transform.zoom,
        y: (point.y - transform.panY) / transform.zoom,
    };
}

export function worldToScreen(point: Point, transform: ViewportTransform): Point {
    return {
        x: point.x * transform.zoom + transform.panX,
        y: point.y * transform.zoom + transform.panY,
    };
}

/**
 * Zoom while pinning the world point under `anchor` (screen px, relative to
 * the canvas container) to the same screen position — wheel/pinch zoom
 * around the cursor instead of the canvas centre.
 */
export function zoomAtPoint(
    transform: ViewportTransform,
    anchor: Point,
    nextZoom: number,
    min = MIN_ZOOM,
    max = MAX_ZOOM,
): ViewportTransform {
    const zoom = clampZoom(nextZoom, min, max);
    const world = screenToWorld(anchor, transform);
    return {
        zoom,
        panX: anchor.x - world.x * zoom,
        panY: anchor.y - world.y * zoom,
    };
}

/** Transform that fits `bounds` (world units) inside a `size` px stage. */
export function fitTransform(
    bounds: Rect,
    size: { width: number; height: number },
    padding = 32,
    maxZoom = 1.5,
): ViewportTransform {
    const width = Math.max(bounds.width, 1);
    const height = Math.max(bounds.height, 1);
    const availableWidth = Math.max(size.width - padding * 2, 1);
    const availableHeight = Math.max(size.height - padding * 2, 1);
    const zoom = clampZoom(Math.min(availableWidth / width, availableHeight / height), MIN_ZOOM, maxZoom);
    return {
        zoom,
        panX: size.width / 2 - (bounds.x + width / 2) * zoom,
        panY: size.height / 2 - (bounds.y + height / 2) * zoom,
    };
}

/** Keep the zoom, move `bounds`' centre to the stage centre. */
export function centerTransform(
    transform: ViewportTransform,
    bounds: Rect,
    size: { width: number; height: number },
): ViewportTransform {
    return {
        zoom: transform.zoom,
        panX: size.width / 2 - (bounds.x + bounds.width / 2) * transform.zoom,
        panY: size.height / 2 - (bounds.y + bounds.height / 2) * transform.zoom,
    };
}

export interface DotGrid {
    /** Screen-pixel distance between neighbouring dots. */
    spacing: number;
    /** background-position offsets so dots track pan exactly. */
    offsetX: number;
    offsetY: number;
    /** 0–1 alpha for the dot colour; fades as dots crowd or spread. */
    opacity: number;
    /** Dot radius in screen px. */
    radius: number;
}

/**
 * Miro-style dot grid for a transform. Spacing follows zoom, folding by
 * powers of two so the on-screen density stays in a readable band instead
 * of turning into noise when zoomed far out or sparse when zoomed in.
 * Offsets are pan modulo spacing, so dots move 1:1 with the content.
 */
export function dotGrid(transform: ViewportTransform): DotGrid {
    let spacing = DOT_GRID_SPACING * transform.zoom;
    while (spacing < 12) spacing *= 2;
    while (spacing > 48) spacing /= 2;
    const mod = (value: number) => ((value % spacing) + spacing) % spacing;
    // Dots are most present near zoom 1 and soften toward the extremes.
    const zoomDistance = Math.abs(Math.log2(Math.max(transform.zoom, 0.01)));
    const opacity = Math.max(0.35, Math.min(1, 1 - zoomDistance * 0.18));
    return {
        spacing,
        offsetX: mod(transform.panX),
        offsetY: mod(transform.panY),
        opacity,
        radius: Math.max(0.8, Math.min(1.5, transform.zoom)),
    };
}

/** Bounds covering node centres plus a margin (for fit/center). */
export function boundsOfNodes<Id extends string>(
    nodes: readonly SelectableNode<Id>[],
    margin = 48,
): Rect {
    if (nodes.length === 0) return { x: 0, y: 0, width: 1, height: 1 };
    const xs = nodes.map((node) => node.x);
    const ys = nodes.map((node) => node.y);
    const minX = Math.min(...xs) - margin;
    const minY = Math.min(...ys) - margin;
    return {
        x: minX,
        y: minY,
        width: Math.max(...xs) + margin - minX,
        height: Math.max(...ys) + margin - minY,
    };
}

/**
 * Clamp a group-move delta so every moved node stays inside `bounds`
 * (shrunk by `inset`). The whole group stops together instead of nodes
 * piling up on the wall one by one.
 */
export function clampGroupDelta(
    positions: readonly Point[],
    delta: Point,
    bounds: Rect,
    inset = 0,
): Point {
    if (positions.length === 0) return delta;
    const minX = Math.min(...positions.map((point) => point.x));
    const maxX = Math.max(...positions.map((point) => point.x));
    const minY = Math.min(...positions.map((point) => point.y));
    const maxY = Math.max(...positions.map((point) => point.y));
    return {
        x: Math.min(
            Math.max(delta.x, bounds.x + inset - minX),
            bounds.x + bounds.width - inset - maxX,
        ),
        y: Math.min(
            Math.max(delta.y, bounds.y + inset - minY),
            bounds.y + bounds.height - inset - maxY,
        ),
    };
}
