import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Check, Copy, CopyPlus, Trash2, X } from 'lucide-react';
import { GraphEdgeId, GraphModel, GraphNodeId } from '../../../graphs/core/types';
import { manualF, parseNodeValues, parseWeightInput } from '../../../graphs/weights';
import { PlaybackState } from '../../../graphs/playback/playback';
import {
    isEditableTarget,
    useCanvasTool,
    useCanvasViewport,
} from '../../../visualization/canvasViewport';
import {
    CanvasControls,
    DotBackground,
    MarqueeRect,
    SelectionBar,
} from '../../../visualization/canvasChrome';
import { placePopover } from '../../../visualization/popoverPlacement';
import {
    Point,
    Rect,
    applyMarqueeSelection,
    clampGroupDelta,
    isDragDistance,
    nodeIdsInRect,
    normalizeRect,
    pruneSelection,
    toggleSelection,
} from '../../../visualization/selectionGeometry';
import { DEFAULT_SEARCH_NODE_STYLE, EDGE_COLORS, SEARCH_NODE_STYLES, formatMetric } from './statusStyles';

export type EditorTool = 'move' | 'pan' | 'add-node' | 'add-edge' | 'delete';

export interface GraphEditorCanvasProps {
    model: GraphModel;
    tool: EditorTool;
    startId: GraphNodeId | null;
    goalId: GraphNodeId | null;
    selectedNodeId: GraphNodeId | null;
    /** Multi-selection (marquee / Shift+click in the move tool). */
    selectedNodeIds?: ReadonlySet<GraphNodeId>;
    selectedEdgeId: GraphEdgeId | null;
    connectFromId: GraphNodeId | null;
    state: PlaybackState;
    onAddNode: (x: number, y: number) => void;
    onMoveNode: (nodeId: GraphNodeId, x: number, y: number) => void;
    /** Bulk move: all positions applied as one model update. */
    onMoveNodes?: (moves: Array<{ nodeId: GraphNodeId; x: number; y: number }>) => void;
    onNodeActivate: (nodeId: GraphNodeId) => void;
    onEdgeActivate: (edgeId: GraphEdgeId) => void;
    onBackgroundActivate: () => void;
    onSelectionChange?: (selectedIds: Set<GraphNodeId>, primaryId: GraphNodeId | null) => void;
    onDeleteSelected?: () => void;
    onCopySelected?: () => void;
    onDuplicateSelected?: () => void;
    onToolChange?: (tool: EditorTool) => void;
    /** Show h=… (or h=?) under every node, e.g. while A* is selected. */
    showHeuristics?: boolean;
    onSetEdgeWeight?: (edgeId: GraphEdgeId, weight: number) => void;
    /**
     * Commit the node popover: name + g(n) + h(n) together (undefined
     * clears a value). Return an error message to keep the popover open
     * (e.g. duplicate name), or null on success.
     */
    onSetNodeValues?: (
        nodeId: GraphNodeId,
        values: { label: string; gValue: number | undefined; heuristic: number | undefined },
    ) => string | null;
}

export const EDITOR_WIDTH = 900;
export const EDITOR_HEIGHT = 560;
const NODE_RADIUS = 24;
const EDITOR_BOUNDS: Rect = { x: 0, y: 0, width: EDITOR_WIDTH, height: EDITOR_HEIGHT };

type Gesture =
    | { kind: 'pan'; pointerId: number; startX: number; startY: number; panX: number; panY: number }
    | {
        kind: 'marquee';
        pointerId: number;
        startClient: Point;
        startWorld: Point;
        base: Set<GraphNodeId>;
        additive: boolean;
        moved: boolean;
    }
    | {
        kind: 'node';
        pointerId: number;
        startClient: Point;
        startPositions: Map<GraphNodeId, Point>;
    };

/**
 * Interactive graph editor canvas.
 *
 * Fixed 900×560 coordinate space (the same space examples are authored in,
 * scaled up), so a graph built here, an imported example, and a restored
 * localStorage graph all share coordinates. The camera (pan/zoom/pinch,
 * wheel around the cursor, Miro-style dot grid) only changes the viewBox.
 * Pointer events drive everything: click empty space to add (add-node
 * tool), drag to move a node or a whole marquee selection (move tool),
 * Shift+click to add/remove from the selection, click two vertices to
 * connect (add-edge tool), click to delete (delete tool), H/Space/middle
 * drag to pan. Playback state paints over the same drawing, so editing
 * and running share one canvas.
 */
export function GraphEditorCanvas({
    model,
    tool,
    startId,
    goalId,
    selectedNodeId,
    selectedNodeIds,
    selectedEdgeId,
    connectFromId,
    state,
    onAddNode,
    onMoveNode,
    onMoveNodes,
    onNodeActivate,
    onEdgeActivate,
    onBackgroundActivate,
    onSelectionChange,
    onDeleteSelected,
    onCopySelected,
    onDuplicateSelected,
    onToolChange,
    showHeuristics = false,
    onSetEdgeWeight,
    onSetNodeValues,
}: GraphEditorCanvasProps) {
    const [weightEdit, setWeightEdit] = useState<{
        /** World-space anchor the popover points at; placement is derived
         *  per render so pan/zoom/resize keep it glued and clamped. */
        anchor: Point;
        /** World units to keep clear around the anchor (node radius etc.). */
        clearance: number;
        session: number;
        error: string | null;
    } & (
        | { kind: 'edge'; id: string; title: string; ariaLabel: string; value: string }
        | { kind: 'node'; id: GraphNodeId; title: string; label: string; name: string; gValue: string; heuristic: string }
    ) | null>(null);
    const weightEditSessionRef = useRef(0);
    const popoverRef = useRef<HTMLFormElement | null>(null);
    const popoverInputRef = useRef<HTMLInputElement | null>(null);
    const gestureRef = useRef<Gesture | null>(null);
    const [internalSelection, setInternalSelection] = useState<Set<GraphNodeId>>(() => new Set());
    const [marqueeRect, setMarqueeRect] = useState<Rect | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const selection = useMemo(
        () => pruneSelection(
            selectedNodeIds ?? internalSelection,
            new Set(model.nodes.map((node) => node.id)),
        ),
        [selectedNodeIds, internalSelection, model],
    );

    const viewport = useCanvasViewport({ bounds: EDITOR_BOUNDS, autoFit: true, fitPadding: 16, persistKey: 'treeforge:camera:graph-custom:v1' });
    const { transform, size, containerRef, viewBox, zoomStep, fit, center } = viewport;

    const emitSelection = (ids: Set<GraphNodeId>, primary: GraphNodeId | null) => {
        if (!selectedNodeIds) setInternalSelection(ids);
        if (onSelectionChange) onSelectionChange(ids, primary);
        else if (primary) onNodeActivate(primary);
        else onBackgroundActivate();
    };

    const { spaceHeld } = useCanvasTool({
        tool: tool === 'pan' ? 'pan' : 'select',
        onToolChange: (next) => onToolChange?.(next === 'pan' ? 'pan' : 'move'),
        onEscape: () => emitSelection(new Set(), null),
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

    // Opening the value popover focuses the field with the current value
    // selected, so typing replaces it. Keyed by session, not by value,
    // so re-renders while typing never steal the caret back.
    const weightEditSession = weightEdit?.session;
    useEffect(() => {
        if (weightEditSession === undefined) return;
        popoverInputRef.current?.focus();
        popoverInputRef.current?.select();
    }, [weightEditSession]);

    // Clicking anywhere outside the popover cancels the edit (explicit
    // Save / Enter is the only way to commit). A click on another weight
    // label still lands afterwards and opens that editor instead.
    useEffect(() => {
        if (weightEditSession === undefined) return;
        const handlePointerDown = (event: globalThis.PointerEvent) => {
            if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
                setWeightEdit(null);
            }
        };
        document.addEventListener('pointerdown', handlePointerDown);
        return () => document.removeEventListener('pointerdown', handlePointerDown);
    }, [weightEditSession]);

    const nodeById = new Map(model.nodes.map((node) => [node.id, node]));
    const directed = model.direction === 'directed';
    const showWeights = true; // Edge weights are always visible/editable in the editor.

    const pathEdges = new Set<string>();
    if (state.finalPath) {
        for (let i = 0; i + 1 < state.finalPath.length; i += 1) {
            pathEdges.add(`${state.finalPath[i]}|${state.finalPath[i + 1]}`);
            if (!directed) pathEdges.add(`${state.finalPath[i + 1]}|${state.finalPath[i]}`);
        }
    }

    const clamp = (value: number, max: number) => Math.min(max - NODE_RADIUS - 6, Math.max(NODE_RADIUS + 6, value));

    const openWeightEdit = (
        id: string,
        title: string,
        ariaLabel: string,
        value: string,
        anchor: Point,
        clearance: number,
    ) => {
        weightEditSessionRef.current += 1;
        setWeightEdit({
            kind: 'edge', id, title, ariaLabel, value, error: null,
            anchor, clearance, session: weightEditSessionRef.current,
        });
    };
    const openNodeEdit = (node: GraphModel['nodes'][number]) => {
        weightEditSessionRef.current += 1;
        setWeightEdit({
            kind: 'node',
            id: node.id,
            title: `Node ${node.label} · name / g(n) / h(n)`,
            label: node.label,
            name: node.label,
            gValue: node.gValue === undefined ? '' : String(node.gValue),
            heuristic: node.heuristic === undefined ? '' : String(node.heuristic),
            error: null,
            anchor: { x: node.x, y: node.y },
            clearance: NODE_RADIUS + 6,
            session: weightEditSessionRef.current,
        });
    };
    const commitWeightEdit = () => {
        if (!weightEdit) return;
        if (weightEdit.kind === 'node') {
            const parsed = parseNodeValues(weightEdit.gValue, weightEdit.heuristic);
            if (!parsed.ok) { setWeightEdit({ ...weightEdit, error: parsed.error }); return; }
            const error = onSetNodeValues?.(weightEdit.id, {
                label: weightEdit.name,
                gValue: parsed.gValue,
                heuristic: parsed.heuristic,
            });
            if (error) { setWeightEdit({ ...weightEdit, error }); return; }
            setWeightEdit(null);
            return;
        }
        const parsed = parseWeightInput(weightEdit.value, 'edge');
        if (!parsed.ok) { setWeightEdit({ ...weightEdit, error: parsed.error }); return; }
        onSetEdgeWeight?.(weightEdit.id, parsed.value);
        setWeightEdit(null);
    };

    const startPan = (event: PointerEvent) => {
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

    const moveNodesBy = (startPositions: Map<GraphNodeId, Point>, delta: Point) => {
        const clamped = clampGroupDelta(
            Array.from(startPositions.values()),
            delta,
            EDITOR_BOUNDS,
            NODE_RADIUS + 6,
        );
        const moves = Array.from(startPositions.entries()).map(([nodeId, start]) => ({
            nodeId,
            x: Math.round(start.x + clamped.x),
            y: Math.round(start.y + clamped.y),
        }));
        if (onMoveNodes) onMoveNodes(moves);
        else moves.forEach((move) => onMoveNode(move.nodeId, move.x, move.y));
    };

    const handleBackgroundPointerDown = (event: PointerEvent<SVGRectElement>) => {
        if (viewport.pinchActiveRef.current) return;
        if (event.button === 1 || (event.button === 0 && panGestureActive)) {
            event.preventDefault();
            startPan(event);
            return;
        }
        if (event.button !== 0) return;
        const point = viewport.worldPoint(event.clientX, event.clientY);
        if (!point) return;
        if (tool === 'add-node') {
            onAddNode(clamp(Math.round(point.x), EDITOR_WIDTH), clamp(Math.round(point.y), EDITOR_HEIGHT));
        } else if (tool === 'move') {
            gestureRef.current = {
                kind: 'marquee',
                pointerId: event.pointerId,
                startClient: { x: event.clientX, y: event.clientY },
                startWorld: point,
                base: new Set(selection),
                additive: event.shiftKey,
                moved: false,
            };
            event.currentTarget.setPointerCapture?.(event.pointerId);
        } else {
            onBackgroundActivate();
        }
    };

    const selectNode = (nodeId: GraphNodeId, additive: boolean): Set<GraphNodeId> => {
        if (additive) {
            const next = toggleSelection(selection, nodeId);
            emitSelection(next, next.has(nodeId) ? nodeId : (Array.from(next)[next.size - 1] ?? null));
            return next;
        }
        const next = new Set<GraphNodeId>([nodeId]);
        emitSelection(next, nodeId);
        return next;
    };

    const handleNodePointerDown = (event: PointerEvent<SVGGElement>, nodeId: GraphNodeId) => {
        if (viewport.pinchActiveRef.current) return;
        event.stopPropagation();
        if (event.button === 1 || (event.button === 0 && panGestureActive)) {
            event.preventDefault();
            startPan(event);
            return;
        }
        if (event.button !== 0) return;
        if (tool !== 'move') {
            onNodeActivate(nodeId);
            return;
        }
        if (selection.has(nodeId) && !event.shiftKey && selectedNodeId !== nodeId) {
            emitSelection(new Set(selection), nodeId);
        }
        const nextSelection = selection.has(nodeId) && !event.shiftKey
            ? selection
            : selectNode(nodeId, event.shiftKey);
        if (!nextSelection.has(nodeId)) return; // Shift toggled it off.
        const startPositions = new Map<GraphNodeId, Point>();
        for (const id of nextSelection) {
            const node = nodeById.get(id);
            if (node) startPositions.set(id, { x: node.x, y: node.y });
        }
        gestureRef.current = {
            kind: 'node',
            pointerId: event.pointerId,
            startClient: { x: event.clientX, y: event.clientY },
            startPositions,
        };
        (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
        setIsDragging(true);
    };

    const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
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
            const hitIds = nodeIdsInRect(
                model.nodes.map((node) => ({ id: node.id, x: node.x, y: node.y, radiusX: NODE_RADIUS, radiusY: NODE_RADIUS })),
                rect,
            );
            emitSelection(
                applyMarqueeSelection(gesture.base, hitIds, gesture.additive),
                hitIds[hitIds.length - 1] ?? (gesture.additive ? selectedNodeId : null),
            );
            return;
        }

        moveNodesBy(gesture.startPositions, {
            x: (event.clientX - gesture.startClient.x) / transform.zoom,
            y: (event.clientY - gesture.startClient.y) / transform.zoom,
        });
    };

    const endGesture = (event: PointerEvent<SVGSVGElement>) => {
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
    };

    const visibleX = -transform.panX / transform.zoom;
    const visibleY = -transform.panY / transform.zoom;

    const weightEditNegative = weightEdit?.kind === 'edge'
        && weightEdit.value.trim() !== '' && Number(weightEdit.value) < 0;
    const popoverPlacement = weightEdit
        ? placePopover({
            anchor: {
                x: weightEdit.anchor.x * transform.zoom + transform.panX,
                y: weightEdit.anchor.y * transform.zoom + transform.panY,
            },
            clearance: weightEdit.clearance * transform.zoom,
            container: size,
            // Estimated rendered height; the note row adds a line or two.
            popover: {
                width: 192,
                height: weightEdit.kind === 'node'
                    ? (weightEdit.error ? 268 : 236)
                    : (weightEdit.error || weightEditNegative ? 168 : 132),
            },
        })
        : null;

    return (
        <div ref={containerRef} className="relative h-full w-full overflow-hidden">
            <DotBackground transform={transform} />
            <svg
                viewBox={viewBox}
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full touch-none select-none"
                role="application"
                aria-label={`Graph editor canvas. ${model.nodes.length} nodes, ${model.edges.length} edges. Current tool: ${tool}.`}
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
                onPointerMove={handlePointerMove}
                onPointerUp={endGesture}
                onPointerCancel={() => {
                    gestureRef.current = null;
                    setMarqueeRect(null);
                    setIsDragging(false);
                }}
            >
                <defs>
                    <marker
                        id="editor-arrow"
                        viewBox="0 0 10 10"
                        refX="9"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto-start-reverse"
                    >
                        <path d="M 0 0 L 10 5 L 0 10 z" fill="#8b9484" />
                    </marker>
                </defs>

                <rect
                    x={visibleX}
                    y={visibleY}
                    width={size.width / transform.zoom}
                    height={size.height / transform.zoom}
                    fill="transparent"
                    onPointerDown={handleBackgroundPointerDown}
                    style={{
                        cursor: panGestureActive
                            ? (isDragging ? 'grabbing' : 'grab')
                            : tool === 'add-node'
                                ? 'crosshair'
                                : 'default',
                    }}
                />

                {model.nodes.length === 0 && (
                    <text
                        x={EDITOR_WIDTH / 2}
                        y={EDITOR_HEIGHT / 2 - 12}
                        textAnchor="middle"
                        fill="#8b9484"
                        fontSize="17"
                        fontFamily="Inter, sans-serif"
                        pointerEvents="none"
                    >
                        <tspan x={EDITOR_WIDTH / 2} dy="0">Empty graph — choose “Add node”,</tspan>
                        <tspan x={EDITOR_WIDTH / 2} dy="24">then click anywhere to place your first vertex.</tspan>
                    </text>
                )}

                {model.edges.map((edge) => {
                    const source = nodeById.get(edge.source);
                    const target = nodeById.get(edge.target);
                    if (!source || !target) return null;
                    const dx = target.x - source.x;
                    const dy = target.y - source.y;
                    const length = Math.hypot(dx, dy) || 1;
                    const trim = directed ? NODE_RADIUS + 4 : 0;
                    const x1 = source.x + (dx / length) * (directed ? NODE_RADIUS : 0);
                    const y1 = source.y + (dy / length) * (directed ? NODE_RADIUS : 0);
                    const x2 = target.x - (dx / length) * trim;
                    const y2 = target.y - (dy / length) * trim;
                    const edgeStatus = state.edgeStatus.get(edge.id);
                    const onPath = pathEdges.has(`${edge.source}|${edge.target}`);
                    const isSelected = edge.id === selectedEdgeId;
                    const stroke = isSelected
                        ? '#6ee7d8'
                        : edgeStatus === 'relaxed'
                            ? EDGE_COLORS.relaxed
                            : edgeStatus === 'examined'
                                ? EDGE_COLORS.examined
                                : '#3a463e';
                    return (
                        <g key={edge.id}>
                            <line
                                x1={x1}
                                y1={y1}
                                x2={x2}
                                y2={y2}
                                stroke="transparent"
                                strokeWidth={18}
                                style={{ cursor: panGestureActive ? 'grab' : 'pointer' }}
                                onPointerDown={(event) => {
                                    if (viewport.pinchActiveRef.current) return;
                                    event.stopPropagation();
                                    if (event.button === 1 || (event.button === 0 && panGestureActive)) {
                                        event.preventDefault();
                                        startPan(event);
                                        return;
                                    }
                                    if (event.button !== 0) return;
                                    onEdgeActivate(edge.id);
                                }}
                                onDoubleClick={(event) => {
                                    event.stopPropagation();
                                    onEdgeActivate(edge.id);
                                    openWeightEdit(edge.id, `Weight · ${source.label} ${directed ? '→' : '—'} ${target.label}`, `Weight of edge ${source.label} ${directed ? 'to' : 'and'} ${target.label}`, String(edge.weight), { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 }, 14);
                                }}
                            >
                                <title>{`Edge ${source.label} ${directed ? '→' : '—'} ${target.label}, weight ${edge.weight}`}</title>
                            </line>
                            <line
                                x1={x1}
                                y1={y1}
                                x2={x2}
                                y2={y2}
                                stroke={stroke}
                                strokeWidth={onPath ? 4 : isSelected ? 3 : 2}
                                markerEnd={directed ? 'url(#editor-arrow)' : undefined}
                                pointerEvents="none"
                            />
                            {(showWeights || isSelected) && (
                                <text
                                    x={(source.x + target.x) / 2 + (-dy / length) * 12}
                                    y={(source.y + target.y) / 2 + (dx / length) * 12}
                                    fill={onPath ? '#c4ff68' : isSelected ? '#6ee7d8' : '#b3bbae'}
                                    fontFamily="'JetBrains Mono', monospace"
                                    fontSize="13"
                                    fontWeight="600"
                                    textAnchor="middle"
                                    dominantBaseline="middle"
                                    paintOrder="stroke"
                                    stroke="#0a0e0b"
                                    strokeWidth="5"
                                    strokeLinejoin="round"
                                    style={{ cursor: 'pointer' }}
                                    onPointerDown={(event) => event.stopPropagation()}
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        onEdgeActivate(edge.id);
                                        openWeightEdit(edge.id, `Weight · ${source.label} ${directed ? '→' : '—'} ${target.label}`, `Weight of edge ${source.label} ${directed ? 'to' : 'and'} ${target.label}`, String(edge.weight), { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 }, 14);
                                    }}
                                >
                                    <title>{`Edit weight of ${source.label} ${directed ? '→' : '—'} ${target.label}`}</title>
                                    {formatMetric(edge.weight)}
                                </text>
                            )}
                        </g>
                    );
                })}

                {model.nodes.map((node) => {
                    const status = state.nodeStatus.get(node.id);
                    const style = status ? SEARCH_NODE_STYLES[status] : DEFAULT_SEARCH_NODE_STYLE;
                    const isStart = node.id === startId;
                    const isGoal = node.id === goalId;
                    const isPrimary = node.id === selectedNodeId;
                    const isSelected = selection.has(node.id) || isPrimary;
                    const isConnectFrom = node.id === connectFromId;
                    const metrics = state.nodeMetrics.get(node.id);
                    const metricParts: string[] = [];
                    // During playback the computed g wins; before a run the
                    // user's own entered g(n) shows instead.
                    if (metrics?.g !== undefined) metricParts.push(`g=${formatMetric(metrics.g)}`);
                    else if (metrics?.distance !== undefined) metricParts.push(`g=${formatMetric(metrics.distance)}`);
                    else if (node.gValue !== undefined) metricParts.push(`g=${formatMetric(node.gValue)}`);
                    if (node.heuristic !== undefined) metricParts.push(`h=${formatMetric(node.heuristic)}`);
                    else if (showHeuristics) metricParts.push('h=?');
                    if (metrics?.f !== undefined && metrics.f !== null) metricParts.push(`f=${formatMetric(metrics.f)}`);
                    else if (showHeuristics) {
                        const f = manualF(node);
                        if (f !== undefined) metricParts.push(`f=${formatMetric(f)}`);
                    }

                    return (
                        <g
                            key={node.id}
                            data-node-label={node.label}
                            data-status={status ?? 'idle'}
                            onPointerDown={(event) => handleNodePointerDown(event, node.id)}
                            onDoubleClick={(event) => {
                                event.stopPropagation();
                                selectNode(node.id, false);
                                openNodeEdit(node);
                            }}
                            style={{
                                cursor: panGestureActive || tool === 'move'
                                    ? (isDragging ? 'grabbing' : 'grab')
                                    : 'pointer',
                            }}
                            role="button"
                            tabIndex={0}
                            aria-label={`Node ${node.label}${isStart ? ', start' : ''}${isGoal ? ', goal' : ''}${node.gValue !== undefined ? `, g(n) ${node.gValue}` : ''}${node.heuristic !== undefined ? `, h(n) ${node.heuristic}` : ''}`}
                            aria-pressed={isSelected}
                            className="outline-none focus-visible:drop-shadow-[0_0_3px_rgba(110,231,216,0.8)]"
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    if (tool === 'move') selectNode(node.id, event.shiftKey);
                                    else onNodeActivate(node.id);
                                } else if (tool === 'move' && event.key.startsWith('Arrow')) {
                                    event.preventDefault();
                                    const step = event.shiftKey ? 20 : 5;
                                    const movements: Record<string, Point> = {
                                        ArrowLeft: { x: -step, y: 0 },
                                        ArrowRight: { x: step, y: 0 },
                                        ArrowUp: { x: 0, y: -step },
                                        ArrowDown: { x: 0, y: step },
                                    };
                                    const movement = movements[event.key];
                                    if (!movement) return;
                                    const movingIds = selection.has(node.id) ? Array.from(selection) : [node.id];
                                    const startPositions = new Map<GraphNodeId, Point>();
                                    for (const id of movingIds) {
                                        const moving = nodeById.get(id);
                                        if (moving) startPositions.set(id, { x: moving.x, y: moving.y });
                                    }
                                    moveNodesBy(startPositions, movement);
                                }
                            }}
                        >
                            {(isGoal || isConnectFrom) && (
                                <circle
                                    cx={node.x}
                                    cy={node.y}
                                    r={NODE_RADIUS + 8}
                                    fill="none"
                                    stroke={isConnectFrom ? '#6ee7d8' : '#c4ff68'}
                                    strokeWidth="1.5"
                                    strokeDasharray="4 4"
                                />
                            )}
                            {isSelected && (
                                <circle
                                    cx={node.x}
                                    cy={node.y}
                                    r={NODE_RADIUS + 4}
                                    fill="none"
                                    stroke="#6ee7d8"
                                    strokeWidth={isPrimary ? 2.5 : 2}
                                    strokeDasharray={isPrimary ? undefined : '4 3'}
                                />
                            )}
                            <circle
                                cx={node.x}
                                cy={node.y}
                                r={NODE_RADIUS}
                                fill={isStart && !status ? '#c4ff68' : style.fill}
                                stroke={isStart && !status ? '#c4ff68' : style.stroke}
                                strokeWidth={style.strokeWidth}
                                strokeDasharray={style.dashed ? '4 4' : undefined}
                            />
                            <text
                                x={node.x}
                                y={node.y + 5}
                                fill={isStart && !status ? '#070a08' : style.text}
                                fontFamily="'JetBrains Mono', monospace"
                                fontSize={node.label.length <= 2 ? 14 : node.label.length <= 4 ? 11 : node.label.length <= 7 ? 9 : 7.5}
                                fontWeight="700"
                                textAnchor="middle"
                                pointerEvents="none"
                            >
                                {node.label}
                            </text>
                            {isStart && (
                                <text
                                    x={node.x}
                                    y={node.y - NODE_RADIUS - 10}
                                    fill="#c4ff68"
                                    fontFamily="'JetBrains Mono', monospace"
                                    fontSize="11"
                                    fontWeight="700"
                                    textAnchor="middle"
                                    paintOrder="stroke"
                                    stroke="#0a0e0b"
                                    strokeWidth="3"
                                    strokeLinejoin="round"
                                    pointerEvents="none"
                                >
                                    start
                                </text>
                            )}
                            {isGoal && (
                                <text
                                    x={node.x}
                                    y={node.y + NODE_RADIUS + 20}
                                    fill="#c4ff68"
                                    fontFamily="'JetBrains Mono', monospace"
                                    fontSize="11"
                                    fontWeight="700"
                                    textAnchor="middle"
                                    paintOrder="stroke"
                                    stroke="#0a0e0b"
                                    strokeWidth="3"
                                    strokeLinejoin="round"
                                    pointerEvents="none"
                                >
                                    goal
                                </text>
                            )}
                            {metricParts.length > 0 && (
                                <text
                                    x={node.x}
                                    y={node.y + NODE_RADIUS + (isGoal ? 38 : 20)}
                                    fill="#b3bbae"
                                    fontFamily="'JetBrains Mono', monospace"
                                    fontSize="11"
                                    textAnchor="middle"
                                    paintOrder="stroke"
                                    stroke="#0a0e0b"
                                    strokeWidth="3"
                                    strokeLinejoin="round"
                                    pointerEvents="none"
                                >
                                    {metricParts.join(' ')}
                                </text>
                            )}
                        </g>
                    );
                })}

                {marqueeRect && <MarqueeRect rect={marqueeRect} />}
            </svg>
            {weightEdit && popoverPlacement && (
                <form
                    ref={popoverRef}
                    data-testid="value-popover"
                    data-side={popoverPlacement.side}
                    className="tf-value-popover absolute z-20"
                    style={{ left: popoverPlacement.left, top: popoverPlacement.top, width: popoverPlacement.width }}
                    onSubmit={(event) => { event.preventDefault(); commitWeightEdit(); }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                            event.stopPropagation();
                            setWeightEdit(null);
                        }
                    }}
                >
                    {weightEdit.kind === 'edge' ? (
                        <>
                            <label className="tf-value-popover-title" htmlFor="tf-weight-edit">{weightEdit.title}</label>
                            <input
                                ref={popoverInputRef}
                                id="tf-weight-edit"
                                aria-label={weightEdit.ariaLabel}
                                aria-invalid={weightEdit.error ? true : undefined}
                                aria-describedby={weightEdit.error ? 'tf-weight-edit-error' : weightEditNegative ? 'tf-weight-edit-warning' : undefined}
                                className="tf-value-popover-input"
                                // Text + decimal keypad: number inputs cannot select
                                // their value, and the spinner is hidden anyway.
                                // parseWeightInput validates on save.
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                spellCheck={false}
                                value={weightEdit.value}
                                placeholder="weight"
                                onChange={(event) => setWeightEdit({ ...weightEdit, value: event.target.value, error: null })}
                            />
                        </>
                    ) : (
                        <>
                            <p className="tf-value-popover-title">{weightEdit.title}</p>
                            <label className="tf-value-popover-field" style={{ marginBottom: 8 }}>
                                <span>Name</span>
                                <input
                                    ref={popoverInputRef}
                                    aria-label={`Name of node ${weightEdit.label}`}
                                    aria-invalid={weightEdit.error ? true : undefined}
                                    aria-describedby={weightEdit.error ? 'tf-weight-edit-error' : undefined}
                                    className="tf-value-popover-input"
                                    type="text"
                                    maxLength={12}
                                    autoComplete="off"
                                    spellCheck={false}
                                    value={weightEdit.name}
                                    placeholder="node name"
                                    onChange={(event) => setWeightEdit({ ...weightEdit, name: event.target.value, error: null })}
                                />
                            </label>
                            <div className="tf-value-popover-fields">
                                <label className="tf-value-popover-field">
                                    <span>g(n)</span>
                                    <input
                                        aria-label={`g(n) of node ${weightEdit.label}`}
                                        aria-invalid={weightEdit.error ? true : undefined}
                                        aria-describedby={weightEdit.error ? 'tf-weight-edit-error' : undefined}
                                        className="tf-value-popover-input"
                                        type="text"
                                        inputMode="decimal"
                                        autoComplete="off"
                                        spellCheck={false}
                                        value={weightEdit.gValue}
                                        placeholder="empty clears"
                                        onChange={(event) => setWeightEdit({ ...weightEdit, gValue: event.target.value, error: null })}
                                    />
                                </label>
                                <label className="tf-value-popover-field">
                                    <span>h(n)</span>
                                    <input
                                        aria-label={`Heuristic h(n) of node ${weightEdit.label} for A*`}
                                        aria-invalid={weightEdit.error ? true : undefined}
                                        aria-describedby={weightEdit.error ? 'tf-weight-edit-error' : undefined}
                                        className="tf-value-popover-input"
                                        type="text"
                                        inputMode="decimal"
                                        autoComplete="off"
                                        spellCheck={false}
                                        value={weightEdit.heuristic}
                                        placeholder="empty clears"
                                        onChange={(event) => setWeightEdit({ ...weightEdit, heuristic: event.target.value, error: null })}
                                    />
                                </label>
                            </div>
                            {!weightEdit.error && (
                                <p className="tf-value-popover-note text-text-muted">
                                    Your values — f = g + h shows in A*. Runs compute their own g.
                                </p>
                            )}
                        </>
                    )}
                    {weightEdit.error && (
                        <p id="tf-weight-edit-error" role="alert" className="tf-value-popover-note text-error">{weightEdit.error}</p>
                    )}
                    {weightEditNegative && !weightEdit.error && (
                        <p id="tf-weight-edit-warning" className="tf-value-popover-note text-warning">
                            Negative — UCS, Dijkstra and A* refuse it.
                        </p>
                    )}
                    <div className="tf-value-popover-actions">
                        <button type="button" className="tf-value-popover-btn tf-value-popover-btn-ghost" onClick={() => setWeightEdit(null)}>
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
                        data-tip="Copy selected (Ctrl+C)" data-tip-pos="top"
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
                        data-tip="Duplicate selected (Ctrl+D)" data-tip-pos="top"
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
                        data-tip="Delete selected nodes" data-tip-pos="top"
                        aria-label="Delete selected nodes"
                        onClick={onDeleteSelected}
                        className="tf-tip tf-icon-btn !h-9 !w-9 hover:!text-error"
                    >
                        <Trash2 aria-hidden="true" size={15} />
                    </button>
                )}
            </SelectionBar>
            <CanvasControls zoom={transform.zoom} onZoomStep={zoomStep} onFit={() => fit(EDITOR_BOUNDS)} onCenter={() => center(EDITOR_BOUNDS)} showTools={false} />
        </div>
    );
}
