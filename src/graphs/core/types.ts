/**
 * Core data model for graphs and game trees.
 *
 * Design rules (see the TreeForge implementation plan):
 * - This module is pure data. No React, no rendering, no algorithm logic.
 * - Determinism is a hard requirement: node `order` (creation index) and the
 *   array order of `childrenIds` are the canonical tie-breaking authorities.
 * - Graph edges carry weights; game-tree edges never do. Leaf numbers in a
 *   game tree are *utilities*, not costs, and the two must never be mixed.
 */

export type GraphNodeId = string;
export type GraphEdgeId = string;
export type GameNodeId = string;

export type GraphDirection = 'undirected' | 'directed';

export interface GraphNode {
    id: GraphNodeId;
    /** Unique display label ("A", "B", …). Unique because explanations quote labels. */
    label: string;
    /** Stable creation index. Neighbor ordering and tie-breaks use this, never Map iteration. */
    order: number;
    /** Canvas position. Graphs have no automatic layout, so position is model data. */
    x: number;
    y: number;
    /** Optional heuristic value h(n), used by A*. */
    heuristic?: number;
    /**
     * Optional user-entered g(n) for the node itself (e.g. copied from a
     * textbook table). Display/comparison only: UCS, Dijkstra and A* always
     * compute their own g from the start node and the edge weights, so this
     * value never seeds or overrides a run.
     */
    gValue?: number;
}

export interface GraphEdge {
    id: GraphEdgeId;
    source: GraphNodeId;
    target: GraphNodeId;
    /** Must be finite. Algorithms that require non-negative weights validate that separately. */
    weight: number;
}

export interface GraphModel {
    /** Kept sorted by `order` at all times. */
    nodes: GraphNode[];
    edges: GraphEdge[];
    direction: GraphDirection;
    /** Monotonic counter for node creation order; never reused after deletions. */
    nextOrder: number;
}

export type Player = 'max' | 'min';

export interface GameTreeNode {
    id: GameNodeId;
    /** Unique display label. */
    label: string;
    /** Which player evaluates this node. Levels should alternate; violations are flagged, not rejected. */
    player: Player;
    /** Present exactly on leaves. Internal nodes carrying a utility are rejected as ambiguous. */
    utility?: number;
    /** Child order is array order (left-to-right) and is the documented tie-breaking policy. */
    childrenIds: GameNodeId[];
    parentId: GameNodeId | null;
}

export interface GameTreeModel {
    /** Pre-order node list; `childrenIds` order defines left-to-right child order. */
    nodes: GameTreeNode[];
    rootId: GameNodeId;
}

export type SearchAlgorithmId = 'dfs' | 'bfs' | 'ucs' | 'dijkstra' | 'astar';
export type GameAlgorithmId = 'minimax' | 'alpha-beta';
export type AlgorithmId = SearchAlgorithmId | GameAlgorithmId;

export interface SearchConfig {
    algorithm: AlgorithmId;
    startId: GraphNodeId | null;
    goalId: GraphNodeId | null;
}

/**
 * Per-algorithm input requirements. Consumed by validation and by the UI to
 * explain *why* a control is required.
 */
export const ALGORITHM_REQUIREMENTS: Record<SearchAlgorithmId, {
    needsGoal: boolean;
    needsNonNegativeWeights: boolean;
    needsHeuristics: boolean;
}> = {
    dfs: { needsGoal: false, needsNonNegativeWeights: false, needsHeuristics: false },
    bfs: { needsGoal: false, needsNonNegativeWeights: false, needsHeuristics: false },
    ucs: { needsGoal: true, needsNonNegativeWeights: true, needsHeuristics: false },
    dijkstra: { needsGoal: false, needsNonNegativeWeights: true, needsHeuristics: false },
    astar: { needsGoal: true, needsNonNegativeWeights: true, needsHeuristics: true },
};

export function isSearchAlgorithm(algorithm: AlgorithmId): algorithm is SearchAlgorithmId {
    return algorithm === 'dfs' || algorithm === 'bfs' || algorithm === 'ucs' ||
        algorithm === 'dijkstra' || algorithm === 'astar';
}

/** Path cost measured in edge count (BFS, DFS). Distinct from summed edge weights on purpose. */
export type CostMetric = 'edges' | 'weights';

export interface PathResult {
    kind: 'path';
    path: GraphNodeId[];
    cost: number;
    costMetric: CostMetric;
}

export interface TraversalResult {
    kind: 'traversal';
    order: GraphNodeId[];
}

export interface DistancesResult {
    kind: 'distances';
    /** Number.POSITIVE_INFINITY for unreachable vertices. */
    distances: Map<GraphNodeId, number>;
    predecessors: Map<GraphNodeId, GraphNodeId | null>;
}

export interface FailureResult {
    kind: 'failure';
    reason: 'no-path';
    /** Nodes expanded before the frontier was exhausted. */
    explored: GraphNodeId[];
}

export type SearchResult = PathResult | TraversalResult | DistancesResult | FailureResult;

export interface SearchRun {
    events: AlgorithmEvent[];
    result: SearchResult;
    /** Non-blocking advisories (e.g. A* heuristic quality). Absent when empty. */
    warnings?: string[];
}

export interface GameResult {
    kind: 'game';
    /** Minimax value of the root under perfect alternating play. */
    rootValue: number;
    /** Root-to-leaf line of the chosen move; value ties resolve to the leftmost child. */
    bestPath: GameNodeId[];
    /** Leaves evaluated. */
    evaluatedLeaves: number;
    /** Children skipped by pruning; always 0 for plain minimax. */
    prunedBranches: number;
}

export interface GameRun {
    events: AlgorithmEvent[];
    result: GameResult;
    /** Non-blocking advisories (e.g. non-alternating player levels). Absent when empty. */
    warnings?: string[];
}

// ---------------------------------------------------------------------------
// Execution events
// ---------------------------------------------------------------------------

export type SkipReason = 'closed' | 'already-pending' | 'better-in-frontier' | 'stale-entry';

export type RunOutcome =
    | 'goal-found'
    | 'exhausted'
    | 'traversal-complete'
    | 'distances-complete'
    | 'decision-made';

/**
 * A single step of a deterministic algorithm execution.
 *
 * Every event carries a human-readable `message` for the explanation panel and
 * typed payload fields for tests and visualization. The event stream is the
 * single source of truth for playback, explanations, and both canvases.
 */
export type AlgorithmEvent =
    | { type: 'run-started'; algorithm: AlgorithmId; message: string }
    | { type: 'node-discovered'; nodeId: GraphNodeId; viaEdgeId: GraphEdgeId | null; depth: number; g?: number; h?: number | null; f?: number | null; message: string }
    | { type: 'frontier-pushed'; nodeId: GraphNodeId; g: number; h: number | null; f: number | null; frontierSize: number; message: string }
    | { type: 'frontier-popped'; nodeId: GraphNodeId; g: number; h: number | null; f: number | null; frontierSize: number; message: string }
    | { type: 'edge-examined'; edgeId: GraphEdgeId; fromId: GraphNodeId; toId: GraphNodeId; weight: number; message: string }
    | { type: 'edge-relaxed'; edgeId: GraphEdgeId; fromId: GraphNodeId; toId: GraphNodeId; weight: number; previousG: number | null; newG: number; message: string }
    | { type: 'node-skipped'; nodeId: GraphNodeId; viaEdgeId: GraphEdgeId | null; reason: SkipReason; message: string }
    | { type: 'node-finalized'; nodeId: GraphNodeId; distance: number; message: string }
    | { type: 'node-reopened'; nodeId: GraphNodeId; g: number; message: string }
    | { type: 'goal-reached'; nodeId: GraphNodeId; cost: number; message: string }
    | { type: 'path-reconstructed'; path: GraphNodeId[]; cost: number; message: string }
    | { type: 'run-completed'; outcome: RunOutcome; message: string }
    | { type: 'game-node-expanded'; nodeId: GameNodeId; player: Player; depth: number; message: string }
    | { type: 'leaf-evaluated'; nodeId: GameNodeId; utility: number; message: string }
    | { type: 'value-propagated'; nodeId: GameNodeId; player: Player; value: number; message: string }
    | { type: 'alpha-updated'; nodeId: GameNodeId; alpha: number; message: string }
    | { type: 'beta-updated'; nodeId: GameNodeId; beta: number; message: string }
    | { type: 'branch-pruned'; parentId: GameNodeId; prunedChildIds: GameNodeId[]; alpha: number; beta: number; message: string }
    | { type: 'move-selected'; path: GameNodeId[]; value: number; message: string };
