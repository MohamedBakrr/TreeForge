import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Copy, Trash2 } from 'lucide-react';
import { BinaryTreeNode, NodeId } from '../trees/core/types';
import { calculateBinaryTreeLayout } from './layout/tree-layout';
import {
    isEditableTarget,
    useCanvasTool,
    useCanvasViewport,
} from './canvasViewport';
import {
    CanvasControls,
    DotBackground,
    MarqueeRect,
    SelectionBar,
} from './canvasChrome';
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
} from './selectionGeometry';

interface TreeCanvasProps {
    nodes: Map<NodeId, BinaryTreeNode<number>>;
    rootId: NodeId | null;
    activeNodeId?: NodeId | null;
    selectedNodeId?: NodeId | null;
    /** Multi-selection (marquee / Shift+click). Controlled when provided. */
    selectedNodeIds?: ReadonlySet<NodeId>;
    visitedNodes?: Set<NodeId>;
    onNodeSelect?: (nodeId: NodeId) => void;
    onSelectionChange?: (selectedIds: Set<NodeId>, primaryId: NodeId | null) => void;
    /** Bulk delete; the page applies it through the tree engine in order. */
    onDeleteSelected?: () => void;
    onCopySelected?: () => void;
    /** Double-click a node (page opens the value editor for it). */
    onNodeDoubleClick?: (nodeId: NodeId) => void;
    /** localStorage key so the camera survives a refresh. */
    cameraPersistKey?: string;
    width?: number;
    height?: number;
}

type Gesture =
    | { kind: 'pan'; pointerId: number; startX: number; startY: number; panX: number; panY: number }
    | {
        kind: 'marquee';
        pointerId: number;
        startClient: Point;
        startWorld: Point;
        base: Set<NodeId>;
        additive: boolean;
        moved: boolean;
    }
    | {
        kind: 'node';
        pointerId: number;
        startClient: Point;
        startOffsets: Map<NodeId, Point>;
    };

/**
 * BST/AVL canvas: click / Shift+click / marquee multi-selection, drag nodes
 * (a selected group moves together, each node still constrained so the
 * drawing keeps BST ordering), V select / H or Space pan, wheel + pinch
 * zoom around the cursor, and a dot grid that tracks the camera.
 */
export function TreeCanvas({
    nodes,
    rootId,
    activeNodeId,
    selectedNodeId,
    selectedNodeIds,
    visitedNodes,
    onNodeSelect,
    onSelectionChange,
    onDeleteSelected,
    onCopySelected,
    onNodeDoubleClick,
    cameraPersistKey,
    width = 800,
    height = 600,
}: TreeCanvasProps) {
    const gestureRef = useRef<Gesture | null>(null);
    const handledClickRef = useRef<{ nodeId: NodeId; time: number } | null>(null);
    const [internalSelection, setInternalSelection] = useState<Set<NodeId>>(() => new Set());
    const [internalPrimary, setInternalPrimary] = useState<NodeId | null>(null);
    const [nodeOffsets, setNodeOffsets] = useState<Map<NodeId, Point>>(() => new Map());
    const [marqueeRect, setMarqueeRect] = useState<Rect | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const shouldReduceMotion = useReducedMotion();

    // Derived, so the selection can never point at deleted nodes even if
    // the parent has not cleared it yet.
    const selection = useMemo(
        () => pruneSelection(selectedNodeIds ?? internalSelection, new Set(nodes.keys())),
        [selectedNodeIds, internalSelection, nodes],
    );
    const primaryId = selectedNodeId !== undefined ? selectedNodeId : internalPrimary;

    const viewport = useCanvasViewport({
        bounds: { x: 0, y: 0, width, height },
        maxFitZoom: 1.5,
        persistKey: cameraPersistKey,
    });
    const { size, transform, containerRef, viewBox, zoomStep, fit, center } = viewport;

    const emitSelection = (ids: Set<NodeId>, primary: NodeId | null) => {
        if (!selectedNodeIds) {
            setInternalSelection(ids);
            setInternalPrimary(primary);
        }
        if (onSelectionChange) {
            onSelectionChange(ids, primary);
        } else if (primary) {
            onNodeSelect?.(primary);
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

    const layout = useMemo(
        () => calculateBinaryTreeLayout(nodes, rootId, size.width, 50, 80, size.height),
        [nodes, rootId, size],
    );
    const positionedLayout = useMemo(() => {
        const positioned = new Map(layout);
        for (const [nodeId, offset] of nodeOffsets) {
            const node = positioned.get(nodeId);
            if (node) positioned.set(nodeId, { ...node, x: node.x + offset.x, y: node.y + offset.y });
        }
        return positioned;
    }, [layout, nodeOffsets]);

    useEffect(() => {
        setNodeOffsets((current) => {
            const next = new Map(current);
            let changed = false;
            for (const nodeId of next.keys()) {
                if (!nodes.has(nodeId)) {
                    next.delete(nodeId);
                    changed = true;
                }
            }
            return changed ? next : current;
        });
    }, [nodes]);

    const constrainNodeOffset = (
        nodeId: NodeId,
        offset: Point,
        parentPosition?: Point,
    ): Point => {
        const node = layout.get(nodeId);
        if (!node) return offset;

        const radius = 22;
        const minX = radius + 4;
        const maxX = Math.max(minX, size.width - radius - 4);
        const minY = radius + 4;
        const maxY = Math.max(minY, size.height - radius - 4);
        const horizontalGap = Math.min(50, Math.max(24, size.width / 12));
        const verticalGap = Math.min(52, Math.max(32, size.height / 8));
        const parent = node.parentId ? positionedLayout.get(node.parentId) : undefined;
        const parentPoint = parentPosition ?? (parent ? { x: parent.x, y: parent.y } : undefined);

        let left = minX;
        let right = maxX;
        let top = minY;

        if (parent && parentPoint) {
            top = Math.max(top, parentPoint.y + verticalGap);
            if (parent.leftId === nodeId) {
                right = Math.min(right, parentPoint.x - horizontalGap);
            } else if (parent.rightId === nodeId) {
                left = Math.max(left, parentPoint.x + horizontalGap);
            }
        }

        const x = node.x + offset.x;
        const y = node.y + offset.y;
        return {
            x: Math.max(left, Math.min(right, x)) - node.x,
            y: Math.max(top, Math.min(maxY, y)) - node.y,
        };
    };

    if (!rootId || layout.size === 0) {
        return (
            <div ref={containerRef} className="absolute inset-0">
                <DotBackground transform={transform} />
                <div className="relative flex h-full min-h-65 items-center justify-center px-6 text-center">
                    <div>
                        <p className="font-display text-xl text-text-primary">The tree is empty.</p>
                        <p className="mt-2 text-sm text-text-secondary">Insert a value to begin building its structure.</p>
                    </div>
                </div>
            </div>
        );
    }

    const fitBounds = boundsOfNodes(Array.from(positionedLayout.values()), 56);
    const selectableNodes = Array.from(positionedLayout.values()).map((node) => ({
        id: node.id,
        x: node.x,
        y: node.y,
        radiusX: 22,
        radiusY: 22,
    }));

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

    const selectNode = (nodeId: NodeId, additive: boolean): Set<NodeId> => {
        if (additive) {
            const next = toggleSelection(selection, nodeId);
            const primary = next.has(nodeId) ? nodeId : (Array.from(next)[next.size - 1] ?? null);
            emitSelection(next, primary);
            return next;
        }
        const next = new Set<NodeId>([nodeId]);
        emitSelection(next, nodeId);
        return next;
    };

    return (
        <div ref={containerRef} className="absolute inset-0 overflow-hidden">
            <DotBackground transform={transform} />
            <svg
                aria-label="Interactive binary tree visualization"
                className="absolute inset-0 h-full w-full"
                height="100%"
                preserveAspectRatio="none"
                role="group"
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
                        const next = applyMarqueeSelection(gesture.base, hitIds, gesture.additive);
                        emitSelection(next, hitIds[hitIds.length - 1] ?? (gesture.additive ? primaryId : null));
                        return;
                    }

                    // Node / group drag: every selected node follows the same
                    // delta, each clamped by its own BST-ordering constraint.
                    const delta = {
                        x: (event.clientX - gesture.startClient.x) / transform.zoom,
                        y: (event.clientY - gesture.startClient.y) / transform.zoom,
                    };
                    setNodeOffsets((current) => {
                        const next = new Map(current);
                        for (const [nodeId, startOffset] of gesture.startOffsets) {
                            const node = layout.get(nodeId);
                            const parentStart = node?.parentId
                                ? gesture.startOffsets.get(node.parentId)
                                : undefined;
                            const parentBase = node?.parentId ? layout.get(node.parentId) : undefined;
                            const parentPosition = parentStart && parentBase
                                ? {
                                    x: parentBase.x + parentStart.x + delta.x,
                                    y: parentBase.y + parentStart.y + delta.y,
                                }
                                : undefined;
                            next.set(nodeId, constrainNodeOffset(nodeId, {
                                x: startOffset.x + delta.x,
                                y: startOffset.y + delta.y,
                            }, parentPosition));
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
                        // Plain click on empty space clears; Shift+click keeps.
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
                viewBox={viewBox}
                width="100%"
            >
                <title>Tree diagram. Select nodes to inspect them; drag empty space to marquee-select.</title>

                <g aria-hidden="true">
                    <text
                        id="tree-canvas-drag-hint"
                        x={-transform.panX / transform.zoom + 16}
                        y={-transform.panY / transform.zoom + 24}
                        fill="#737871"
                        fontFamily="ui-sans-serif, system-ui, sans-serif"
                        fontSize="12"
                        pointerEvents="none"
                    >
                        V select · drag empty space to marquee · Shift+click adds · H/Space pan · wheel zoom
                    </text>

                    {Array.from(positionedLayout.values()).flatMap((node) => {
                        const edges = [];

                        if (node.leftId) {
                            const child = positionedLayout.get(node.leftId);
                            if (child) {
                                edges.push(
                                    <motion.line
                                        key={`${node.id}-${child.id}`}
                                        x1={node.x}
                                        y1={node.y}
                                        x2={child.x}
                                        y2={child.y}
                                        stroke="#737871"
                                        strokeOpacity="0.82"
                                        strokeWidth="1.5"
                                        initial={shouldReduceMotion ? false : { pathLength: 0, opacity: 0 }}
                                        animate={{ pathLength: 1, opacity: 1 }}
                                        transition={{ duration: shouldReduceMotion ? 0 : 0.2, ease: 'easeOut' }}
                                    />
                                );
                            }
                        }

                        if (node.rightId) {
                            const child = positionedLayout.get(node.rightId);
                            if (child) {
                                edges.push(
                                    <motion.line
                                        key={`${node.id}-${child.id}`}
                                        x1={node.x}
                                        y1={node.y}
                                        x2={child.x}
                                        y2={child.y}
                                        stroke="#737871"
                                        strokeOpacity="0.82"
                                        strokeWidth="1.5"
                                        initial={shouldReduceMotion ? false : { pathLength: 0, opacity: 0 }}
                                        animate={{ pathLength: 1, opacity: 1 }}
                                        transition={{ duration: shouldReduceMotion ? 0 : 0.2, ease: 'easeOut' }}
                                    />
                                );
                            }
                        }

                        return edges;
                    })}
                </g>

                {Array.from(positionedLayout.values()).map((node) => {
                    const isActive = activeNodeId === node.id;
                    const isPrimary = primaryId === node.id;
                    const isSelected = selection.has(node.id) || isPrimary;
                    const isVisited = visitedNodes?.has(node.id) ?? false;
                    const stroke = isActive || isSelected
                        ? '#c4ff68'
                        : isVisited
                            ? '#8ab4ff'
                            : '#737871';

                    return (
                        <motion.g
                            key={node.id}
                            animate={{
                                opacity: 1,
                                scale: 1,
                                x: node.x,
                                y: node.y,
                            }}
                            initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.94, x: node.x, y: node.y }}
                            transition={{
                                duration: shouldReduceMotion ? 0 : 0.18,
                                ease: 'easeOut',
                            }}
                            role="button"
                            tabIndex={0}
                            aria-label={`Select node ${node.value}`}
                            aria-pressed={isSelected}
                            onDoubleClick={(event) => {
                                if (!onNodeDoubleClick) return;
                                event.stopPropagation();
                                emitSelection(new Set([node.id]), node.id);
                                onNodeDoubleClick(node.id);
                            }}
                            onClick={(event) => {
                                // Pointer selection already ran on pointerdown;
                                // this covers click-only activation (assistive tech).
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
                                // Clicking a member of a group keeps the group
                                // (so it can be dragged) but inspects this node.
                                if (selection.has(node.id) && !event.shiftKey && primaryId !== node.id) {
                                    emitSelection(new Set(selection), node.id);
                                }
                                const nextSelection = selection.has(node.id) && !event.shiftKey
                                    ? selection
                                    : selectNode(node.id, event.shiftKey);
                                if (!nextSelection.has(node.id)) return; // Shift toggled it off.
                                const startOffsets = new Map<NodeId, Point>();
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
                                    if (movement) {
                                        const movingIds = selection.has(node.id) ? Array.from(selection) : [node.id];
                                        setNodeOffsets((current) => {
                                            const next = new Map(current);
                                            for (const id of movingIds) {
                                                const offset = next.get(id) ?? { x: 0, y: 0 };
                                                next.set(id, constrainNodeOffset(id, {
                                                    x: offset.x + movement.x,
                                                    y: offset.y + movement.y,
                                                }));
                                            }
                                            return next;
                                        });
                                    }
                                }
                            }}
                            aria-describedby="tree-canvas-drag-hint"
                            className="cursor-grab outline-none focus-visible:drop-shadow-[0_0_3px_rgba(196,255,104,0.8)] active:cursor-grabbing"
                        >
                            {isSelected && (
                                <circle
                                    r="29"
                                    fill="none"
                                    stroke="#6ee7d8"
                                    strokeWidth={isPrimary ? 2.5 : 2}
                                    strokeDasharray={isPrimary ? undefined : '4 3'}
                                    pointerEvents="none"
                                />
                            )}
                            <circle
                                r="22"
                                fill={isActive ? '#252b1c' : isSelected ? '#20251a' : isVisited ? '#17202a' : '#171918'}
                                stroke={stroke}
                                strokeWidth={isActive || isSelected ? 2.5 : 1.5}
                            />
                            <text
                                textAnchor="middle"
                                dy="0.35em"
                                fill="#f2f3ee"
                                fontFamily="ui-monospace, SFMono-Regular, monospace"
                                fontSize="13"
                                fontWeight="600"
                                pointerEvents="none"
                            >
                                {node.value}
                            </text>
                        </motion.g>
                    );
                })}

                {marqueeRect && <MarqueeRect rect={marqueeRect} />}
            </svg>
            <SelectionBar count={selection.size} onClear={() => emitSelection(new Set(), null)}>
                {onCopySelected && (
                    <button
                        type="button"
                        data-tip="Copy selected values (Ctrl+C)" data-tip-pos="top"
                        aria-label="Copy selected nodes"
                        onClick={onCopySelected}
                        className="tf-tip tf-icon-btn !h-9 !w-9"
                    >
                        <Copy aria-hidden="true" size={15} />
                    </button>
                )}
                {onDeleteSelected && (
                    <button
                        type="button"
                        data-tip="Delete selected nodes (one by one through the tree engine)" data-tip-pos="top"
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
