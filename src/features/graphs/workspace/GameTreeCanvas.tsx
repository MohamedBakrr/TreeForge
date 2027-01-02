import { useMemo } from 'react';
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
import { GameTreeModel } from '../../../graphs/core/types';
import { PlaybackState } from '../../../graphs/playback/playback';
import { calculateGameTreeLayout } from '../../../visualization/layout/general-tree-layout';
import {
    DEFAULT_SEARCH_NODE_STYLE,
    GAME_NODE_STYLES,
    UNREAD_NODE_STYLE,
    formatBound,
    formatMetric,
} from './statusStyles';

export interface GameTreeCanvasProps {
    tree: GameTreeModel;
    title: string;
    state: PlaybackState;
}

/**
 * The game tree, painted from playback state.
 *
 * Statuses follow the fold: expanded / evaluated / propagated / pruned.
 * Direct pruned children are marked by `branch-pruned`; their descendants
 * never receive events, so the canvas finds them with an ancestor walk and
 * renders them "unread" (dashed, dimmed) — visually absent from the run.
 * Leaf utilities are static input facts; internal `v=` badges only appear
 * when a value has actually propagated up, and α/β appear only for bounds
 * that genuinely moved. `data-node-label` / `data-status` keep it assertable.
 */
export function GameTreeCanvas({ tree, title, state }: GameTreeCanvasProps) {
    const { positions, width, height } = useMemo(
        () => calculateGameTreeLayout(tree, { horizontalGap: 100, rowHeight: 120, padding: 56 }),
        [tree],
    );

    const parentById = useMemo(
        () => new Map(tree.nodes.map((node) => [node.id, node.parentId])),
        [tree],
    );

    const isUnderPrunedSubtree = (nodeId: string): boolean => {
        let current = parentById.get(nodeId) ?? null;
        while (current) {
            if (state.gameStatus.get(current) === 'pruned') return true;
            current = parentById.get(current) ?? null;
        }
        return false;
    };

    const selected = new Set(state.selectedPath ?? []);
    const bounds = { x: 0, y: 0, width, height };
    const viewport = useCanvasViewport({ bounds, autoFit: true, autoFitKey: title, fitPadding: 16, persistKey: 'treeforge:camera:game-example:v1' });
    const selectionState = useMarqueeSelection({
        viewport,
        nodes: tree.nodes.flatMap((node) => {
            const position = positions.get(node.id);
            return position ? [{ id: node.id, x: position.x, y: position.y, radiusX: 22, radiusY: 22 }] : [];
        }),
        resetKey: tree.nodes.map((node) => node.id).join(','),
    });
    const { transform, containerRef, viewBox, zoomStep, fit, center } = viewport;

    return (
        <div ref={containerRef} className="relative h-full w-full overflow-hidden">
            <DotBackground transform={transform} />
            <svg
                viewBox={viewBox}
                className="absolute inset-0 h-full w-full select-none"
                preserveAspectRatio="none"
                role="group"
                aria-label={`Game tree canvas: ${title}`}
                {...selectionState.svgProps}
            >
            {tree.nodes.map((node) =>
                node.childrenIds.map((childId) => {
                    const from = positions.get(node.id);
                    const to = positions.get(childId);
                    if (!from || !to) return null;
                    const childOnPath = selected.has(node.id) && selected.has(childId);
                    return (
                        <line
                            key={`${node.id}-${childId}`}
                            x1={from.x}
                            y1={from.y + 22}
                            x2={to.x}
                            y2={to.y - 24}
                            stroke={childOnPath ? '#c4ff68' : '#555a53'}
                            strokeWidth={childOnPath ? 2.5 : 1.5}
                        />
                    );
                }),
            )}
            {tree.nodes.map((node) => {
                const position = positions.get(node.id);
                if (!position) return null;

                const status = state.gameStatus.get(node.id);
                const unread = !status && isUnderPrunedSubtree(node.id);
                const isRoot = node.id === tree.rootId;
                const isLeaf = node.childrenIds.length === 0;
                const style = status
                    ? GAME_NODE_STYLES[status]
                    : unread
                        ? UNREAD_NODE_STYLE
                        : isRoot
                            ? { ...DEFAULT_SEARCH_NODE_STYLE, fill: '#c4ff68', stroke: '#c4ff68', text: '#080909' }
                            : DEFAULT_SEARCH_NODE_STYLE;

                // Leaves: static utility input. Internal: value only once propagated.
                const propagated = state.gameValues.get(node.id);
                const value = isLeaf ? node.utility : propagated;
                const alpha = state.gameAlpha.get(node.id);
                const beta = state.gameBeta.get(node.id);
                const boundParts: string[] = [];
                if (alpha !== undefined) boundParts.push(`\u03B1=${formatBound(alpha)}`);
                if (beta !== undefined) boundParts.push(`\u03B2=${formatBound(beta)}`);

                return (
                    <g
                        key={node.id}
                        data-node-label={node.label}
                        data-status={status ?? (unread ? 'unread' : 'idle')}
                        aria-label={`Select node ${node.label}`}
                        {...selectionState.nodeProps(node.id)}
                    >
                        {selectionState.selection.has(node.id) && (
                            <circle
                                cx={position.x}
                                cy={position.y}
                                r={29}
                                fill="none"
                                stroke="#6ee7d8"
                                strokeWidth={selectionState.primaryId === node.id ? 2.5 : 2}
                                strokeDasharray={selectionState.primaryId === node.id ? undefined : '4 3'}
                                pointerEvents="none"
                            />
                        )}
                        {selected.has(node.id) && (
                            <circle
                                cx={position.x}
                                cy={position.y}
                                r={29}
                                fill="none"
                                stroke="#c4ff68"
                                strokeWidth="1.5"
                            />
                        )}
                        {!isLeaf && (
                            <text
                                x={position.x - 32}
                                y={position.y + 4}
                                fill={node.player === 'max' ? '#c4ff68' : '#858a82'}
                                fontFamily="ui-monospace, monospace"
                                fontSize="10"
                                textAnchor="end"
                                paintOrder="stroke"
                                stroke="#0a0e0b"
                                strokeWidth="3"
                                strokeLinejoin="round"
                            >
                                {node.player === 'max' ? 'MAX' : 'MIN'}
                            </text>
                        )}
                        <circle
                            cx={position.x}
                            cy={position.y}
                            r={isRoot ? 24 : 22}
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
                            fontSize="13"
                            fontWeight="600"
                            textAnchor="middle"
                        >
                            {node.label}
                        </text>
                        {value !== undefined && (
                            <text
                                x={position.x}
                                y={position.y + 40}
                                fill={unread ? '#858a82' : '#c4ff68'}
                                fontFamily="ui-monospace, monospace"
                                fontSize="12"
                                fontWeight="600"
                                textAnchor="middle"
                                paintOrder="stroke"
                                stroke="#0a0e0b"
                                strokeWidth="3"
                                strokeLinejoin="round"
                            >
                                v={formatMetric(value)}
                            </text>
                        )}
                        {boundParts.length > 0 && (
                            <text
                                x={position.x}
                                y={position.y + 56}
                                fill="#ffcc70"
                                fontFamily="ui-monospace, monospace"
                                fontSize="10"
                                textAnchor="middle"
                                paintOrder="stroke"
                                stroke="#0a0e0b"
                                strokeWidth="3"
                                strokeLinejoin="round"
                            >
                                {boundParts.join(' ')}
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
