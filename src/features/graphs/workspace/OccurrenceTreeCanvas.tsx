import { useMemo } from 'react';
import { GraphNodeId } from '../../../graphs/core/types';
import { SearchTree } from '../../../graphs/search-tree';
import { PlaybackState } from '../../../graphs/playback/playback';
import { calculateGeneralTreeLayout } from '../../../visualization/layout/general-tree-layout';
import { DEFAULT_SEARCH_NODE_STYLE, SEARCH_NODE_STYLES, formatMetric } from './statusStyles';

export interface OccurrenceTreeCanvasProps {
    tree: SearchTree;
    labels: ReadonlyMap<GraphNodeId, string>;
    state: PlaybackState;
}

/**
 * The event-derived search tree: one node per discovery event, never per
 * edge sighting — skips cannot appear here, which is exactly why the tree
 * can legitimately hold a vertex more than once (A* reopenings).
 *
 * Each occurrence is painted with the status of its underlying vertex, so
 * the canvas and the graph canvas stay in lockstep during playback.
 */
export function OccurrenceTreeCanvas({ tree, labels, state }: OccurrenceTreeCanvasProps) {
    const childrenById = useMemo(() => {
        const map = new Map<string, readonly string[]>();
        for (const [occurrenceId, children] of tree.childrenByOccurrenceId) {
            map.set(occurrenceId, children.map((child) => child.id));
        }
        return map;
    }, [tree]);

    const layout = useMemo(
        () => (tree.rootOccurrenceId
            ? calculateGeneralTreeLayout(tree.rootOccurrenceId, childrenById, {
                horizontalGap: 84,
                rowHeight: 96,
                padding: 44,
            })
            : null),
        [tree, childrenById],
    );

    if (!layout || !tree.rootOccurrenceId) {
        return (
            <p className="flex min-h-40 items-center justify-center px-4 text-center text-sm leading-6 text-text-muted">
                The search tree grows from discovery events — start playback to create the first occurrence.
            </p>
        );
    }

    // Occurrence label: the vertex label, plus #2/#3… for repeat discoveries.
    const seen = new Map<GraphNodeId, number>();
    const occurrenceLabel = new Map<string, string>();
    for (const occurrence of tree.occurrences) {
        const count = (seen.get(occurrence.graphNodeId) ?? 0) + 1;
        seen.set(occurrence.graphNodeId, count);
        const vertexLabel = labels.get(occurrence.graphNodeId) ?? occurrence.graphNodeId;
        occurrenceLabel.set(occurrence.id, count === 1 ? vertexLabel : `${vertexLabel}#${count}`);
    }

    return (
        <svg
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            className="h-full w-full"
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label="Search tree derived from discovery events"
        >
            {tree.occurrences.map((occurrence) => {
                const position = layout.positions.get(occurrence.id);
                if (!position || !occurrence.parentOccurrenceId) return null;
                const parentPosition = layout.positions.get(occurrence.parentOccurrenceId);
                if (!parentPosition) return null;
                return (
                    <line
                        key={`edge-${occurrence.id}`}
                        x1={parentPosition.x}
                        y1={parentPosition.y + 22}
                        x2={position.x}
                        y2={position.y - 22}
                        stroke="#555a53"
                        strokeWidth="1.5"
                    />
                );
            })}
            {tree.occurrences.map((occurrence) => {
                const position = layout.positions.get(occurrence.id);
                if (!position) return null;
                const status = state.nodeStatus.get(occurrence.graphNodeId);
                const style = status ? SEARCH_NODE_STYLES[status] : DEFAULT_SEARCH_NODE_STYLE;

                const metricParts = [`g=${formatMetric(occurrence.g)}`];
                if (occurrence.f !== null) metricParts.push(`f=${formatMetric(occurrence.f)}`);

                return (
                    <g
                        key={occurrence.id}
                        data-occurrence={occurrence.id}
                        data-vertex={labels.get(occurrence.graphNodeId) ?? occurrence.graphNodeId}
                        data-status={status ?? 'idle'}
                    >
                        <circle
                            cx={position.x}
                            cy={position.y}
                            r={22}
                            fill={style.fill}
                            stroke={style.stroke}
                            strokeWidth={style.strokeWidth}
                            strokeDasharray={style.dashed ? '4 4' : undefined}
                        />
                        <text
                            x={position.x}
                            y={position.y + 5}
                            fill={style.text}
                            fontFamily="ui-monospace, monospace"
                            fontSize="12"
                            fontWeight="600"
                            textAnchor="middle"
                        >
                            {occurrenceLabel.get(occurrence.id)}
                        </text>
                        <text
                            x={position.x}
                            y={position.y + 38}
                            fill="#858a82"
                            fontFamily="ui-monospace, monospace"
                            fontSize="10"
                            textAnchor="middle"
                            paintOrder="stroke"
                            stroke="#0a0e0b"
                            strokeWidth="3"
                            strokeLinejoin="round"
                        >
                            {metricParts.join(' ')}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}
