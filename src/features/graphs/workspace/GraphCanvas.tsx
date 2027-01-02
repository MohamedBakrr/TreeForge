import { GraphModel, GraphNodeId } from '../../../graphs/core/types';
import {
    useCanvasViewport,
    useMarqueeSelection,
} from '../../../visualization/canvasViewport';
import {
    CanvasControls,
    DotBackground,
    MarqueeRect,
    SelectionBar,
} from '../../../visualization/canvasChrome';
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
 * The raw graph, painted from playback state. Read-only, but the camera
 * and inspect-selection behave like the editor: drag pan (H/Space), wheel
 * / pinch zoom, click / Shift+click / marquee to select vertices.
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
    const minX = (xs.length ? Math.min(...xs) : 0) - 58;
    const maxX = (xs.length ? Math.max(...xs) : 0) + 58;
    const minY = (ys.length ? Math.min(...ys) : 0) - 58;
    const maxY = (ys.length ? Math.max(...ys) : 0) + 72;
    const bounds = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };

    const viewport = useCanvasViewport({ bounds, autoFit: true, autoFitKey: title, fitPadding: 16, persistKey: 'treeforge:camera:graph-example:v1' });
    const selectionState = useMarqueeSelection({
        viewport,
        nodes: model.nodes.map((node) => ({ id: node.id, x: node.x, y: node.y, radiusX: 21, radiusY: 21 })),
        resetKey: model.nodes.map((node) => node.id).join(','),
    });
    const { transform, containerRef, viewBox, zoomStep, fit, center } = viewport;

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
        <div ref={containerRef} className="relative h-full w-full overflow-hidden">
            <DotBackground transform={transform} />
            <svg
                viewBox={viewBox}
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full select-none"
                role="group"
                aria-label={`Graph canvas: ${title}`}
                {...selectionState.svgProps}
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
                else if (node.gValue !== undefined) metricParts.push(`g=${formatMetric(node.gValue)}`);
                if (node.heuristic !== undefined) metricParts.push(`h=${node.heuristic}`);
                if (metrics?.f !== undefined && metrics.f !== null) metricParts.push(`f=${formatMetric(metrics.f)}`);

                return (
                    <g
                        key={node.id}
                        data-node-label={labels.get(node.id) ?? node.id}
                        data-status={status ?? 'idle'}
                        aria-label={`Select node ${labels.get(node.id) ?? node.id}`}
                        {...selectionState.nodeProps(node.id)}
                    >
                        {selectionState.selection.has(node.id) && (
                            <circle
                                cx={node.x}
                                cy={node.y}
                                r={27}
                                fill="none"
                                stroke="#6ee7d8"
                                strokeWidth={selectionState.primaryId === node.id ? 2.5 : 2}
                                strokeDasharray={selectionState.primaryId === node.id ? undefined : '4 3'}
                                pointerEvents="none"
                            />
                        )}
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
                {selectionState.marqueeRect && <MarqueeRect rect={selectionState.marqueeRect} />}
            </svg>
            <SelectionBar count={selectionState.selection.size} onClear={selectionState.clearSelection} />
            <CanvasControls
                zoom={transform.zoom}
                onZoomStep={zoomStep}
                onFit={() => fit(bounds)}
                onCenter={() => center(bounds)}
                tool={selectionState.tool}
                onToolChange={selectionState.setTool}
            />
        </div>
    );
}
