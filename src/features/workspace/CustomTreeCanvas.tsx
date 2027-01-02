import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, CopyPlus, Trash2, X } from 'lucide-react';
import {
    CustomTreeModel,
    CustomTreeNodeId,
    getCustomNode,
    rootsOf,
} from '../../trees/general-tree/customTree';
import { calculateGeneralTreeLayout } from '../../visualization/layout/general-tree-layout';
import {
    isEditableTarget,
    useCanvasTool,
    useCanvasViewport,
} from '../../visualization/canvasViewport';
import {
    CanvasControls,
    CanvasLegend,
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
import { placePopover } from '../../visualization/popoverPlacement';
import type { AlphaBetaBounds, GamePlayer } from '../../trees/general-tree/gameTree';

/** Exam-style game overlay: backed-up values, α/β, pruned branches, levels. */
export interface CustomTreeGameOverlay {
    values: Record<CustomTreeNodeId, number>;
    bounds: Record<CustomTreeNodeId, AlphaBetaBounds>;
    prunedIds: ReadonlySet<CustomTreeNodeId>;
    prunedTopIds: ReadonlySet<CustomTreeNodeId>;
    playerById: Record<CustomTreeNodeId, GamePlayer>;
    depthById: Record<CustomTreeNodeId, number>;
    bestPathIds: ReadonlySet<CustomTreeNodeId>;
    showBounds: boolean;
}

/** Free-builder tools, mirroring the graph editor rail. */
export type CustomTreeTool = 'move' | 'pan' | 'add-node' | 'connect' | 'delete';

export interface CustomTreeCanvasProps {
    tree: CustomTreeModel;
    tool: CustomTreeTool;
    connectFromId: CustomTreeNodeId | null;
    selectedNodeId: CustomTreeNodeId | null;
    /** Multi-selection (marquee / Shift+click). Controlled when provided. */
    selectedNodeIds?: ReadonlySet<CustomTreeNodeId>;
    activeNodeId?: CustomTreeNodeId | null;
    visitedNodeIds?: ReadonlySet<CustomTreeNodeId>;
    /** Minimax / alpha-beta overlay for the current playback step. */
    gameOverlay?: CustomTreeGameOverlay | null;
    /** Click a MAX / MIN level label during a game run to flip that level. */
    onToggleGameLevel?: (depth: number) => void;
    legendText?: string;
    onNodeSelect: (nodeId: CustomTreeNodeId) => void;
    onSelectionChange?: (selectedIds: Set<CustomTreeNodeId>, primaryId: CustomTreeNodeId | null) => void;
    /** Bulk delete; the page removes topmost selected subtrees in order. */
    onDeleteSelected?: () => void;
    onCopySelected?: () => void;
    onDuplicateSelected?: () => void;
    /**
     * Double-click rename commit. Return an error message to keep the
     * popover open, or null on success.
     */
    onRenameNode?: (nodeId: CustomTreeNodeId, value: string) => string | null;
    onToolChange: (tool: CustomTreeTool) => void;
    /**
     * Add-node tool click on empty canvas. `positions` is every node's
     * current on-screen position, so the page can materialise the tidy
     * layout into the model before the structure changes under it.
     */
    onAddNodeAt: (point: Point, positions: ReadonlyMap<CustomTreeNodeId, Point>) => void;
    /** Drag / arrow-key move commit, with the full position snapshot. */
    onMoveNodes: (
        moves: Array<{ nodeId: CustomTreeNodeId; x: number; y: number }>,
        positions: ReadonlyMap<CustomTreeNodeId, Point>,
    ) => void;
    /** Node click in connect / delete tools; the page owns the rules. */
    onNodeActivate: (nodeId: CustomTreeNodeId) => void;
    /** Delete-tool click on a parent→child link: detach the child. */
    onDisconnect: (childId: CustomTreeNodeId) => void;
    /** Empty-canvas click in connect / delete tools, or Escape. */
    onBackgroundActivate: () => void;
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
        startPositions: Map<CustomTreeNodeId, Point>;
        moved: boolean;
    };

/**
 * SVG canvas for the free-form general tree, built like the graph editor:
 * add-node clicks drop a node where you click, drag moves nodes freely
 * (positions persist in the model), connect clicks link parent → child,
 * delete clicks remove a node or detach a link. Nodes without a stored
 * position (starter / older saves) fall back to a tidy forest layout.
 * Marquee + Shift selection, V/H/Space tools, wheel + pinch zoom around
 * the cursor, and the Miro-style dot grid all match the other workspaces.
 */
export function CustomTreeCanvas({
    tree,
    tool,
    connectFromId,
    selectedNodeId,
    selectedNodeIds,
    activeNodeId,
    visitedNodeIds,
    gameOverlay,
    onToggleGameLevel,
    legendText,
    onNodeSelect,
    onSelectionChange,
    onDeleteSelected,
    onCopySelected,
    onDuplicateSelected,
    onRenameNode,
    onToolChange,
    onAddNodeAt,
    onMoveNodes,
    onNodeActivate,
    onDisconnect,
    onBackgroundActivate,
}: CustomTreeCanvasProps) {
    const gestureRef = useRef<Gesture | null>(null);
    const handledClickRef = useRef<{ nodeId: CustomTreeNodeId; time: number } | null>(null);
    const [internalSelection, setInternalSelection] = useState<Set<CustomTreeNodeId>>(() => new Set());
    const [dragPositions, setDragPositions] = useState<Map<CustomTreeNodeId, Point>>(() => new Map());
    const [marqueeRect, setMarqueeRect] = useState<Rect | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [cursorWorld, setCursorWorld] = useState<Point | null>(null);
    const [renameEdit, setRenameEdit] = useState<{
        nodeId: CustomTreeNodeId;
        anchor: Point;
        value: string;
        error: string | null;
        session: number;
    } | null>(null);
    const renameSessionRef = useRef(0);
    const renameInputRef = useRef<HTMLInputElement | null>(null);
    const renameFormRef = useRef<HTMLFormElement | null>(null);

    const selection = useMemo(
        () => pruneSelection(
            selectedNodeIds ?? internalSelection,
            new Set(tree.nodes.map((node) => node.id)),
        ),
        [selectedNodeIds, internalSelection, tree],
    );

    const roots = useMemo(() => rootsOf(tree), [tree]);

    /**
     * Current position of every node: the stored free position when the
     * user placed/dragged it, otherwise its tidy-layout slot. Forest
     * components are laid out side by side in root order.
     */
    const positions = useMemo(() => {
        const childrenById = new Map<string, readonly string[]>(
            tree.nodes.map((node) => [node.id, node.childrenIds] as const),
        );
        const tidy = new Map<CustomTreeNodeId, Point>();
        let offsetX = 0;
        for (const rootId of roots) {
            const layout = calculateGeneralTreeLayout(rootId, childrenById, {
                horizontalGap: 112,
                rowHeight: 108,
                padding: 56,
            });
            for (const [nodeId, position] of layout.positions) {
                tidy.set(nodeId, { x: position.x + offsetX, y: position.y });
            }
            offsetX += layout.width + 72;
        }
        const result = new Map<CustomTreeNodeId, Point>();
        for (const node of tree.nodes) {
            const stored = node.x !== undefined && node.y !== undefined
                ? { x: node.x, y: node.y }
                : null;
            const base = stored ?? tidy.get(node.id) ?? { x: 120, y: 120 };
            result.set(node.id, dragPositions.get(node.id) ?? base);
        }
        return result;
    }, [tree, roots, dragPositions]);

    const selectableNodes = tree.nodes.flatMap((node) => {
        const position = positions.get(node.id);
        if (!position) return [];
        const display = node.value.length > 12 ? `${node.value.slice(0, 11)}…` : node.value;
        const pillWidth = Math.max(48, display.length * 8.5 + 24);
        return [{ id: node.id, x: position.x, y: position.y, radiusX: pillWidth / 2, radiusY: 20 }];
    });
    const fitBounds = selectableNodes.length > 0
        ? boundsOfNodes(selectableNodes, gameOverlay ? 120 : 56)
        : { x: 0, y: 0, width: 800, height: 600 };

    const viewport = useCanvasViewport({
        bounds: fitBounds,
        autoFit: true,
        maxFitZoom: 2,
        persistKey: 'treeforge:camera:custom-tree:v1',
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

    const { spaceHeld } = useCanvasTool({
        tool: tool === 'pan' ? 'pan' : 'select',
        onToolChange: (next) => onToolChange(next === 'pan' ? 'pan' : 'move'),
        onEscape: () => {
            emitSelection(new Set(), null);
            onBackgroundActivate();
        },
    });
    const panGestureActive = tool === 'pan' || spaceHeld;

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

    const commitMoves = (finalPositions: Map<CustomTreeNodeId, Point>) => {
        const snapshot = new Map(positions);
        for (const [nodeId, point] of finalPositions) snapshot.set(nodeId, point);
        onMoveNodes(
            Array.from(finalPositions.entries()).map(([nodeId, point]) => ({
                nodeId,
                x: Math.round(point.x),
                y: Math.round(point.y),
            })),
            snapshot,
        );
    };

    const renameSession = renameEdit?.session;
    useEffect(() => {
        if (renameSession === undefined) return;
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
    }, [renameSession]);

    useEffect(() => {
        if (renameSession === undefined) return;
        const handlePointerDown = (event: globalThis.PointerEvent) => {
            if (renameFormRef.current && !renameFormRef.current.contains(event.target as Node)) {
                setRenameEdit(null);
            }
        };
        document.addEventListener('pointerdown', handlePointerDown);
        return () => document.removeEventListener('pointerdown', handlePointerDown);
    }, [renameSession]);

    const renamePlacement = renameEdit
        ? placePopover({
            anchor: {
                x: renameEdit.anchor.x * transform.zoom + transform.panX,
                y: renameEdit.anchor.y * transform.zoom + transform.panY,
            },
            clearance: 26 * transform.zoom,
            container: viewport.size,
            popover: { width: 192, height: 132 },
        })
        : null;

    const commitRename = () => {
        if (!renameEdit) return;
        const error = onRenameNode?.(renameEdit.nodeId, renameEdit.value);
        if (error) {
            setRenameEdit({ ...renameEdit, error });
            return;
        }
        setRenameEdit(null);
    };

    const connectFromPosition = connectFromId ? positions.get(connectFromId) : undefined;

    return (
        <div ref={containerRef} className="absolute inset-0 overflow-hidden">
            <DotBackground transform={transform} />
            <svg
                aria-label="Your general tree. Use the editor tools to add, connect, move, or delete nodes."
                role="group"
                className="absolute inset-0 h-full w-full"
                preserveAspectRatio="none"
                viewBox={viewBox}
                style={{
                    touchAction: 'none',
                    cursor: panGestureActive
                        ? (isDragging ? 'grabbing' : 'grab')
                        : tool === 'add-node'
                            ? 'copy'
                            : tool === 'connect' || tool === 'delete'
                                ? 'pointer'
                                : 'default',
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
                    if (event.button === 1 || (event.button === 0 && panGestureActive)) {
                        event.preventDefault();
                        startPan(event);
                        return;
                    }
                    if (event.button !== 0) return;
                    const startWorld = viewport.worldPoint(event.clientX, event.clientY);
                    if (!startWorld) return;
                    if (tool === 'add-node') {
                        onAddNodeAt(
                            { x: Math.round(startWorld.x), y: Math.round(startWorld.y) },
                            positions,
                        );
                        return;
                    }
                    if (tool === 'connect' || tool === 'delete') {
                        onBackgroundActivate();
                        return;
                    }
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
                    if (connectFromId) {
                        setCursorWorld(viewport.worldPoint(event.clientX, event.clientY));
                    }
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

                    if (!gesture.moved
                        && !isDragDistance(gesture.startClient, { x: event.clientX, y: event.clientY })) {
                        return;
                    }
                    gesture.moved = true;
                    const delta = {
                        x: (event.clientX - gesture.startClient.x) / transform.zoom,
                        y: (event.clientY - gesture.startClient.y) / transform.zoom,
                    };
                    const next = new Map<CustomTreeNodeId, Point>();
                    for (const [nodeId, start] of gesture.startPositions) {
                        next.set(nodeId, { x: start.x + delta.x, y: start.y + delta.y });
                    }
                    setDragPositions(next);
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
                    if (gesture.kind === 'node' && gesture.moved) {
                        commitMoves(new Map(dragPositions));
                        setDragPositions(new Map());
                    }
                }}
                onPointerCancel={() => {
                    gestureRef.current = null;
                    setMarqueeRect(null);
                    setDragPositions(new Map());
                    setIsDragging(false);
                }}
            >
                <title>General tree diagram. Add, connect, move, and delete nodes with the editor tools; H or Space drags to pan.</title>
                <g>
                    {tree.nodes.flatMap((node) => {
                        const from = positions.get(node.id);
                        if (!from) return [];
                        return node.childrenIds.flatMap((childId) => {
                            const to = positions.get(childId);
                            if (!to) return [];
                            const isActiveEdge = activeNodeId === childId || visitedNodeIds?.has(childId);
                            const isPrunedEdge = gameOverlay?.prunedIds.has(childId) ?? false;
                            const isBestEdge = Boolean(gameOverlay
                                && gameOverlay.bestPathIds.has(node.id)
                                && gameOverlay.bestPathIds.has(childId));
                            const child = getCustomNode(tree, childId);
                            return [(
                                <g key={`${node.id}-${childId}`}>
                                    <line
                                        x1={from.x}
                                        y1={from.y + 20}
                                        x2={to.x}
                                        y2={to.y - 20}
                                        stroke={isPrunedEdge ? '#f87171' : isBestEdge || isActiveEdge ? '#c4ff68' : '#737871'}
                                        strokeOpacity={isPrunedEdge ? 0.9 : isActiveEdge || isBestEdge ? 0.95 : 0.82}
                                        strokeWidth={isBestEdge ? 3 : isActiveEdge || isPrunedEdge ? 2 : 1.5}
                                        strokeDasharray={isPrunedEdge ? '6 4' : undefined}
                                        pointerEvents="none"
                                    />
                                    {tool === 'delete' && (
                                        <line
                                            x1={from.x}
                                            y1={from.y + 20}
                                            x2={to.x}
                                            y2={to.y - 20}
                                            stroke="transparent"
                                            strokeWidth={16}
                                            role="button"
                                            tabIndex={0}
                                            aria-label={`Detach ${child?.value || 'empty node'} from ${node.value || 'empty node'}`}
                                            className="cursor-pointer outline-none"
                                            onPointerDown={(event) => {
                                                event.stopPropagation();
                                                handledClickRef.current = { nodeId: childId, time: Date.now() };
                                                onDisconnect(childId);
                                            }}
                                            onKeyDown={(event) => {
                                                if (event.key === 'Enter' || event.key === ' ') {
                                                    event.preventDefault();
                                                    onDisconnect(childId);
                                                }
                                            }}
                                        >
                                            <title>{`Detach ${child?.value || '(empty)'} from ${node.value || '(empty)'}`}</title>
                                        </line>
                                    )}
                                </g>
                            )];
                        });
                    })}
                </g>

                {connectFromPosition && cursorWorld && (
                    <line
                        x1={connectFromPosition.x}
                        y1={connectFromPosition.y}
                        x2={cursorWorld.x}
                        y2={cursorWorld.y}
                        stroke="#6ee7d8"
                        strokeWidth={1.5}
                        strokeDasharray="5 4"
                        pointerEvents="none"
                    />
                )}

                {gameOverlay && (() => {
                    const rows = new Map<number, { player: GamePlayer; ys: number[] }>();
                    let maxX = Number.NEGATIVE_INFINITY;
                    for (const node of tree.nodes) {
                        const position = positions.get(node.id);
                        const depth = gameOverlay.depthById[node.id];
                        if (!position || depth === undefined) continue;
                        maxX = Math.max(maxX, position.x);
                        const row = rows.get(depth) ?? { player: gameOverlay.playerById[node.id], ys: [] };
                        row.ys.push(position.y);
                        rows.set(depth, row);
                    }
                    return Array.from(rows.entries()).map(([depth, row]) => (
                        <text
                            key={`level-${depth}`}
                            x={maxX + 84}
                            y={row.ys.reduce((sum, y) => sum + y, 0) / row.ys.length}
                            textAnchor="middle"
                            dy="0.35em"
                            fill={row.player === 'max' ? '#c4ff68' : '#6ee7d8'}
                            fontFamily="ui-monospace, monospace"
                            fontSize="13"
                            fontWeight="700"
                            letterSpacing="2"
                            pointerEvents={onToggleGameLevel ? 'auto' : 'none'}
                            style={onToggleGameLevel ? { cursor: 'pointer' } : undefined}
                            onClick={onToggleGameLevel
                                ? (event) => { event.stopPropagation(); onToggleGameLevel(depth); }
                                : undefined}
                        >
                            <title>{`Level ${depth} is ${row.player === 'max' ? 'MAX' : 'MIN'} — click to flip`}</title>
                            {row.player === 'max' ? 'MAX' : 'MIN'}
                        </text>
                    ));
                })()}

                {tree.nodes.map((node) => {
                    const position = positions.get(node.id);
                    if (!position) return null;
                    const isRoot = node.parentId === null;
                    const isMainRoot = node.id === tree.rootId;
                    const isPrimary = node.id === selectedNodeId;
                    const isSelected = selection.has(node.id) || isPrimary;
                    const isConnectFrom = node.id === connectFromId;
                    const isActive = node.id === activeNodeId;
                    const isVisited = visitedNodeIds?.has(node.id) ?? false;
                    const gameValue = gameOverlay?.values[node.id];
                    // Game tree: internal nodes are empty — show nothing
                    // until the run backs a value up into them, then that
                    // computed value (never a stored label). Leaves show
                    // their utility.
                    const rawDisplay = gameOverlay && node.childrenIds.length > 0
                        ? (gameValue !== undefined ? String(gameValue) : '')
                        : node.value;
                    const display = rawDisplay.length > 12 ? `${rawDisplay.slice(0, 11)}…` : rawDisplay;
                    const pillWidth = Math.max(48, display.length * 8.5 + 24);
                    const isPruned = gameOverlay?.prunedIds.has(node.id) ?? false;
                    const isPrunedTop = gameOverlay?.prunedTopIds.has(node.id) ?? false;
                    const nodeBounds = gameOverlay?.showBounds ? gameOverlay.bounds[node.id] : undefined;
                    const nodePlayer = gameOverlay?.playerById[node.id];
                    const stroke = isPruned
                        ? '#f87171'
                        : isConnectFrom
                            ? '#6ee7d8'
                            : isActive || isSelected ? '#c4ff68' : isVisited ? '#8ab4ff' : '#737871';
                    const fill = isPruned
                        ? '#2a1414'
                        : isActive ? '#c4ff68' : isSelected ? '#20251a' : isVisited ? '#17202a' : '#171918';
                    return (
                        <g
                            key={node.id}
                            transform={`translate(${position.x} ${position.y})`}
                            role="button"
                            tabIndex={0}
                            aria-label={`Select node ${node.value || '(empty)'}${isRoot ? ' (root)' : ''}${isPruned ? ' (pruned)' : ''}`}
                            aria-pressed={isSelected}
                            className="cursor-grab outline-none focus-visible:drop-shadow-[0_0_3px_rgba(196,255,104,0.8)] active:cursor-grabbing"
                            onDoubleClick={(event) => {
                                if (!onRenameNode || tool === 'connect' || tool === 'delete') return;
                                event.stopPropagation();
                                selectNode(node.id, false);
                                renameSessionRef.current += 1;
                                setRenameEdit({
                                    nodeId: node.id,
                                    anchor: position,
                                    value: node.value,
                                    error: null,
                                    session: renameSessionRef.current,
                                });
                            }}
                            onClick={(event) => {
                                const handled = handledClickRef.current;
                                if (handled?.nodeId === node.id && Date.now() - handled.time < 600) return;
                                if (tool === 'connect' || tool === 'delete') {
                                    onNodeActivate(node.id);
                                    return;
                                }
                                selectNode(node.id, event.shiftKey);
                            }}
                            onPointerDown={(event) => {
                                if (viewport.pinchActiveRef.current) return;
                                if (event.button === 1 || (event.button === 0 && panGestureActive)) {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    startPan(event);
                                    return;
                                }
                                if (event.button !== 0) return;
                                event.stopPropagation();
                                handledClickRef.current = { nodeId: node.id, time: Date.now() };
                                if (tool === 'connect' || tool === 'delete') {
                                    onNodeActivate(node.id);
                                    return;
                                }
                                if (tool === 'add-node') return;
                                if (selection.has(node.id) && !event.shiftKey && selectedNodeId !== node.id) {
                                    emitSelection(new Set(selection), node.id);
                                }
                                const nextSelection = selection.has(node.id) && !event.shiftKey
                                    ? selection
                                    : selectNode(node.id, event.shiftKey);
                                if (!nextSelection.has(node.id)) return;
                                const startPositions = new Map<CustomTreeNodeId, Point>();
                                for (const id of nextSelection) {
                                    const start = positions.get(id);
                                    if (start) startPositions.set(id, start);
                                }
                                gestureRef.current = {
                                    kind: 'node',
                                    pointerId: event.pointerId,
                                    startClient: { x: event.clientX, y: event.clientY },
                                    startPositions,
                                    moved: false,
                                };
                                event.currentTarget.setPointerCapture?.(event.pointerId);
                                setIsDragging(true);
                            }}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    if (tool === 'connect' || tool === 'delete') onNodeActivate(node.id);
                                    else selectNode(node.id, event.shiftKey);
                                } else if (event.key.startsWith('Arrow') && tool === 'move') {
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
                                    const finalPositions = new Map<CustomTreeNodeId, Point>();
                                    for (const id of movingIds) {
                                        const start = positions.get(id);
                                        if (start) {
                                            finalPositions.set(id, {
                                                x: start.x + movement.x,
                                                y: start.y + movement.y,
                                            });
                                        }
                                    }
                                    commitMoves(finalPositions);
                                }
                            }}
                        >
                            <title>{node.value || '(empty node — double-click to set a value)'}</title>
                            {isRoot && (
                                <text
                                    y={-30}
                                    textAnchor="middle"
                                    fill={isMainRoot ? '#c4ff68' : '#6ee7d8'}
                                    fontFamily="ui-monospace, monospace"
                                    fontSize="9"
                                    letterSpacing="2"
                                >
                                    ROOT
                                </text>
                            )}
                            {(isSelected || isConnectFrom) && (
                                <rect
                                    x={-pillWidth / 2 - 6}
                                    y={-26}
                                    width={pillWidth + 12}
                                    height={52}
                                    rx={26}
                                    fill="none"
                                    stroke="#6ee7d8"
                                    strokeWidth={isPrimary || isConnectFrom ? 2.5 : 2}
                                    strokeDasharray={isPrimary || isConnectFrom ? undefined : '4 3'}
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
                                strokeWidth={isActive || isSelected || isConnectFrom ? 2.5 : 1.5}
                            />
                            <text
                                textAnchor="middle"
                                dy="0.35em"
                                fill={isPruned ? '#fca5a5' : isActive ? '#070a08' : '#f2f3ee'}
                                fontFamily="ui-monospace, SFMono-Regular, monospace"
                                fontSize="13"
                                fontWeight="600"
                                pointerEvents="none"
                            >
                                {display}
                            </text>
                            {nodePlayer && (
                                <text
                                    y={34}
                                    textAnchor="middle"
                                    fill={nodePlayer === 'max' ? '#c4ff68' : '#6ee7d8'}
                                    fontFamily="ui-monospace, monospace"
                                    fontSize="8"
                                    fontWeight="700"
                                    letterSpacing="1.5"
                                    pointerEvents="none"
                                >
                                    {nodePlayer === 'max' ? 'MAX' : 'MIN'}
                                </text>
                            )}
                            {nodeBounds && (
                                <text
                                    x={pillWidth / 2 + 8}
                                    y={-8}
                                    fill="#f2f3ee"
                                    fontFamily="ui-monospace, monospace"
                                    fontSize="11"
                                    pointerEvents="none"
                                    style={{ paintOrder: 'stroke', stroke: '#0b0d0c', strokeWidth: 3 }}
                                >
                                    <tspan x={pillWidth / 2 + 8} dy="0">{`α = ${nodeBounds.alpha === Number.NEGATIVE_INFINITY ? '-∞' : nodeBounds.alpha}`}</tspan>
                                    <tspan x={pillWidth / 2 + 8} dy="14">{`β = ${nodeBounds.beta === Number.POSITIVE_INFINITY ? '+∞' : nodeBounds.beta}`}</tspan>
                                </text>
                            )}
                            {isPrunedTop && (
                                <text
                                    x={pillWidth / 2 + 2}
                                    y={-24}
                                    fill="#f87171"
                                    fontSize="14"
                                    pointerEvents="none"
                                    style={{ paintOrder: 'stroke', stroke: '#0b0d0c', strokeWidth: 3 }}
                                >
                                    ✂
                                </text>
                            )}
                        </g>
                    );
                })}

                {marqueeRect && <MarqueeRect rect={marqueeRect} />}
            </svg>
            {tree.nodes.length === 0 && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center">
                    <div>
                        <p className="font-display text-xl text-text-primary">The tree is empty.</p>
                        <p className="mt-2 text-sm text-text-secondary">
                            Pick the Add node tool and click anywhere to drop your first node,
                            or add a root in Settings.
                        </p>
                    </div>
                </div>
            )}
            {renameEdit && renamePlacement && (
                <form
                    ref={renameFormRef}
                    data-testid="rename-popover"
                    data-side={renamePlacement.side}
                    className="tf-value-popover absolute z-20"
                    style={{ left: renamePlacement.left, top: renamePlacement.top, width: renamePlacement.width }}
                    onSubmit={(event) => { event.preventDefault(); commitRename(); }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                            event.stopPropagation();
                            setRenameEdit(null);
                        }
                    }}
                >
                    <label className="tf-value-popover-title" htmlFor="tf-rename-edit">Rename node</label>
                    <input
                        ref={renameInputRef}
                        id="tf-rename-edit"
                        aria-label="Node name"
                        aria-invalid={renameEdit.error ? true : undefined}
                        aria-describedby={renameEdit.error ? 'tf-rename-error' : undefined}
                        className="tf-value-popover-input"
                        type="text"
                        maxLength={24}
                        autoComplete="off"
                        spellCheck={false}
                        value={renameEdit.value}
                        placeholder="node name"
                        onChange={(event) => setRenameEdit({ ...renameEdit, value: event.target.value, error: null })}
                    />
                    {renameEdit.error && (
                        <p id="tf-rename-error" role="alert" className="tf-value-popover-note text-error">{renameEdit.error}</p>
                    )}
                    <div className="tf-value-popover-actions">
                        <button type="button" className="tf-value-popover-btn tf-value-popover-btn-ghost" onClick={() => setRenameEdit(null)}>
                            <X aria-hidden="true" size={14} /> Cancel
                        </button>
                        <button type="submit" className="tf-value-popover-btn tf-value-popover-btn-primary">
                            <Check aria-hidden="true" size={14} /> Save
                        </button>
                    </div>
                </form>
            )}
            <SelectionBar count={selection.size} onClear={() => emitSelection(new Set(), null)}>
                {onCopySelected && (
                    <button
                        type="button"
                        data-tip="Copy selected subtrees (Ctrl+C)" data-tip-pos="top"
                        aria-label="Copy selected nodes"
                        onClick={onCopySelected}
                        className="tf-tip tf-icon-btn !h-9 !w-9"
                    >
                        <Copy aria-hidden="true" size={15} />
                    </button>
                )}
                {onDuplicateSelected && (
                    <button
                        type="button"
                        data-tip="Duplicate selected subtrees (Ctrl+D)" data-tip-pos="top"
                        aria-label="Duplicate selected nodes"
                        onClick={onDuplicateSelected}
                        className="tf-tip tf-icon-btn !h-9 !w-9"
                    >
                        <CopyPlus aria-hidden="true" size={15} />
                    </button>
                )}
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
            <CanvasLegend text={legendText ?? 'Double-click a node to rename it · Add node drops a node where you click · Connect links parent → child · unconnected nodes form a forest and still run'} />
            <CanvasControls
                zoom={transform.zoom}
                onZoomStep={zoomStep}
                onFit={() => fit(fitBounds)}
                onCenter={() => center(fitBounds)}
                showTools={false}
            />
        </div>
    );
}
