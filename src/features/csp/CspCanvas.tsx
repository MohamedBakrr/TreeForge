import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { CspProblem, CspStep } from '../../csp/engine';
import { useCanvasTool, useCanvasViewport } from '../../visualization/canvasViewport';
import {
    CanvasControls,
    CanvasLegend,
    DotBackground,
    MarqueeRect,
} from '../../visualization/canvasChrome';
import {
    boundsOfNodes,
    isDragDistance,
    nodeIdsInRect,
    normalizeRect,
    toggleSelection,
    type Point,
    type Rect,
} from '../../visualization/selectionGeometry';
import type { CspTool } from './cspStorage';
import { valueColour } from '../../csp/colours';

/**
 * Constraint-graph canvas: variables are nodes on the dotted Miro-style
 * stage, constraints are edges labelled ≠ / no attack, and each variable
 * shows its remaining domain under the node. During playback the current
 * step's assignment fills the node, pruned values flash, and the focus
 * arc lights up. Editing (add / connect / delete / drag) is custom-mode
 * only; examples stay inspectable and draggable for a better view.
 */

export interface CspCanvasProps {
    problem: CspProblem;
    /** Current playback step snapshot, or null before a run. */
    step: CspStep | null;
    tool: CspTool;
    editable: boolean;
    selectedIds: ReadonlySet<string>;
    connectFromId: string | null;
    boardSize?: number;
    onToolChange: (tool: CspTool) => void;
    onSelectionChange: (ids: Set<string>) => void;
    onNodeActivate: (id: string) => void;
    onBackgroundActivate: (world: Point) => void;
    onMoveNode: (id: string, x: number, y: number) => void;
    onEscape: () => void;
}

type Gesture =
    | { kind: 'pan'; pointerId: number; startX: number; startY: number }
    | { kind: 'marquee'; pointerId: number; startWorld: Point; additive: boolean; moved: boolean }
    | { kind: 'drag-node'; pointerId: number; id: string; offset: Point; moved: boolean }
    | null;

const NODE_RADIUS = 30;

export function CspCanvas({
    problem,
    step,
    tool,
    editable,
    selectedIds,
    connectFromId,
    boardSize,
    onToolChange,
    onSelectionChange,
    onNodeActivate,
    onBackgroundActivate,
    onMoveNode,
    onEscape,
}: CspCanvasProps) {
    const bounds = useMemo(
        () => boundsOfNodes(problem.variables, 90),
        [problem.variables],
    );
    const viewport = useCanvasViewport({
        bounds,
        autoFit: true,
        autoFitKey: problem.variables.map((variable) => variable.id).join(','),
        persistKey: 'treeforge:camera:csp:v1',
    });
    const { transform, containerRef, viewBox, zoom, zoomStep, fit, center } = viewport;
    const { spaceHeld } = useCanvasTool({
        tool: tool === 'pan' ? 'pan' : 'select',
        onToolChange: (next) => onToolChange(next),
        onEscape,
    });
    const [marquee, setMarquee] = useState<Rect | null>(null);
    const [connectPoint, setConnectPoint] = useState<Point | null>(null);
    const gestureRef = useRef<Gesture>(null);
    const effectiveTool = spaceHeld ? 'pan' : tool;

    const byId = useMemo(
        () => new Map(problem.variables.map((variable) => [variable.id, variable])),
        [problem.variables],
    );
    const assignment = step?.assignment ?? {};
    const domains = step?.domains ?? Object.fromEntries(
        problem.variables.map((variable) => [variable.id, variable.domain]),
    );
    const prunedKeys = new Set(
        (step?.pruned ?? []).map((entry) => `${entry.variableId}:${entry.value}`),
    );

    const handlePointerDown = (event: ReactPointerEvent) => {
        if (viewport.handlePinchPointerDown(event)) {
            gestureRef.current = null;
            setMarquee(null);
            return;
        }
        const world = viewport.worldPoint(event.clientX, event.clientY);
        if (!world) return;
        const target = event.target as Element;
        const nodeId = target.closest('[data-csp-node]')?.getAttribute('data-csp-node');

        if (event.button === 1 || effectiveTool === 'pan') {
            gestureRef.current = {
                kind: 'pan',
                pointerId: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
            };
            return;
        }
        if (nodeId) {
            if (tool === 'connect' || tool === 'delete') {
                onNodeActivate(nodeId);
                return;
            }
            const variable = byId.get(nodeId);
            if (!variable) return;
            if (event.shiftKey) {
                onSelectionChange(toggleSelection(new Set(selectedIds), nodeId));
            } else if (!selectedIds.has(nodeId)) {
                onSelectionChange(new Set([nodeId]));
            }
            gestureRef.current = {
                kind: 'drag-node',
                pointerId: event.pointerId,
                id: nodeId,
                offset: { x: variable.x - world.x, y: variable.y - world.y },
                moved: false,
            };
            return;
        }
        // Empty canvas.
        if (tool === 'add' && editable) {
            onBackgroundActivate(world);
            return;
        }
        if (tool === 'connect' || tool === 'delete') {
            onBackgroundActivate(world);
            return;
        }
        gestureRef.current = {
            kind: 'marquee',
            pointerId: event.pointerId,
            startWorld: world,
            additive: event.shiftKey,
            moved: false,
        };
    };

    const handlePointerMove = (event: ReactPointerEvent) => {
        if (viewport.handlePinchPointerMove(event)) return;
        const world = viewport.worldPoint(event.clientX, event.clientY);
        if (connectFromId && world) setConnectPoint(world);
        const gesture = gestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) return;
        if (gesture.kind === 'pan') {
            viewport.panBy(event.clientX - gesture.startX, event.clientY - gesture.startY);
            gestureRef.current = { ...gesture, startX: event.clientX, startY: event.clientY };
            return;
        }
        if (!world) return;
        if (gesture.kind === 'drag-node') {
            gesture.moved = true;
            onMoveNode(gesture.id, world.x + gesture.offset.x, world.y + gesture.offset.y);
            return;
        }
        const rect = normalizeRect(gesture.startWorld, world);
        gesture.moved = isDragDistance(
            { x: gesture.startWorld.x, y: gesture.startWorld.y },
            world,
            2,
        );
        setMarquee(rect);
    };

    const handlePointerUp = (event: ReactPointerEvent) => {
        viewport.handlePinchPointerUp(event);
        const gesture = gestureRef.current;
        gestureRef.current = null;
        if (!gesture || gesture.pointerId !== event.pointerId) return;
        if (gesture.kind === 'marquee') {
            if (gesture.moved && marquee) {
                const found = nodeIdsInRect(problem.variables, marquee);
                onSelectionChange(gesture.additive
                    ? new Set([...selectedIds, ...found])
                    : new Set(found));
            } else if (!gesture.additive) {
                onSelectionChange(new Set());
            }
            setMarquee(null);
        }
    };

    const connectFrom = connectFromId ? byId.get(connectFromId) : undefined;

    return (
        <div
            ref={containerRef}
            className="relative min-h-0 flex-1 touch-none overflow-hidden"
            role="application"
            aria-label="Constraint graph canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
        >
            <DotBackground transform={transform} />
            <svg
                className="absolute inset-0 h-full w-full"
                viewBox={viewBox}
                role="img"
                aria-label={`Constraint graph with ${problem.variables.length} variables and ${problem.constraints.length} constraints`}
            >
                {problem.constraints.map((constraint) => {
                    const a = byId.get(constraint.a);
                    const b = byId.get(constraint.b);
                    if (!a || !b) return null;
                    const isFocus = step?.focusArc
                        && ((step.focusArc[0] === constraint.a && step.focusArc[1] === constraint.b)
                            || (step.focusArc[0] === constraint.b && step.focusArc[1] === constraint.a));
                    const bothAssigned = assignment[constraint.a] !== undefined
                        && assignment[constraint.b] !== undefined;
                    return (
                        <g key={constraint.id}>
                            <line
                                x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                                stroke={isFocus ? '#c4ff68' : bothAssigned ? '#6ee7d8' : '#555a53'}
                                strokeWidth={isFocus ? 3 : 1.6}
                                strokeDasharray={constraint.kind === 'pairs' ? '5 5' : undefined}
                                vectorEffect="non-scaling-stroke"
                            />
                            <text
                                x={(a.x + b.x) / 2}
                                y={(a.y + b.y) / 2 - 6}
                                textAnchor="middle"
                                fontSize={constraint.kind === 'neq' ? 17 : 11}
                                fill={isFocus ? '#c4ff68' : '#858a82'}
                                fontFamily="JetBrains Mono, monospace"
                                style={{ paintOrder: 'stroke', stroke: '#090c0a', strokeWidth: 4 }}
                            >
                                {constraint.label}
                            </text>
                        </g>
                    );
                })}
                {connectFrom && connectPoint && (
                    <line
                        x1={connectFrom.x} y1={connectFrom.y}
                        x2={connectPoint.x} y2={connectPoint.y}
                        stroke="#c4ff68" strokeWidth={2} strokeDasharray="6 5"
                        vectorEffect="non-scaling-stroke"
                    />
                )}
                {problem.variables.map((variable) => {
                    const assigned = assignment[variable.id];
                    const domain = domains[variable.id] ?? variable.domain;
                    const selected = selectedIds.has(variable.id);
                    const isFocus = step?.focusVariableId === variable.id;
                    const wipedOut = domain.length === 0;
                    return (
                        <g
                            key={variable.id}
                            data-csp-node={variable.id}
                            className="cursor-pointer"
                            role="button"
                            aria-label={`Variable ${variable.label}, domain ${domain.join(', ') || 'empty'}${assigned ? `, assigned ${assigned}` : ''}`}
                        >
                            {selected && (
                                <circle
                                    cx={variable.x} cy={variable.y} r={NODE_RADIUS + 7}
                                    fill="none" stroke="#6ee7d8" strokeWidth={2}
                                    vectorEffect="non-scaling-stroke"
                                />
                            )}
                            <circle
                                cx={variable.x} cy={variable.y} r={NODE_RADIUS}
                                fill={assigned ? valueColour(assigned) : '#171918'}
                                stroke={wipedOut ? '#ff7a6b' : isFocus ? '#c4ff68' : '#555a53'}
                                strokeWidth={isFocus || wipedOut ? 3 : 1.6}
                                vectorEffect="non-scaling-stroke"
                            />
                            <text
                                x={variable.x} y={variable.y - 2}
                                textAnchor="middle"
                                fontSize={variable.label.length > 3 ? 13 : 16}
                                fontWeight={700}
                                fill={assigned ? '#080909' : '#f2f3ee'}
                                fontFamily="Sora, sans-serif"
                            >
                                {variable.label}
                            </text>
                            <text
                                x={variable.x} y={variable.y + 15}
                                textAnchor="middle"
                                fontSize={12}
                                fill={assigned ? '#080909' : '#c4ff68'}
                                fontFamily="JetBrains Mono, monospace"
                            >
                                {assigned ?? ''}
                            </text>
                            <text
                                x={variable.x} y={variable.y + NODE_RADIUS + 20}
                                textAnchor="middle"
                                fontSize={13}
                                fill={wipedOut ? '#ff7a6b' : '#bcb9b1'}
                                fontFamily="JetBrains Mono, monospace"
                                style={{ paintOrder: 'stroke', stroke: '#090c0a', strokeWidth: 4 }}
                            >
                                {wipedOut ? '∅ wiped out' : `{${domain.join(', ')}}`}
                            </text>
                            {variable.domain
                                .filter((value) => prunedKeys.has(`${variable.id}:${value}`))
                                .map((value) => (
                                    <text
                                        key={value}
                                        x={variable.x} y={variable.y - NODE_RADIUS - 12}
                                        textAnchor="middle"
                                        fontSize={13}
                                        fill="#ff7a6b"
                                        fontFamily="JetBrains Mono, monospace"
                                        style={{ paintOrder: 'stroke', stroke: '#090c0a', strokeWidth: 4 }}
                                    >
                                        −{value}
                                    </text>
                                ))}
                        </g>
                    );
                })}
                {marquee && <MarqueeRect rect={marquee} />}
            </svg>

            {boardSize && (
                <QueensBoard problem={problem} step={step} size={boardSize} />
            )}

            <CanvasLegend text="Node = variable · value under the label = assignment · {…} = remaining domain · edge = constraint (≠ different, dashed = no queen attack). Drag to move, scroll to zoom, V select, H pan." />
            <CanvasControls
                zoom={zoom}
                onZoomStep={zoomStep}
                onFit={() => fit()}
                onCenter={() => center()}
                showTools={false}
            />
        </div>
    );
}

/** Chessboard mirror for N-Queens: queens from the assignment, dots for domain rows. */
function QueensBoard({
    problem,
    step,
    size,
}: {
    problem: CspProblem;
    step: CspStep | null;
    size: number;
}) {
    const assignment = step?.assignment ?? {};
    const domains = step?.domains ?? {};
    const cell = size > 4 ? 30 : 40;
    return (
        <figure
            aria-label={`${size} by ${size} queens board`}
            className="tf-float absolute bottom-14 right-3 z-20 p-2.5 max-sm:hidden"
        >
            <div
                className="grid"
                style={{ gridTemplateColumns: `repeat(${size}, ${cell}px)` }}
            >
                {Array.from({ length: size }, (_, rowIndex) =>
                    Array.from({ length: size }, (_, columnIndex) => {
                        const variable = problem.variables[columnIndex];
                        const row = String(rowIndex + 1);
                        const hasQueen = variable && assignment[variable.id] === row;
                        const inDomain = variable
                            ? (domains[variable.id] ?? variable.domain).includes(row)
                            : false;
                        const dark = (rowIndex + columnIndex) % 2 === 1;
                        return (
                            <span
                                key={`${rowIndex}-${columnIndex}`}
                                className="flex items-center justify-center font-mono"
                                style={{
                                    width: cell,
                                    height: cell,
                                    fontSize: cell * 0.55,
                                    background: dark ? '#1d241e' : '#11150f',
                                    color: hasQueen ? '#c4ff68' : '#3f4a3d',
                                }}
                            >
                                {hasQueen ? '♛' : inDomain ? '·' : ''}
                            </span>
                        );
                    }))}
            </div>
            <figcaption className="mt-1.5 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-text-muted">
                {size}-queens board
            </figcaption>
        </figure>
    );
}
