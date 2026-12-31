import { useMemo, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import {
    CustomTreeModel,
    CustomTreeNodeId,
    getCustomNode,
} from '../../trees/general-tree/customTree';
import { calculateGeneralTreeLayout } from '../../visualization/layout/general-tree-layout';

export interface CustomTreeCanvasProps {
    tree: CustomTreeModel;
    selectedNodeId: CustomTreeNodeId | null;
    activeNodeId?: CustomTreeNodeId | null;
    visitedNodeIds?: ReadonlySet<CustomTreeNodeId>;
    onNodeSelect: (nodeId: CustomTreeNodeId) => void;
}

/**
 * SVG canvas for the free-form general tree: tidy n-ary layout, click (or
 * Enter/Space) to select a node, drag the background to pan, buttons to
 * zoom. Node pills widen with their label so text values stay readable.
 */
export function CustomTreeCanvas({
    tree,
    selectedNodeId,
    activeNodeId,
    visitedNodeIds,
    onNodeSelect,
}: CustomTreeCanvasProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<{ pointerId: number; x: number; y: number; panX: number; panY: number } | null>(null);
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);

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

    if (!tree.rootId || !layout) {
        return (
            <div className="flex h-full min-h-65 items-center justify-center px-6 text-center">
                <div>
                    <p className="font-display text-xl text-text-primary">The tree is empty.</p>
                    <p className="mt-2 text-sm text-text-secondary">
                        Add a root value in Settings, or restore the starter tree.
                    </p>
                </div>
            </div>
        );
    }

    const viewBoxWidth = layout.width / zoom;
    const viewBoxHeight = layout.height / zoom;
    const viewBoxX = (layout.width - viewBoxWidth) / 2 - pan.x;
    const viewBoxY = (layout.height - viewBoxHeight) / 2 - pan.y;

    return (
        <div ref={containerRef} className="absolute inset-0">
            <svg
                aria-label="Your general tree. Select a node to edit it or add children."
                role="group"
                className="absolute inset-0 h-full w-full"
                preserveAspectRatio="xMidYMid meet"
                viewBox={`${viewBoxX} ${viewBoxY} ${viewBoxWidth} ${viewBoxHeight}`}
                style={{ touchAction: 'none', cursor: isDragging ? 'grabbing' : 'grab' }}
                onPointerDown={(event) => {
                    if (event.button !== 0 || (event.target as Element).closest('[role="button"]')) return;
                    dragRef.current = {
                        pointerId: event.pointerId,
                        x: event.clientX,
                        y: event.clientY,
                        panX: pan.x,
                        panY: pan.y,
                    };
                    setIsDragging(true);
                    event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                    const drag = dragRef.current;
                    if (!drag || drag.pointerId !== event.pointerId) return;
                    const bounds = containerRef.current?.getBoundingClientRect();
                    const scale = bounds && bounds.width > 0 ? viewBoxWidth / bounds.width : 1;
                    setPan({
                        x: drag.panX + (event.clientX - drag.x) * scale,
                        y: drag.panY + (event.clientY - drag.y) * scale,
                    });
                }}
                onPointerUp={(event) => {
                    if (dragRef.current?.pointerId === event.pointerId) {
                        dragRef.current = null;
                        setIsDragging(false);
                    }
                }}
                onPointerCancel={() => {
                    dragRef.current = null;
                    setIsDragging(false);
                }}
            >
                <title>General tree diagram. Drag the background to pan.</title>
                <g aria-hidden="true">
                    {tree.nodes.flatMap((node) => {
                        const from = layout.positions.get(node.id);
                        if (!from) return [];
                        return node.childrenIds.flatMap((childId) => {
                            const to = layout.positions.get(childId);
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
                    const position = layout.positions.get(node.id);
                    if (!position) return null;
                    const isRoot = node.id === tree.rootId;
                    const isSelected = node.id === selectedNodeId;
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
                            className="cursor-pointer outline-none focus-visible:drop-shadow-[0_0_3px_rgba(196,255,104,0.8)]"
                            onClick={() => onNodeSelect(node.id)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    onNodeSelect(node.id);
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
            </svg>

            <div aria-label="Canvas controls" className="absolute bottom-3 right-3 z-20 flex border border-border-main bg-main-bg">
                <button
                    type="button"
                    title="Zoom out"
                    aria-label="Zoom out"
                    disabled={zoom <= 0.5}
                    onClick={() => setZoom((current) => Math.max(0.5, Number((current - 0.15).toFixed(2))))}
                    className="inline-flex h-10 w-10 items-center justify-center border-r border-border-main text-text-secondary transition-colors hover:bg-surface hover:text-text-primary disabled:opacity-40"
                >
                    <ZoomOut aria-hidden="true" size={16} />
                </button>
                <button
                    type="button"
                    title="Reset canvas view"
                    aria-label="Reset canvas view"
                    onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
                    className="inline-flex h-10 w-10 items-center justify-center border-r border-border-main text-text-secondary transition-colors hover:bg-surface hover:text-text-primary"
                >
                    <Maximize2 aria-hidden="true" size={15} />
                </button>
                <button
                    type="button"
                    title="Zoom in"
                    aria-label="Zoom in"
                    disabled={zoom >= 2.5}
                    onClick={() => setZoom((current) => Math.min(2.5, Number((current + 0.15).toFixed(2))))}
                    className="inline-flex h-10 w-10 items-center justify-center text-text-secondary transition-colors hover:bg-surface hover:text-text-primary disabled:opacity-40"
                >
                    <ZoomIn aria-hidden="true" size={16} />
                </button>
            </div>
        </div>
    );
}
