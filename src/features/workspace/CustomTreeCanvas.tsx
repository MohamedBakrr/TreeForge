import { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
    CustomTreeModel,
    CustomTreeNodeId,
    getCustomNode,
} from '../../trees/general-tree/customTree';
import { calculateGeneralTreeLayout } from '../../visualization/layout/general-tree-layout';
import {
    isEditableTarget,
    useCanvasTool,
    useCanvasViewport,
} from '../../visualization/canvasViewport';
import {
    CanvasControls,
    DotBackground,
    MarqueeRect,
    SelectionBar,
} from '../../visualization/canvasChrome';
import {
    Point,
    Rect,
    applyMarqueeSelection,
    boundsOfNodes,
    isDragDistance,
    nodeIdsInRect,
    normalizeRect,
    pruneSelection,
    toggleSelection,
} from '../../visualization/selectionGeometry';

export interface CustomTreeCanvasProps {
    tree: CustomTreeModel;
    selectedNodeId: CustomTreeNodeId | null;
    /** Multi-selection (marquee / Shift+click). Controlled when provided. */
    selectedNodeIds?: ReadonlySet<CustomTreeNodeId>;
    activeNodeId?: CustomTreeNodeId | null;
    visitedNodeIds?: ReadonlySet<CustomTreeNodeId>;
    onNodeSelect: (nodeId: CustomTreeNodeId) => void;
    onSelectionChange?: (selectedIds: Set<CustomTreeNodeId>, primaryId: CustomTreeNodeId | null) => void;
    /** Bulk delete; the page removes topmost selected subtrees in order. */
    onDeleteSelected?: () => void;
}

type Gesture =
    | { kind: 'pan'; pointerId: number; startX: number; startY: number; panX: number; panY: number }
    | {
        kind: 'marquee';
        pointerId: number;
        startClient: Point;
        startWorld: Point;
        base: Set<CustomTreeNodeId>;
        additive: boolean;
        moved: boolean;
    }
    | {
        kind: 'node';
        pointerId: number;
        startClient: Point;
        startOffsets: Map<CustomTreeNodeId, Point>;
    };

/**
 * SVG canvas for the free-form general tree: tidy n-ary layout, click /
 * Shift+click / marquee multi-selection, drag nodes to rearrange them
 * visually (a selected group moves together; offsets are view-only and
 * never change the tree structure), V select / H or Space pan, wheel +
 * pinch zoom around the cursor, dot grid tracking the camera. Node pills
 * widen with their label so text values stay readable.
 */
export function CustomTreeCanvas({
    tree,
    selectedNodeId,
    selectedNodeIds,
    activeNodeId,
    visitedNodeIds,
    onNodeSelect,
    onSelectionChange,
    onDeleteSelected,
}: CustomTreeCanvasProps) {
    const gestureRef = useRef<Gesture | null>(null);
    const handledClickRef = useRef<{ nodeId: CustomTreeNodeId; time: number } | null>(null);
    const [internalSelection, setInternalSelection] = useState<Set<CustomTreeNodeId>>(() => new Set());
    const [nodeOffsets, setNodeOffsets] = useState<Map<CustomTreeNodeId, Point>>(() => new Map());
    const [marqueeRect, setMarqueeRect] = useState<Rect | null>(null);
    const [isDragging, setIsDragging] = useState(false);

    const selection = useMemo(
        () => pruneSelection(
            selectedNodeIds ?? internalSelection,
            new Set(tree.nodes.map((node) => node.id)),
        ),
        [selectedNodeIds, internalSelection, tree],
    );

    const layout = useMemo(() => {
        if (!tree.rootId) return null;
        const childrenById = new Map<string, readonly string[]>(
            tree.nodes.map((node) => [node.id, node.childrenIds] as const),
        );
        return calculateGeneralTreeLayout(tree.rootId, childrenById, {
            horizontalGap: 112,
            rowHeight: 108,
            padding: 56,
        });
    }, [tree]);

    const viewport = useCanvasViewport({
        bounds: layout
            ? { x: 0, y: 0, width: layout.width, height: layout.height }
            : { x: 0, y: 0, width: 800, height: 600 },
        autoFit: true,
        maxFitZoom: 2,
    });
    const { transform, containerRef, viewBox, zoomStep, fit, center } = viewport;

    const emitSelection = (ids: Set<CustomTreeNodeId>, primary: CustomTreeNodeId | null) => {
        if (!selectedNodeIds) setInternalSelection(ids);
        if (onSelectionChange) {
            onSelectionChange(ids, primary);
        } else if (primary) {
            onNodeSelect(primary);
        }
    };

    const { tool, setTool, effectiveTool } = useCanvasTool({
        onEscape: () => emitSelection(new Set(), null),
    });

    useEffect(() => {
        if (!onDeleteSelected) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if ((event.key !== 'Delete' && event.key !== 'Backspace') || isEditableTarget(event.target)) return;
            if (selection.size === 0) return;
            event.preventDefault();
            onDeleteSelected();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onDeleteSelected, selection]);

    // Visual offsets never point at deleted nodes.
    useEffect(() => {
        const existing = new Set(tree.nodes.map((node) => node.id));
        setNodeOffsets((current) => {
            const next = new Map(current);
            let changed = false;
            for (const nodeId of next.keys()) {
                if (!existing.has(nodeId)) {
                    next.delete(nodeId);
                    changed = true;
                }
            }
            return changed ? next : current;
        });
    }, [tree]);

    if (!tree.rootId || !layout) {
        return (
            <div ref={containerRef} className="absolute inset-0">
                <DotBackground transform={transform} />
                <div className="relative flex h-full min-h-65 items-center justify-center px-6 text-center">
                    <div>
                        <p className="font-display text-xl text-text-primary">The tree is empty.</p>
                        <p className="mt-2 text-sm text-text-secondary">
                            Add a root value in Settings, or restore the starter tree.
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    const positionOf = (nodeId: CustomTreeNodeId): Point | null => {
        const base = layout.positions.get(nodeId);
        if (!base) return null;
        const offset = nodeOffsets.get(nodeId) ?? { x: 0, y: 0 };
        return { x: base.x + offset.x, y: base.y + offset.y };
    };

    const selectableNodes = tree.nodes.flatMap((node) => {
        const position = positionOf(node.id);
        if (!position) return [];
        const display = node.value.length > 12 ? `${node.value.slice(0, 11)}…` : node.value;
        const pillWidth = Math.max(48, display.length * 8.5 + 24);
        return [{ id: node.id, x: position.x, y: position.y, radiusX: pillWidth / 2, radiusY: 20 }];
    });
    const fitBounds = boundsOfNodes(selectableNodes, 56);

    const startPan = (event: React.PointerEvent) => {
        gestureRef.current = {
            kind: 'pan',
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            panX: transform.panX,
            panY: transform.panY,
        };
        setIsDragging(true);
        event.currentTarget.setPointerCapture?.(event.pointerId);
    };

    const selectNode = (nodeId: CustomTreeNodeId, additive: boolean): Set<CustomTreeNodeId> => {
        if (additive) {
            const next = toggleSelection(selection, nodeId);
            emitSelection(next, next.has(nodeId) ? nodeId : (Array.from(next)[next.size - 1] ?? null));
            return next;
        }
        const next = new Set<CustomTreeNodeId>([nodeId]);
        emitSelection(next, nodeId);
        return next;
    };

    return (
        <div ref={containerRef} className="absolute inset-0 overflow-hidden">
            <DotBackground transform={transform} />
            <svg
                aria-label="Your general tree. Select a node to edit it or add children."
                role="group"
                className="absolute inset-0 h-full w-full"
                preserveAspectRatio="none"
                viewBox={viewBox}
                style={{
                    touchAction: 'none',
                    cursor: effectiveTool === 'pan' ? (isDragging ? 'grabbing' : 'grab') : 'default',
                }}
                onPointerDownCapture={(event) => {
                    if (viewport.handlePinchPointerDown(event)) {
                        gestureRef.current = null;
                        setMarqueeRect(null);
                        setIsDragging(true);
                    }
                }}
                onPointerMoveCapture={(event) => {
                    viewport.handlePinchPointerMove(event);
                }}
                onPointerUpCapture={(event) => {
                    viewport.handlePinchPointerUp(event);
                    if (!viewport.pinchActiveRef.current) setIsDragging(false);
                }}
                onPointerDown={(event) => {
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
                }}
                onPointerMove={(event) => {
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

                    if (gesture.kind === 'marquee') {
                        const currentWorld = viewport.worldPoint(event.clientX, event.clientY);
                        if (!currentWorld) return;
                        if (!gesture.moved
                            && !isDragDistance(gesture.startClient, { x: event.clientX, y: event.clientY })) {
                            return;
                        }
                        gesture.moved = true;
                        const rect = normalizeRect(gesture.startWorld, currentWorld);
                        setMarqueeRect(rect);
                        const hitIds = nodeIdsInRect(selectableNodes, rect);
                        emitSelection(
                            applyMarqueeSelection(gesture.base, hitIds, gesture.additive),
                            hitIds[hitIds.length - 1] ?? (gesture.additive ? selectedNodeId : null),
                        );
                        return;
                    }

                    const delta = {
                        x: (event.clientX - gesture.startClient.x) / transform.zoom,
                        y: (event.clientY - gesture.startClient.y) / transform.zoom,
                    };
                    setNodeOffsets((current) => {
                        const next = new Map(current);
                        for (const [nodeId, startOffset] of gesture.startOffsets) {
                            next.set(nodeId, {
                                x: startOffset.x + delta.x,
                                y: startOffset.y + delta.y,
                            });
                        }
                        return next;
                    });
                }}
                onPointerUp={(event) => {
                    const gesture = gestureRef.current;
                    if (!gesture || gesture.pointerId !== event.pointerId) return;
                    gestureRef.current = null;
                    setIsDragging(false);
                    if (gesture.kind === 'marquee') {
                        setMarqueeRect(null);
                        if (!gesture.moved && !gesture.additive) {
                            emitSelection(new Set(), null);
                        }
                    }
                }}
                onPointerCancel={() => {
                    gestureRef.current = null;
                    setMarqueeRect(null);
                    setIsDragging(false);
                }}
            >
                <title>General tree diagram. Drag empty space to marquee-select; H or Space drags to pan.</title>
                <g aria-hidden="true">
                    {tree.nodes.flatMap((node) => {
                        const from = positionOf(node.id);
                        if (!from) return [];
                        return node.childrenIds.flatMap((childId) => {
                            const to = positionOf(childId);
                            if (!to) return [];
                            const isActiveEdge = activeNodeId === childId || visitedNodeIds?.has(childId);
                            return [(
                                <line
                                    key={`${node.id}-${childId}`}
                                    x1={from.x}
                                    y1={from.y + 20}
                                    x2={to.x}
                                    y2={to.y - 20}
                                    stroke={isActiveEdge ? '#c4ff68' : '#737871'}
                                    strokeOpacity={isActiveEdge ? 0.9 : 0.82}
                                    strokeWidth={isActiveEdge ? 2 : 1.5}
                                />
                            )];
                        });
                    })}
                </g>

                {tree.nodes.map((node) => {
                    const position = positionOf(node.id);
                    if (!position) return null;
                    const isRoot = node.id === tree.rootId;
                    const isPrimary = node.id === selectedNodeId;
                    const isSelected = selection.has(node.id) || isPrimary;
                    const isActive = node.id === activeNodeId;
                    const isVisited = visitedNodeIds?.has(node.id) ?? false;
                    const display = node.value.length > 12 ? `${node.value.slice(0, 11)}…` : node.value;
                    const pillWidth = Math.max(48, display.length * 8.5 + 24);
                    const stroke = isActive || isSelected ? '#c4ff68' : isVisited ? '#8ab4ff' : '#737871';
                    const fill = isActive ? '#c4ff68' : isSelected ? '#20251a' : isVisited ? '#17202a' : '#171918';
                    return (
                        <g
                            key={node.id}
                            transform={`translate(${position.x} ${position.y})`}
                            role="button"
                            tabIndex={0}
                            aria-label={`Select node ${node.value}${isRoot ? ' (root)' : ''}`}
                            aria-pressed={isSelected}
                            className="cursor-grab outline-none focus-visible:drop-shadow-[0_0_3px_rgba(196,255,104,0.8)] active:cursor-grabbing"
                            onClick={(event) => {
                                const handled = handledClickRef.current;
                                if (handled?.nodeId === node.id && Date.now() - handled.time < 600) return;
                                selectNode(node.id, event.shiftKey);
                            }}
                            onPointerDown={(event) => {
                                if (viewport.pinchActiveRef.current) return;
                                if (event.button === 1 || (event.button === 0 && effectiveTool === 'pan')) {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    startPan(event);
                                    return;
                                }
                                if (event.button !== 0) return;
                                event.stopPropagation();
                                handledClickRef.current = { nodeId: node.id, time: Date.now() };
                                if (selection.has(node.id) && !event.shiftKey && selectedNodeId !== node.id) {
                                    emitSelection(new Set(selection), node.id);
                                }
                                const nextSelection = selection.has(node.id) && !event.shiftKey
                                    ? selection
                                    : selectNode(node.id, event.shiftKey);
                                if (!nextSelection.has(node.id)) return;
                                const startOffsets = new Map<CustomTreeNodeId, Point>();
                                for (const id of nextSelection) {
                                    startOffsets.set(id, nodeOffsets.get(id) ?? { x: 0, y: 0 });
                                }
                                gestureRef.current = {
                                    kind: 'node',
                                    pointerId: event.pointerId,
                                    startClient: { x: event.clientX, y: event.clientY },
                                    startOffsets,
                                };
                                event.currentTarget.setPointerCapture?.(event.pointerId);
                                setIsDragging(true);
                            }}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    selectNode(node.id, event.shiftKey);
                                } else if (event.key.startsWith('Arrow')) {
                                    event.preventDefault();
                                    const step = event.shiftKey ? 20 : 8;
                                    const movements: Record<string, Point> = {
                                        ArrowLeft: { x: -step, y: 0 },
                                        ArrowRight: { x: step, y: 0 },
                                        ArrowUp: { x: 0, y: -step },
                                        ArrowDown: { x: 0, y: step },
                                    };
                                    const movement = movements[event.key];
                                    if (!movement) return;
                                    const movingIds = selection.has(node.id) ? Array.from(selection) : [node.id];
                                    setNodeOffsets((current) => {
                                        const next = new Map(current);
                                        for (const id of movingIds) {
                                            const offset = next.get(id) ?? { x: 0, y: 0 };
                                            next.set(id, { x: offset.x + movement.x, y: offset.y + movement.y });
                                        }
                                        return next;
                                    });
                                }
                            }}
                        >
                            <title>{getCustomNode(tree, node.id)?.value}</title>
                            {isRoot && (
                                <text
                                    y={-30}
                                    textAnchor="middle"
                                    fill="#c4ff68"
                                    fontFamily="ui-monospace, monospace"
                                    fontSize="9"
                                    letterSpacing="2"
                                >
                                    ROOT
                                </text>
                            )}
                            {isSelected && (
                                <rect
                                    x={-pillWidth / 2 - 6}
                                    y={-26}
                                    width={pillWidth + 12}
                                    height={52}
                                    rx={26}
                                    fill="none"
                                    stroke="#6ee7d8"
                                    strokeWidth={isPrimary ? 2.5 : 2}
                                    strokeDasharray={isPrimary ? undefined : '4 3'}
                                    pointerEvents="none"
                                />
                            )}
                            <rect
                                x={-pillWidth / 2}
                                y={-20}
                                width={pillWidth}
                                height={40}
                                rx={20}
                                fill={fill}
                                stroke={stroke}
                                strokeWidth={isActive || isSelected ? 2.5 : 1.5}
                            />
                            <text
                                textAnchor="middle"
                                dy="0.35em"
                                fill={isActive ? '#070a08' : '#f2f3ee'}
                                fontFamily="ui-monospace, SFMono-Regular, monospace"
                                fontSize="13"
                                fontWeight="600"
                                pointerEvents="none"
                            >
                                {display}
                            </text>
                        </g>
                    );
                })}

                {marqueeRect && <MarqueeRect rect={marqueeRect} />}
            </svg>
            <SelectionBar count={selection.size} onClear={() => emitSelection(new Set(), null)}>
                {onDeleteSelected && (
                    <button
                        type="button"
                        data-tip="Delete selected nodes and their subtrees" data-tip-pos="top"
                        aria-label="Delete selected nodes"
                        onClick={onDeleteSelected}
                        className="tf-tip tf-icon-btn !h-9 !w-9 hover:!text-error"
                    >
                        <Trash2 aria-hidden="true" size={15} />
                    </button>
                )}
            </SelectionBar>
            <CanvasControls zoom={transform.zoom} onZoomStep={zoomStep} onFit={() => fit(fitBounds)} onCenter={() => center(fitBounds)} tool={tool} onToolChange={setTool} />
        </div>
    );
}
