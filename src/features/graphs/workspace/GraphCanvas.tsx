import { GraphModel, GraphNodeId } from '../../../graphs/core/types';
import { PlaybackState } from '../../../graphs/playback/playback';
import {
    DEFAULT_SEARCH_NODE_STYLE,
    EDGE_COLORS,
    SEARCH_NODE_STYLES,
    formatMetric,
} from './statusStyles';

export interface GraphCanvasProps {
    model: GraphModel;
    /** Human label per vertex id (used for aria labels and legends). */
    labels: ReadonlyMap<GraphNodeId, string>;
    startId: GraphNodeId | null;
    goalId: GraphNodeId | null;
    title: string;
    state: PlaybackState;
}

/**
 * The raw graph, painted from playback state.
 *
 * Node fill/stroke follow the vertex lifecycle; metrics (g / static h / f)
 * render under the vertex as the run discovers them. Edge stroke shows
 * examined vs relaxed, and the reconstructed final path is drawn thicker.
 * `data-node-label` / `data-status` attributes keep the canvas assertable
 * from tests without reaching into SVG internals.
 */
export function GraphCanvas({ model, labels, startId, goalId, title, state }: GraphCanvasProps) {
    const showWeights = model.edges.some((edge) => edge.weight !== 1);
    const directed = model.direction === 'directed';
    const nodeById = new Map(model.nodes.map((node) => [node.id, node]));

    const xs = model.nodes.map((node) => node.x);
    const ys = model.nodes.map((node) => node.y);
    const minX = Math.min(...xs) - 58;
    const maxX = Math.max(...xs) + 58;
    const minY = Math.min(...ys) - 58;
    const maxY = Math.max(...ys) + 72;

    // Final path edges, keyed in traversal direction (both ways on undirected graphs).
    const pathEdges = new Set<string>();
    const path = state.finalPath;
    if (path) {
        for (let i = 0; i + 1 < path.length; i += 1) {
            pathEdges.add(`${path[i]}|${path[i + 1]}`);
            if (!directed) pathEdges.add(`${path[i + 1]}|${path[i]}`);
        }
    }

    return (
        <svg
            viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
            className="h-full w-full"
            role="img"
            aria-label={`Graph canvas: ${title}`}
        >
            {directed && (
                <defs>
                    <marker
                        id="workspace-arrow"
                        viewBox="0 0 10 10"
                        refX="9"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto-start-reverse"
                    >
                        <path d="M 0 0 L 10 5 L 0 10 z" fill="#555a53" />
                    </marker>
                </defs>
            )}
            {model.edges.map((edge) => {
                const source = nodeById.get(edge.source);
                const target = nodeById.get(edge.target);
                if (!source || !target) return null;

                let x1 = source.x;
                let y1 = source.y;
                let x2 = target.x;
                let y2 = target.y;
                if (directed) {
                    const dx = x2 - x1;
                    const dy = y2 - y1;
                    const length = Math.hypot(dx, dy) || 1;
                    x1 += (dx / length) * 25;
                    y1 += (dy / length) * 25;
                    x2 -= (dx / length) * 27;
                    y2 -= (dy / length) * 27;
                }

                const edgeStatus = state.edgeStatus.get(edge.id);
                const onPath = pathEdges.has(`${edge.source}|${edge.target}`);
                const stroke = edgeStatus === 'relaxed'
                    ? EDGE_COLORS.relaxed
                    : edgeStatus === 'examined'
                        ? EDGE_COLORS.examined
                        : EDGE_COLORS.default;

                return (
                    <g key={edge.id}>
                        <line
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            stroke={stroke}
                            strokeWidth={onPath ? 2.5 : 1.5}
                            markerEnd={directed ? 'url(#workspace-arrow)' : undefined}
                        />
                        {showWeights && (
                            <text
                                x={(source.x + target.x) / 2 + (-(target.y - source.y) / (Math.hypot(target.x - source.x, target.y - source.y) || 1)) * 11}
                                y={(source.y + target.y) / 2 + ((target.x - source.x) / (Math.hypot(target.x - source.x, target.y - source.y) || 1)) * 11}
                                fill={onPath ? '#c4ff68' : '#a0a49d'}
                                fontFamily="ui-monospace, monospace"
                                fontSize="12"
                                textAnchor="middle"
                                dominantBaseline="middle"
                                paintOrder="stroke"
                                stroke="#0d0f0e"
                                strokeWidth="4"
                                strokeLinejoin="round"
                            >
                                {edge.weight}
                            </text>
                        )}
                    </g>
                );
            })}
            {model.nodes.map((node) => {
                const status = state.nodeStatus.get(node.id);
                const style = (status ? SEARCH_NODE_STYLES[status] : DEFAULT_SEARCH_NODE_STYLE);
                const isStart = node.id === startId;
                const isGoalRing = node.id === goalId;
                const metrics = state.nodeMetrics.get(node.id);

                const metricParts: string[] = [];
                if (metrics?.g !== undefined) metricParts.push(`g=${formatMetric(metrics.g)}`);
                else if (metrics?.distance !== undefined) metricParts.push(`g=${formatMetric(metrics.distance)}`);
                if (node.heuristic !== undefined) metricParts.push(`h=${node.heuristic}`);
                if (metrics?.f !== undefined && metrics.f !== null) metricParts.push(`f=${formatMetric(metrics.f)}`);

                return (
                    <g key={node.id} data-node-label={labels.get(node.id) ?? node.id} data-status={status ?? 'idle'}>
                        {isStart && (
                            <text
                                x={node.x}
                                y={node.y - 33}
                                fill="#c4ff68"
                                fontFamily="ui-monospace, monospace"
                                fontSize="10"
                                textAnchor="middle"
                                paintOrder="stroke"
                                stroke="#0d0f0e"
                                strokeWidth="3"
                                strokeLinejoin="round"
                            >
                                start
                            </text>
                        )}
                        {isGoalRing && (
                            <circle
                                cx={node.x}
                                cy={node.y}
                                r={30}
                                fill="none"
                                stroke="#c4ff68"
                                strokeWidth="1.5"
                                strokeDasharray="4 4"
                            />
                        )}
                        <circle
                            cx={node.x}
                            cy={node.y}
                            r={21}
                            fill={style.fill}
                            stroke={style.stroke}
                            strokeWidth={style.strokeWidth}
                            strokeDasharray={style.dashed ? '4 4' : undefined}
                        />
                        <text
                            x={node.x}
                            y={node.y + 5}
                            fill={style.text}
                            fontFamily="ui-monospace, monospace"
                            fontSize="13"
                            fontWeight="600"
                            textAnchor="middle"
                        >
                            {node.label}
                        </text>
                        {metricParts.length > 0 && (
                            <text
                                x={node.x}
                                y={node.y + 45}
                                fill="#a0a49d"
                                fontFamily="ui-monospace, monospace"
                                fontSize="11"
                                textAnchor="middle"
                                paintOrder="stroke"
                                stroke="#0d0f0e"
                                strokeWidth="3"
                                strokeLinejoin="round"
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
