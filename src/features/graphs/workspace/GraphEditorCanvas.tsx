import { useRef, useState, type PointerEvent } from 'react';
import { GraphEdgeId, GraphModel, GraphNodeId } from '../../../graphs/core/types';
import { PlaybackState } from '../../../graphs/playback/playback';
import { DEFAULT_SEARCH_NODE_STYLE, EDGE_COLORS, SEARCH_NODE_STYLES, formatMetric } from './statusStyles';

export type EditorTool = 'move' | 'add-node' | 'add-edge' | 'delete';

export interface GraphEditorCanvasProps {
    model: GraphModel;
    tool: EditorTool;
    startId: GraphNodeId | null;
    goalId: GraphNodeId | null;
    selectedNodeId: GraphNodeId | null;
    selectedEdgeId: GraphEdgeId | null;
    connectFromId: GraphNodeId | null;
    state: PlaybackState;
    onAddNode: (x: number, y: number) => void;
    onMoveNode: (nodeId: GraphNodeId, x: number, y: number) => void;
    onNodeActivate: (nodeId: GraphNodeId) => void;
    onEdgeActivate: (edgeId: GraphEdgeId) => void;
    onBackgroundActivate: () => void;
}

export const EDITOR_WIDTH = 900;
export const EDITOR_HEIGHT = 560;
const NODE_RADIUS = 24;

/**
 * Interactive graph editor canvas.
 *
 * Fixed 900×560 coordinate space (the same space examples are authored in,
 * scaled up), so a graph built here, an imported example, and a restored
 * localStorage graph all share coordinates. Pointer events drive everything:
 * click empty space to add (add-node tool), drag to move (move tool), click
 * two vertices to connect (add-edge tool), click to delete (delete tool).
 * Playback state paints over the same drawing, so editing and running share
 * one canvas.
 */
export function GraphEditorCanvas({
    model,
    tool,
    startId,
    goalId,
    selectedNodeId,
    selectedEdgeId,
    connectFromId,
    state,
    onAddNode,
    onMoveNode,
    onNodeActivate,
    onEdgeActivate,
    onBackgroundActivate,
}: GraphEditorCanvasProps) {
    const svgRef = useRef<SVGSVGElement>(null);
    const [draggingId, setDraggingId] = useState<GraphNodeId | null>(null);
    const nodeById = new Map(model.nodes.map((node) => [node.id, node]));
    const directed = model.direction === 'directed';
    const showWeights = model.edges.some((edge) => edge.weight !== 1);

    const pathEdges = new Set<string>();
    if (state.finalPath) {
        for (let i = 0; i + 1 < state.finalPath.length; i += 1) {
            pathEdges.add(`${state.finalPath[i]}|${state.finalPath[i + 1]}`);
            if (!directed) pathEdges.add(`${state.finalPath[i + 1]}|${state.finalPath[i]}`);
        }
    }

    const toGraphCoords = (event: PointerEvent): { x: number; y: number } | null => {
        const svg = svgRef.current;
        if (!svg) return null;
        const rect = svg.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return null;
        // The SVG uses preserveAspectRatio="xMidYMid meet": account for the
        // letterbox so clicks land where the user points at any stage size.
        const scale = Math.min(rect.width / EDITOR_WIDTH, rect.height / EDITOR_HEIGHT);
        const offsetX = (rect.width - EDITOR_WIDTH * scale) / 2;
        const offsetY = (rect.height - EDITOR_HEIGHT * scale) / 2;
        return {
            x: Math.round((event.clientX - rect.left - offsetX) / scale),
            y: Math.round((event.clientY - rect.top - offsetY) / scale),
        };
    };

    const clamp = (value: number, max: number) => Math.min(max - NODE_RADIUS - 6, Math.max(NODE_RADIUS + 6, value));

    const handleBackgroundPointerDown = (event: PointerEvent<SVGRectElement>) => {
        const point = toGraphCoords(event);
        if (!point) return;
        if (tool === 'add-node') {
            onAddNode(clamp(point.x, EDITOR_WIDTH), clamp(point.y, EDITOR_HEIGHT));
        } else {
            onBackgroundActivate();
        }
    };

    const handleNodePointerDown = (event: PointerEvent<SVGGElement>, nodeId: GraphNodeId) => {
        event.stopPropagation();
        if (tool === 'move') {
            setDraggingId(nodeId);
            (event.target as Element).setPointerCapture?.(event.pointerId);
        }
        onNodeActivate(nodeId);
    };

    const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
        if (!draggingId) return;
        const point = toGraphCoords(event);
        if (!point) return;
        onMoveNode(draggingId, clamp(point.x, EDITOR_WIDTH), clamp(point.y, EDITOR_HEIGHT));
    };

    return (
        <svg
            ref={svgRef}
            viewBox={`0 0 ${EDITOR_WIDTH} ${EDITOR_HEIGHT}`}
            className="h-full w-full touch-none select-none"
            role="application"
            aria-label={`Graph editor canvas. ${model.nodes.length} nodes, ${model.edges.length} edges. Current tool: ${tool}.`}
            onPointerMove={handlePointerMove}
            onPointerUp={() => setDraggingId(null)}
            onPointerLeave={() => setDraggingId(null)}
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
                x={0}
                y={0}
                width={EDITOR_WIDTH}
                height={EDITOR_HEIGHT}
                fill="transparent"
                onPointerDown={handleBackgroundPointerDown}
                style={{ cursor: tool === 'add-node' ? 'crosshair' : 'default' }}
            />

            {model.nodes.length === 0 && (
                <text
                    x={EDITOR_WIDTH / 2}
                    y={EDITOR_HEIGHT / 2 - 12}
                    textAnchor="middle"
                    fill="#8b9484"
                    fontSize="17"
                    fontFamily="Inter, sans-serif"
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
                            style={{ cursor: 'pointer' }}
                            onPointerDown={(event) => {
                                event.stopPropagation();
                                onEdgeActivate(edge.id);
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
                                pointerEvents="none"
                            >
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
                const isSelected = node.id === selectedNodeId;
                const isConnectFrom = node.id === connectFromId;
                const metrics = state.nodeMetrics.get(node.id);
                const metricParts: string[] = [];
                if (metrics?.g !== undefined) metricParts.push(`g=${formatMetric(metrics.g)}`);
                else if (metrics?.distance !== undefined) metricParts.push(`g=${formatMetric(metrics.distance)}`);
                if (node.heuristic !== undefined) metricParts.push(`h=${formatMetric(node.heuristic)}`);
                if (metrics?.f !== undefined && metrics.f !== null) metricParts.push(`f=${formatMetric(metrics.f)}`);

                return (
                    <g
                        key={node.id}
                        data-node-label={node.label}
                        data-status={status ?? 'idle'}
                        onPointerDown={(event) => handleNodePointerDown(event, node.id)}
                        style={{ cursor: tool === 'move' ? 'grab' : 'pointer' }}
                        role="button"
                        aria-label={`Node ${node.label}${isStart ? ', start' : ''}${isGoal ? ', goal' : ''}`}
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
                                strokeWidth="2"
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
                            fontSize="14"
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
        </svg>
    );
}
