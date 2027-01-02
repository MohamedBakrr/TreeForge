import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent,
} from 'react';
import {
    Point,
    Rect,
    SelectableNode,
    applyMarqueeSelection,
    isDragDistance,
    nodeIdsInRect,
    normalizeRect,
    toggleSelection,
    ViewportTransform,
    centerTransform,
    clampZoom,
    fitTransform,
    screenToWorld,
    zoomAtPoint,
} from './selectionGeometry';

export type CanvasTool = 'select' | 'pan';

/** True when a keyboard event belongs to a form field, not the canvas. */
export function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(
        target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'),
    );
}

interface UseCanvasToolOptions {
    onEscape?: () => void;
    /** Controlled tool (graph editor: the page owns the tool rail). */
    tool?: CanvasTool;
    onToolChange?: (tool: CanvasTool) => void;
}

/**
 * V = select tool, H = pan tool, hold Space = temporary pan, Esc = clear
 * selection. Shortcuts never fire while typing in inputs/selects/textareas,
 * and Space is left alone on buttons/links/nodes so it still activates them.
 */
export function useCanvasTool({ onEscape, tool: controlledTool, onToolChange }: UseCanvasToolOptions = {}) {
    const [internalTool, setInternalTool] = useState<CanvasTool>('select');
    const [spaceHeld, setSpaceHeld] = useState(false);
    const tool = controlledTool ?? internalTool;
    const onEscapeRef = useRef(onEscape);
    const onToolChangeRef = useRef(onToolChange);

    useEffect(() => {
        onEscapeRef.current = onEscape;
        onToolChangeRef.current = onToolChange;
    }, [onEscape, onToolChange]);

    const setTool = useCallback((next: CanvasTool) => {
        setInternalTool(next);
        onToolChangeRef.current?.(next);
    }, []);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || isEditableTarget(event.target)) return;
            if (event.key === 'Escape') {
                onEscapeRef.current?.();
                return;
            }
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            const key = event.key.toLowerCase();
            if (key === 'v') {
                setTool('select');
            } else if (key === 'h') {
                setTool('pan');
            } else if (event.key === ' ') {
                const target = event.target instanceof Element ? event.target : null;
                if (target?.closest('button, a, [role="button"], [role="tab"]')) return;
                event.preventDefault();
                if (!event.repeat) setSpaceHeld(true);
            }
        };
        const handleKeyUp = (event: KeyboardEvent) => {
            if (event.key === ' ') setSpaceHeld(false);
        };
        const handleBlur = () => setSpaceHeld(false);
        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        window.addEventListener('blur', handleBlur);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            window.removeEventListener('blur', handleBlur);
        };
    }, [setTool]);

    return {
        tool,
        setTool,
        spaceHeld,
        /** Space temporarily overrides the active tool with pan. */
        effectiveTool: (spaceHeld ? 'pan' : tool) as CanvasTool,
    };
}

interface UseCanvasViewportOptions {
    /** World-space content bounds used for fit/center and auto-fit. */
    bounds: Rect;
    /** Refit on resize/content change until the user pans or zooms. */
    autoFit?: boolean;
    /** Changing this resets the "user moved the camera" flag and refits. */
    autoFitKey?: string;
    fitPadding?: number;
    maxFitZoom?: number;
    /**
     * localStorage key for the camera. When set, a pan/zoom the user made
     * is restored on refresh instead of refitting; pressing Fit clears it
     * so the next visit auto-fits again.
     */
    persistKey?: string;
}

function readPersistedTransform(key: string | undefined): ViewportTransform | null {
    if (!key) return null;
    try {
        const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? 'null');
        if (typeof parsed !== 'object' || parsed === null) return null;
        const { zoom, panX, panY } = parsed as Record<string, unknown>;
        if (
            typeof zoom !== 'number' || !Number.isFinite(zoom)
            || typeof panX !== 'number' || !Number.isFinite(panX)
            || typeof panY !== 'number' || !Number.isFinite(panY)
            || Math.abs(panX) > 100000 || Math.abs(panY) > 100000
        ) return null;
        return { zoom: clampZoom(zoom), panX, panY };
    } catch {
        return null;
    }
}

/**
 * Shared pan/zoom camera for every workspace canvas: drag pan, wheel zoom
 * around the cursor, two-finger pinch, fit/center, and the viewBox +
 * dot-grid numbers derived from one transform (screen = world*zoom + pan).
 */
export function useCanvasViewport({
    bounds,
    autoFit = false,
    autoFitKey,
    fitPadding = 32,
    maxFitZoom = 1.5,
    persistKey,
}: UseCanvasViewportOptions) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState(() => ({
        width: Math.max(Math.round(bounds.width), 1),
        height: Math.max(Math.round(bounds.height), 1),
    }));
    const [restoredTransform] = useState(() => readPersistedTransform(persistKey));
    const [transform, setTransformState] = useState<ViewportTransform>(
        () => restoredTransform ?? { zoom: 1, panX: 0, panY: 0 },
    );
    // A restored camera counts as "user moved it": auto-fit must not
    // override the exact place the user left.
    const interactedRef = useRef(restoredTransform !== null);
    const boundsRef = useRef(bounds);
    const transformRef = useRef(transform);
    const sizeRef = useRef(size);
    const touchPointersRef = useRef(new Map<number, { x: number; y: number }>());
    const pinchRef = useRef<{
        distance: number;
        zoom: number;
        anchorWorldX: number;
        anchorWorldY: number;
    } | null>(null);
    const pinchActiveRef = useRef(false);

    useEffect(() => {
        boundsRef.current = bounds;
        transformRef.current = transform;
        sizeRef.current = size;
    }, [bounds, transform, size]);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const updateSize = () => {
            const rect = container.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
                setSize((current) => (
                    Math.round(rect.width) === current.width && Math.round(rect.height) === current.height
                        ? current
                        : { width: Math.round(rect.width), height: Math.round(rect.height) }
                ));
            }
        };
        updateSize();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(updateSize);
        observer.observe(container);
        return () => observer.disconnect();
    }, []);

    const boundsKey = `${bounds.x},${bounds.y},${bounds.width},${bounds.height}`;
    const firstAutoFitKeyRef = useRef(true);
    useEffect(() => {
        // On mount a restored camera wins over the initial auto-fit key;
        // later key changes (example swap) refit as before.
        if (firstAutoFitKeyRef.current) {
            firstAutoFitKeyRef.current = false;
            if (restoredTransform) return;
        }
        interactedRef.current = false;
    }, [autoFitKey, restoredTransform]);

    // Persist the camera (debounced) once the user has moved it, so a
    // refresh lands on the same pan/zoom.
    useEffect(() => {
        if (!persistKey || !interactedRef.current) return;
        const timer = window.setTimeout(() => {
            try {
                window.localStorage.setItem(persistKey, JSON.stringify(transform));
            } catch {
                // Storage blocked: camera simply will not persist.
            }
        }, 250);
        return () => window.clearTimeout(timer);
    }, [persistKey, transform]);

    useEffect(() => {
        if (!autoFit || interactedRef.current) return;
        setTransformState(fitTransform(boundsRef.current, size, fitPadding, maxFitZoom));
        // boundsKey stands in for the bounds object identity.
    }, [autoFit, autoFitKey, boundsKey, size, fitPadding, maxFitZoom]);

    const setTransform = useCallback((next: ViewportTransform, options?: { keepAutoFit?: boolean }) => {
        if (!options?.keepAutoFit) interactedRef.current = true;
        setTransformState(next);
    }, []);

    const screenPoint = useCallback((clientX: number, clientY: number) => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return null;
        return { x: clientX - rect.left, y: clientY - rect.top };
    }, []);

    const worldPoint = useCallback((clientX: number, clientY: number) => {
        const screen = screenPoint(clientX, clientY);
        if (!screen) return null;
        return screenToWorld(screen, transformRef.current);
    }, [screenPoint]);

    const panBy = useCallback((dx: number, dy: number) => {
        interactedRef.current = true;
        setTransformState((current) => ({ ...current, panX: current.panX + dx, panY: current.panY + dy }));
    }, []);

    const zoomAtClient = useCallback((clientX: number, clientY: number, factor: number) => {
        const anchor = screenPoint(clientX, clientY);
        if (!anchor) return;
        interactedRef.current = true;
        setTransformState((current) => zoomAtPoint(current, anchor, current.zoom * factor));
    }, [screenPoint]);

    const zoomStep = useCallback((direction: 1 | -1) => {
        interactedRef.current = true;
        setTransformState((current) => zoomAtPoint(
            current,
            { x: sizeRef.current.width / 2, y: sizeRef.current.height / 2 },
            current.zoom * (direction > 0 ? 1.25 : 0.8),
        ));
    }, []);

    const fit = useCallback((override?: Rect) => {
        // Fitting re-arms auto-fit: resizes keep the content framed until
        // the user deliberately pans/zooms away again. It also forgets
        // the persisted camera, so a refresh auto-fits too.
        interactedRef.current = false;
        if (persistKey) {
            try {
                window.localStorage.removeItem(persistKey);
            } catch {
                // ignore
            }
        }
        setTransformState(fitTransform(override ?? boundsRef.current, sizeRef.current, fitPadding, maxFitZoom));
    }, [fitPadding, maxFitZoom, persistKey]);

    const center = useCallback((override?: Rect) => {
        interactedRef.current = true;
        setTransformState((current) => centerTransform(current, override ?? boundsRef.current, sizeRef.current));
    }, []);

    // Wheel zoom around the cursor. Native non-passive listener so the page
    // never scrolls/zooms instead; trackpad pinch arrives as ctrl+wheel.
    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const handleWheel = (event: WheelEvent) => {
            event.preventDefault();
            const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
            const factor = Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0015));
            const rect = container.getBoundingClientRect();
            interactedRef.current = true;
            setTransformState((current) => zoomAtPoint(
                current,
                { x: event.clientX - rect.left, y: event.clientY - rect.top },
                current.zoom * factor,
            ));
        };
        container.addEventListener('wheel', handleWheel, { passive: false });
        return () => container.removeEventListener('wheel', handleWheel);
    }, []);

    /**
     * Pinch plumbing: canvases call these from capture-phase pointer
     * handlers. Returning true means "pinch owns this gesture — cancel any
     * marquee/node drag and skip the normal move handling".
     */
    const handlePinchPointerDown = useCallback((event: ReactPointerEvent): boolean => {
        if (event.pointerType !== 'touch') return pinchActiveRef.current;
        touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (touchPointersRef.current.size !== 2) return pinchActiveRef.current;
        const [first, second] = Array.from(touchPointersRef.current.values());
        const distance = Math.hypot(second.x - first.x, second.y - first.y);
        const midpoint = screenPoint((first.x + second.x) / 2, (first.y + second.y) / 2);
        if (!distance || !midpoint) return false;
        const anchorWorld = screenToWorld(midpoint, transformRef.current);
        pinchRef.current = {
            distance,
            zoom: transformRef.current.zoom,
            anchorWorldX: anchorWorld.x,
            anchorWorldY: anchorWorld.y,
        };
        pinchActiveRef.current = true;
        interactedRef.current = true;
        return true;
    }, [screenPoint]);

    const handlePinchPointerMove = useCallback((event: ReactPointerEvent): boolean => {
        if (touchPointersRef.current.has(event.pointerId)) {
            touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        }
        const pinch = pinchRef.current;
        if (!pinch || touchPointersRef.current.size < 2) return false;
        const [first, second] = Array.from(touchPointersRef.current.values());
        const distance = Math.hypot(second.x - first.x, second.y - first.y);
        const midpoint = screenPoint((first.x + second.x) / 2, (first.y + second.y) / 2);
        if (!distance || !midpoint) return true;
        const zoom = clampZoom(pinch.zoom * distance / pinch.distance);
        setTransformState({
            zoom,
            panX: midpoint.x - pinch.anchorWorldX * zoom,
            panY: midpoint.y - pinch.anchorWorldY * zoom,
        });
        return true;
    }, [screenPoint]);

    const handlePinchPointerUp = useCallback((event: ReactPointerEvent) => {
        touchPointersRef.current.delete(event.pointerId);
        if (touchPointersRef.current.size < 2) {
            pinchRef.current = null;
            pinchActiveRef.current = false;
        }
    }, []);

    const viewBox = `${-transform.panX / transform.zoom} ${-transform.panY / transform.zoom} ${size.width / transform.zoom} ${size.height / transform.zoom}`;

    return {
        containerRef,
        size,
        transform,
        zoom: transform.zoom,
        viewBox,
        screenPoint,
        worldPoint,
        setTransform,
        panBy,
        zoomAtClient,
        zoomStep,
        fit,
        center,
        pinchActiveRef,
        handlePinchPointerDown,
        handlePinchPointerMove,
        handlePinchPointerUp,
    };
}

export type CanvasViewport = ReturnType<typeof useCanvasViewport>;


interface UseMarqueeSelectionOptions<Id extends string> {
    viewport: CanvasViewport;
    /** Node centres (world coords) for marquee hit-testing. */
    nodes: readonly SelectableNode<Id>[];
    /** Changing this clears the selection (example/model swap). */
    resetKey?: string;
}

/**
 * Selection + gestures for read-only canvases (graph examples, game tree,
 * converted tree): click / Shift+click / marquee inspect-selection, V/H/
 * Space tools, drag pan, pinch — same behaviour as the editable canvases,
 * minus node dragging and destructive actions.
 */
export function useMarqueeSelection<Id extends string>({
    viewport,
    nodes,
    resetKey,
}: UseMarqueeSelectionOptions<Id>) {
    const [selection, setSelection] = useState<Set<Id>>(() => new Set());
    const [primaryId, setPrimaryId] = useState<Id | null>(null);
    const [marqueeRect, setMarqueeRect] = useState<Rect | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const gestureRef = useRef<
        | { kind: 'pan'; pointerId: number; startX: number; startY: number; panX: number; panY: number }
        | {
            kind: 'marquee';
            pointerId: number;
            startClient: Point;
            startWorld: Point;
            base: Set<Id>;
            additive: boolean;
            moved: boolean;
        }
        | null
    >(null);
    const handledClickRef = useRef<{ nodeId: Id; time: number } | null>(null);
    const nodesRef = useRef(nodes);

    useEffect(() => {
        nodesRef.current = nodes;
    }, [nodes]);

    const emitSelection = useCallback((ids: Set<Id>, primary: Id | null) => {
        setSelection(ids);
        setPrimaryId(primary);
    }, []);

    const clearSelection = useCallback(() => emitSelection(new Set(), null), [emitSelection]);

    // Clear on model/example swap: adjust state during render when the
    // key changes (the React-recommended alternative to an effect).
    const [prevResetKey, setPrevResetKey] = useState(resetKey);
    if (resetKey !== prevResetKey) {
        setPrevResetKey(resetKey);
        setSelection(new Set());
        setPrimaryId(null);
    }

    const { tool, setTool, effectiveTool } = useCanvasTool({ onEscape: clearSelection });
    const { transform } = viewport;

    const selectNode = (nodeId: Id, additive: boolean) => {
        if (additive) {
            const next = toggleSelection(selection, nodeId);
            emitSelection(next, next.has(nodeId) ? nodeId : (Array.from(next)[next.size - 1] ?? null));
            return;
        }
        emitSelection(new Set<Id>([nodeId]), nodeId);
    };

    const startPan = (event: ReactPointerEvent) => {
        gestureRef.current = {
            kind: 'pan',
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            panX: transform.panX,
            panY: transform.panY,
        };
        setIsDragging(true);
        (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    };

    const svgProps = {
        style: {
            touchAction: 'none' as const,
            cursor: effectiveTool === 'pan' ? (isDragging ? 'grabbing' : 'grab') : 'default',
        },
        onPointerDownCapture: (event: ReactPointerEvent<SVGSVGElement>) => {
            if (viewport.handlePinchPointerDown(event)) {
                gestureRef.current = null;
                setMarqueeRect(null);
                setIsDragging(true);
            }
        },
        onPointerMoveCapture: (event: ReactPointerEvent<SVGSVGElement>) => {
            viewport.handlePinchPointerMove(event);
        },
        onPointerUpCapture: (event: ReactPointerEvent<SVGSVGElement>) => {
            viewport.handlePinchPointerUp(event);
            if (!viewport.pinchActiveRef.current) setIsDragging(false);
        },
        onPointerDown: (event: ReactPointerEvent<SVGSVGElement>) => {
            if (viewport.pinchActiveRef.current) return;
            if ((event.target as Element).closest('[role="button"]')) return;
            if (event.button === 1 || (event.button === 0 && effectiveTool === 'pan')) {
                event.preventDefault();
                startPan(event);
                return;
            }
            if (event.button !== 0) return;
            const startWorld = viewport.worldPoint(event.clientX, event.clientY);
            if (!startWorld) return;
            gestureRef.current = {
                kind: 'marquee',
                pointerId: event.pointerId,
                startClient: { x: event.clientX, y: event.clientY },
                startWorld,
                base: new Set(selection),
                additive: event.shiftKey,
                moved: false,
            };
            event.currentTarget.setPointerCapture?.(event.pointerId);
        },
        onPointerMove: (event: ReactPointerEvent<SVGSVGElement>) => {
            if (viewport.pinchActiveRef.current) return;
            const gesture = gestureRef.current;
            if (!gesture || gesture.pointerId !== event.pointerId) return;
            if (gesture.kind === 'pan') {
                viewport.setTransform({
                    zoom: transform.zoom,
                    panX: gesture.panX + event.clientX - gesture.startX,
                    panY: gesture.panY + event.clientY - gesture.startY,
                });
                return;
            }
            const currentWorld = viewport.worldPoint(event.clientX, event.clientY);
            if (!currentWorld) return;
            if (!gesture.moved
                && !isDragDistance(gesture.startClient, { x: event.clientX, y: event.clientY })) {
                return;
            }
            gesture.moved = true;
            const rect = normalizeRect(gesture.startWorld, currentWorld);
            setMarqueeRect(rect);
            const hitIds = nodeIdsInRect(nodesRef.current, rect);
            emitSelection(
                applyMarqueeSelection(gesture.base, hitIds, gesture.additive),
                hitIds[hitIds.length - 1] ?? (gesture.additive ? primaryId : null),
            );
        },
        onPointerUp: (event: ReactPointerEvent<SVGSVGElement>) => {
            const gesture = gestureRef.current;
            if (!gesture || gesture.pointerId !== event.pointerId) return;
            gestureRef.current = null;
            setIsDragging(false);
            if (gesture.kind === 'marquee') {
                setMarqueeRect(null);
                if (!gesture.moved && !gesture.additive) clearSelection();
            }
        },
        onPointerCancel: () => {
            gestureRef.current = null;
            setMarqueeRect(null);
            setIsDragging(false);
        },
    };

    const nodeProps = (nodeId: Id) => ({
        role: 'button' as const,
        tabIndex: 0,
        'aria-pressed': selection.has(nodeId),
        className: 'cursor-pointer outline-none focus-visible:drop-shadow-[0_0_3px_rgba(110,231,216,0.8)]',
        onPointerDown: (event: ReactPointerEvent<SVGGElement>) => {
            if (viewport.pinchActiveRef.current) return;
            if (event.button === 1 || (event.button === 0 && effectiveTool === 'pan')) {
                event.preventDefault();
                event.stopPropagation();
                startPan(event);
                return;
            }
            if (event.button !== 0) return;
            event.stopPropagation();
            handledClickRef.current = { nodeId, time: Date.now() };
            selectNode(nodeId, event.shiftKey);
        },
        onClick: (event: React.MouseEvent) => {
            const handled = handledClickRef.current;
            if (handled?.nodeId === nodeId && Date.now() - handled.time < 600) return;
            selectNode(nodeId, event.shiftKey);
        },
        onKeyDown: (event: React.KeyboardEvent) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                selectNode(nodeId, event.shiftKey);
            }
        },
    });

    return {
        selection,
        primaryId,
        marqueeRect,
        isDragging,
        tool,
        setTool,
        effectiveTool,
        clearSelection,
        svgProps,
        nodeProps,
    };
}
