/**
 * Playback: folding an immutable event list into a visualization state.
 *
 * Design rules:
 * - Algorithms execute ONCE, to completion, emitting one deterministic event
 *   list. Playback never re-runs anything — it is a pure fold over that list.
 * - A `PlaybackTimeline` memoizes the folded state per index, so stepping
 *   forward is an incremental fold of a single event and stepping backward or
 *   jumping is an O(1) array lookup. Repeated `at(i)` calls return the SAME
 *   state object (identity-stable for React memoization).
 * - States are immutable: each fold step copy-on-writes only the maps it
 *   touches. Nothing here is aware of React.
 * - Index semantics: `-1` is the initial state before any event; `0..n-1` is
 *   the state AFTER applying `events[0..index]` inclusive.
 */

import {
    AlgorithmEvent,
    AlgorithmId,
    GameNodeId,
    GraphEdgeId,
    GraphNodeId,
    RunOutcome,
} from '../core/types';
import { deriveSearchTree, SearchTree } from '../search-tree';

/** Search-vertex lifecycle as visible to the visualization. */
export type PlaybackNodeStatus =
    | 'discovered' // node-discovered: known, not yet queued
    | 'frontier' // frontier-pushed: waiting to be expanded
    | 'current' // frontier-popped: being expanded right now
    | 'closed' // expansion finished (or finalized by weighted algorithms)
    | 'reopened' // node-reopened: a cheaper route arrived after finalization
    | 'goal'; // goal-reached

export type PlaybackEdgeStatus = 'examined' | 'relaxed';

/** Game-tree node lifecycle. */
export type PlaybackGameNodeStatus = 'expanded' | 'evaluated' | 'propagated' | 'pruned';

/** Last-known metrics per graph vertex; only defined fields are overwritten. */
export interface PlaybackNodeMetrics {
    depth?: number;
    g?: number;
    h?: number | null;
    f?: number | null;
    distance?: number;
}

export interface PlaybackState {
    /** Index of the applied event; -1 = initial state before run-started. */
    index: number;
    /** The event at `index` (null at the initial state). */
    current: AlgorithmEvent | null;
    algorithm: AlgorithmId | null;
    phase: 'ready' | 'running' | 'done';
    outcome: RunOutcome | null;

    // --- search side -------------------------------------------------------
    nodeStatus: ReadonlyMap<GraphNodeId, PlaybackNodeStatus>;
    nodeMetrics: ReadonlyMap<GraphNodeId, PlaybackNodeMetrics>;
    /** Frontier contents in push order (display list; duplicates removed FIFO on pop). */
    frontier: readonly GraphNodeId[];
    edgeStatus: ReadonlyMap<GraphEdgeId, PlaybackEdgeStatus>;
    goalNodeId: GraphNodeId | null;
    goalCost: number | null;
    finalPath: readonly GraphNodeId[] | null;
    finalPathCost: number | null;

    // --- game side ---------------------------------------------------------
    gameStatus: ReadonlyMap<GameNodeId, PlaybackGameNodeStatus>;
    gameValues: ReadonlyMap<GameNodeId, number>;
    gameAlpha: ReadonlyMap<GameNodeId, number>;
    gameBeta: ReadonlyMap<GameNodeId, number>;
    selectedPath: readonly GameNodeId[] | null;
    selectedValue: number | null;
}

export function createInitialPlaybackState(): PlaybackState {
    return {
        index: -1,
        current: null,
        algorithm: null,
        phase: 'ready',
        outcome: null,
        nodeStatus: new Map(),
        nodeMetrics: new Map(),
        frontier: [],
        edgeStatus: new Map(),
        goalNodeId: null,
        goalCost: null,
        finalPath: null,
        finalPathCost: null,
        gameStatus: new Map(),
        gameValues: new Map(),
        gameAlpha: new Map(),
        gameBeta: new Map(),
        selectedPath: null,
        selectedValue: null,
    };
}

function withEntry<K, V>(map: ReadonlyMap<K, V>, key: K, value: V): Map<K, V> {
    const next = new Map(map);
    next.set(key, value);
    return next;
}

/** Removes the first occurrence of `value` from a copy of the list. */
function withoutFirstOccurrence(list: readonly GraphNodeId[], value: GraphNodeId): GraphNodeId[] {
    const next = [...list];
    const index = next.indexOf(value);
    if (index >= 0) next.splice(index, 1);
    return next;
}

/**
 * Applies one event to the previous state, returning a NEW state.
 * Only the maps actually touched are copied; everything else is shared.
 */
export function applyPlaybackEvent(previous: PlaybackState, event: AlgorithmEvent, index: number): PlaybackState {
    const base: PlaybackState = { ...previous, index, current: event };

    switch (event.type) {
        case 'run-started':
            return { ...base, algorithm: event.algorithm, phase: 'running' };

        case 'node-discovered': {
            // First mention creates the 'discovered' status; a re-discovery
            // (improved g via relax) must not downgrade an existing status —
            // node-reopened / frontier-pushed follow and set it explicitly.
            const status = previous.nodeStatus.has(event.nodeId)
                ? previous.nodeStatus
                : withEntry(previous.nodeStatus, event.nodeId, 'discovered' as PlaybackNodeStatus);
            const previousMetrics = previous.nodeMetrics.get(event.nodeId) ?? {};
            const metrics: PlaybackNodeMetrics = {
                ...previousMetrics,
                depth: event.depth,
                ...(event.g !== undefined ? { g: event.g } : {}),
                ...(event.h !== undefined ? { h: event.h } : {}),
                ...(event.f !== undefined ? { f: event.f } : {}),
            };
            return { ...base, nodeStatus: status, nodeMetrics: withEntry(previous.nodeMetrics, event.nodeId, metrics) };
        }

        case 'frontier-pushed': {
            const previousMetrics = previous.nodeMetrics.get(event.nodeId) ?? {};
            const metrics: PlaybackNodeMetrics = {
                ...previousMetrics,
                g: event.g,
                h: event.h,
                f: event.f,
            };
            return {
                ...base,
                nodeStatus: withEntry(previous.nodeStatus, event.nodeId, 'frontier' as PlaybackNodeStatus),
                nodeMetrics: withEntry(previous.nodeMetrics, event.nodeId, metrics),
                frontier: [...previous.frontier, event.nodeId],
            };
        }

        case 'frontier-popped': {
            // The node that was 'current' has finished expanding: close it.
            let nodeStatus = previous.nodeStatus;
            for (const [nodeId, status] of previous.nodeStatus) {
                if (status === 'current') {
                    nodeStatus = withEntry(nodeStatus, nodeId, 'closed' as PlaybackNodeStatus);
                }
            }
            const previousMetrics = previous.nodeMetrics.get(event.nodeId) ?? {};
            const metrics: PlaybackNodeMetrics = {
                ...previousMetrics,
                g: event.g,
                h: event.h,
                f: event.f,
            };
            return {
                ...base,
                nodeStatus: withEntry(nodeStatus, event.nodeId, 'current' as PlaybackNodeStatus),
                nodeMetrics: withEntry(previous.nodeMetrics, event.nodeId, metrics),
                frontier: withoutFirstOccurrence(previous.frontier, event.nodeId),
            };
        }

        case 'edge-examined':
            // Never downgrade a relaxed edge to merely examined.
            if (previous.edgeStatus.get(event.edgeId) === 'relaxed') return base;
            return { ...base, edgeStatus: withEntry(previous.edgeStatus, event.edgeId, 'examined' as PlaybackEdgeStatus) };

        case 'edge-relaxed':
            return { ...base, edgeStatus: withEntry(previous.edgeStatus, event.edgeId, 'relaxed' as PlaybackEdgeStatus) };

        case 'node-skipped':
            // Skips are annotations: they never change a node's durable status.
            return base;

        case 'node-finalized': {
            const previousMetrics = previous.nodeMetrics.get(event.nodeId) ?? {};
            return {
                ...base,
                nodeStatus: withEntry(previous.nodeStatus, event.nodeId, 'closed' as PlaybackNodeStatus),
                nodeMetrics: withEntry(previous.nodeMetrics, event.nodeId, { ...previousMetrics, distance: event.distance }),
            };
        }

        case 'node-reopened':
            return { ...base, nodeStatus: withEntry(previous.nodeStatus, event.nodeId, 'reopened' as PlaybackNodeStatus) };

        case 'goal-reached':
            return {
                ...base,
                nodeStatus: withEntry(previous.nodeStatus, event.nodeId, 'goal' as PlaybackNodeStatus),
                goalNodeId: event.nodeId,
                goalCost: event.cost,
            };

        case 'path-reconstructed':
            return { ...base, finalPath: [...event.path], finalPathCost: event.cost };

        case 'run-completed': {
            // Whatever was mid-expansion when the run ended is now closed.
            let nodeStatus = previous.nodeStatus;
            for (const [nodeId, status] of previous.nodeStatus) {
                if (status === 'current') {
                    nodeStatus = withEntry(nodeStatus, nodeId, 'closed' as PlaybackNodeStatus);
                }
            }
            return { ...base, phase: 'done', outcome: event.outcome, nodeStatus };
        }

        case 'game-node-expanded':
            return { ...base, gameStatus: withEntry(previous.gameStatus, event.nodeId, 'expanded' as PlaybackGameNodeStatus) };

        case 'leaf-evaluated':
            return {
                ...base,
                gameStatus: withEntry(previous.gameStatus, event.nodeId, 'evaluated' as PlaybackGameNodeStatus),
                gameValues: withEntry(previous.gameValues, event.nodeId, event.utility),
            };

        case 'value-propagated':
            return {
                ...base,
                gameStatus: withEntry(previous.gameStatus, event.nodeId, 'propagated' as PlaybackGameNodeStatus),
                gameValues: withEntry(previous.gameValues, event.nodeId, event.value),
            };

        case 'alpha-updated':
            return { ...base, gameAlpha: withEntry(previous.gameAlpha, event.nodeId, event.alpha) };

        case 'beta-updated':
            return { ...base, gameBeta: withEntry(previous.gameBeta, event.nodeId, event.beta) };

        case 'branch-pruned': {
            let gameStatus = previous.gameStatus;
            for (const prunedId of event.prunedChildIds) {
                gameStatus = withEntry(gameStatus, prunedId, 'pruned' as PlaybackGameNodeStatus);
            }
            return { ...base, gameStatus };
        }

        case 'move-selected':
            return { ...base, selectedPath: [...event.path], selectedValue: event.value };

        default: {
            // Exhaustiveness guard: every event type above must be handled.
            const exhaustive: never = event;
            return exhaustive;
        }
    }
}

/**
 * Memoized playback over a fixed event list.
 *
 * `at(i)` folds lazily up to `i` and caches every intermediate state, so any
 * sequence of steps/jumps costs one fold per index overall and returns the
 * same object identity on repeat calls.
 */
export class PlaybackTimeline {
    readonly events: AlgorithmEvent[];
    private readonly states: PlaybackState[] = [];
    private readonly trees = new Map<number, SearchTree>();
    private readonly initial: PlaybackState = createInitialPlaybackState();

    constructor(events: AlgorithmEvent[]) {
        this.events = [...events];
    }

    get length(): number {
        return this.events.length;
    }

    /** State after applying `events[0..index]`; index -1 (or empty) = initial state. */
    at(index: number): PlaybackState {
        if (index < 0 || this.events.length === 0) return this.initial;
        const clamped = Math.min(index, this.events.length - 1);

        for (let i = this.states.length; i <= clamped; i += 1) {
            const previous = i === 0 ? this.initial : this.states[i - 1];
            this.states.push(applyPlaybackEvent(previous, this.events[i], i));
        }

        return this.states[clamped];
    }

    /**
     * Occurrence search tree derived from `events[0..index]` (search runs).
     * Memoized per index; game runs yield an empty tree.
     */
    treeAt(index: number): SearchTree {
        if (index < 0 || this.events.length === 0) return deriveSearchTree([]);
        const clamped = Math.min(index, this.events.length - 1);

        const cached = this.trees.get(clamped);
        if (cached) return cached;

        const tree = deriveSearchTree(this.events.slice(0, clamped + 1));
        this.trees.set(clamped, tree);
        return tree;
    }
}
