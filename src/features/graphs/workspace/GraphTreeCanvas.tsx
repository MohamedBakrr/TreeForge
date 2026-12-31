import { useMemo } from 'react';
import {
    GraphToTreeResult,
    NON_TREE_EDGE_LABELS,
} from '../../../graphs/convert/graphToTree';
import { GraphNodeId } from '../../../graphs/core/types';
import { calculateGeneralTreeLayout } from '../../../visualization/layout/general-tree-layout';
import { formatMetric } from './statusStyles';

export interface GraphTreeCanvasProps {
    conversion: GraphToTreeResult;
    labels: ReadonlyMap<GraphNodeId, string>;
    showNonTreeEdges: boolean;
}

/**
 * Renders a converted graph as a tree/forest: each root gets its own tidy
 * n-ary layout, laid out side by side. Tree edges are solid lime with their
 * weight; non-tree edges (when shown) are dashed curves labelled with their
 * classification, so what the conversion dropped stays visible.
 */
export function GraphTreeCanvas({ conversion, labels, showNonTreeEdges }: GraphTreeCanvasProps) {
    const { positions, width, height } = useMemo(() => {
        const childrenById = new Map<string, readonly string[]>(
            Array.from(conversion.childrenById.entries()),
        );
        const merged = new Map<string, { x: number; y: number; depth: number }>();
        let offsetX = 0;
        let maxHeight = 0;
        for (const rootId of conversion.roots) {
            const layout = calculateGeneralTreeLayout(rootId, childrenById, {
                horizontalGap: 104,
                rowHeight: 104,
                padding: 52,
            });
            for (const [nodeId, position] of layout.positions) {
                merged.set(nodeId, { ...position, x: position.x + offsetX });
            }
            offsetX += layout.width + 40;
            maxHeight = Math.max(maxHeight, layout.height);
        }
        return {
            positions: merged,
            width: Math.max(offsetX - 40, 1),
            height: Math.max(maxHeight, 1),
        };
    }, [conversion]);

    if (conversion.roots.length === 0) {
        return (
            <p className="flex min-h-40 items-center justify-center px-4 text-center text-sm leading-6 text-text-muted">
                The graph is empty, so there is no tree to show yet.
            </p>
        );
    }

    const rootSet = new Set(conversion.roots);

    return (
        <svg
            viewBox={`-20 -20 ${width + 40} ${height + 40}`}
            className="block h-full w-full"
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={`Converted ${conversion.method.toUpperCase()} tree with ${conversion.roots.length} root${conversion.roots.length === 1 ? '' : 's'}`}
        >
            {showNonTreeEdges && conversion.nonTreeEdges.map((edge) => {
                const from = positions.get(edge.sourceId);
                const to = positions.get(edge.targetId);
                if (!from || !to) return null;
                const midX = (from.x + to.x) / 2;
                const midY = (from.y + to.y) / 2;
                // Bow the curve sideways so it does not hide under tree edges.
                const dx = to.x - from.x;
                const dy = to.y - from.y;
                const length = Math.hypot(dx, dy) || 1;
                const bow = Math.min(56, length * 0.22);
                const controlX = midX + (-dy / length) * bow;
                const controlY = midY + (dx / length) * bow;
                // Sit the label just outside the curve's midpoint, along
                // the bow direction, so it clears nodes and other edges.
                const labelX = (from.x + 2 * controlX + to.x) / 4 + (-dy / length) * 11;
                const labelY = (from.y + 2 * controlY + to.y) / 4 + (dx / length) * 11;
                return (
                    <g key={`non-tree-${edge.edgeId}`} data-non-tree-edge={edge.kind}>
                        <title>
                            {`${labels.get(edge.sourceId) ?? edge.sourceId} — ${labels.get(edge.targetId) ?? edge.targetId}: ${NON_TREE_EDGE_LABELS[edge.kind]}, weight ${formatMetric(edge.weight)}`}
                        </title>
                        <path
                            d={`M ${from.x} ${from.y} Q ${controlX} ${controlY} ${to.x} ${to.y}`}
                            fill="none"
                            stroke="#b79cff"
                            strokeOpacity="0.75"
                            strokeWidth="1.5"
                            strokeDasharray="5 5"
                        />
                        <text
                            x={labelX}
                            y={labelY}
                            fill="#cdb4ff"
                            fontFamily="ui-monospace, monospace"
                            fontSize="10"
                            fontWeight="600"
                            textAnchor="middle"
                            dominantBaseline="middle"
                            paintOrder="stroke"
                            stroke="#0a0e0b"
                            strokeWidth="4"
                            strokeLinejoin="round"
                        >
                            {`${formatMetric(edge.weight)} · ${edge.kind}`}
                        </text>
                    </g>
                );
            })}

            {conversion.treeEdges.map((edge) => {
                const from = positions.get(edge.parentId);
                const to = positions.get(edge.childId);
                if (!from || !to) return null;
                const dx = to.x - from.x;
                const dy = to.y - from.y;
                const length = Math.hypot(dx, dy) || 1;
                // Offset perpendicular to the edge so the weight never
                // sits on the line or under a node.
                const labelX = (from.x + to.x) / 2 + (-dy / length) * 11;
                const labelY = (from.y + to.y) / 2 + (dx / length) * 11;
                return (
                    <g key={`tree-${edge.edgeId}`}>
                        <line
                            x1={from.x}
                            y1={from.y + 22}
                            x2={to.x}
                            y2={to.y - 22}
                            stroke="#c4ff68"
                            strokeOpacity="0.85"
                            strokeWidth="2"
                        />
                        <text
                            x={labelX}
                            y={labelY}
                            fill="#a8b39d"
                            fontFamily="ui-monospace, monospace"
                            fontSize="10"
                            fontWeight="600"
                            textAnchor="middle"
                            dominantBaseline="middle"
                            paintOrder="stroke"
                            stroke="#0a0e0b"
                            strokeWidth="4"
                            strokeLinejoin="round"
                        >
                            {formatMetric(edge.weight)}
                        </text>
                    </g>
                );
            })}

            {conversion.visitOrder.map((nodeId) => {
                const position = positions.get(nodeId);
                if (!position) return null;
                const isRoot = rootSet.has(nodeId);
                return (
                    <g
                        key={nodeId}
                        data-tree-node={labels.get(nodeId) ?? nodeId}
                        data-root={isRoot ? 'true' : undefined}
                    >
                        {isRoot && (
                            <text
                                x={position.x}
                                y={position.y - 32}
                                fill="#c4ff68"
                                fontFamily="ui-monospace, monospace"
                                fontSize="9"
                                letterSpacing="2"
                                textAnchor="middle"
                                paintOrder="stroke"
                                stroke="#0a0e0b"
                                strokeWidth="3"
                                strokeLinejoin="round"
                            >
                                ROOT
                            </text>
                        )}
                        <circle
                            cx={position.x}
                            cy={position.y}
                            r={22}
                            fill={isRoot ? '#252b1c' : '#171918'}
                            stroke={isRoot ? '#c4ff68' : '#737871'}
                            strokeWidth={isRoot ? 2.5 : 1.5}
                        />
                        <text
                            x={position.x}
                            y={position.y + 5}
                            fill="#f2f3ee"
                            fontFamily="ui-monospace, monospace"
                            fontSize="12"
                            fontWeight="600"
                            textAnchor="middle"
                        >
                            {labels.get(nodeId) ?? nodeId}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}
