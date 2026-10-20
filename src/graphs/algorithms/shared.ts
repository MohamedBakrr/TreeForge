/**
 * Shared primitives for graph search algorithms.
 *
 * Every algorithm runs on a `RunContext` built once from the immutable input
 * model, so adjacency ordering and label lookups are consistent across the
 * whole run and across tests.
 *
 * The weighted algorithms (UCS, Dijkstra, A*) additionally share:
 * - `MinHeap`: a binary min-heap with deterministic FIFO tie-breaking
 *   (equal priorities pop in insertion order — the documented tie policy).
 * - `popFrontier`: lazy deletion — stale and duplicate entries are discarded
 *   as explicit `node-skipped` events instead of using decrease-key.
 * - `relax` / `expandNeighbors`: one relaxation primitive so the three
 *   algorithms differ ONLY in priority (g vs f = g + h) and goal handling.
 */

import { AdjacencyMap, buildAdjacency } from '../core/model';
import {
    AlgorithmEvent,
    GraphEdgeId,
    GraphModel,
    GraphNode,
    GraphNodeId,
    SearchResult,
} from '../core/types';
import { EventLog } from '../trace/events';

export interface RunContext {
    model: GraphModel;
    adjacency: AdjacencyMap;
    nodeById: Map<GraphNodeId, GraphNode>;
    /** Human-readable label for messages; falls back to the raw id. */
    labelOf: (nodeId: GraphNodeId) => string;
}

export function createRunContext(model: GraphModel): RunContext {
    const nodeById = new Map(model.nodes.map((node) => [node.id, node]));
    return {
        model,
        adjacency: buildAdjacency(model),
        nodeById,
        labelOf: (nodeId) => nodeById.get(nodeId)?.label ?? nodeId,
    };
}

/**
 * Walks the predecessor chain from the goal back to the start.
 * Guards against malformed chains instead of looping forever.
 */
export function reconstructPath(
    predecessors: Map<GraphNodeId, GraphNodeId | null>,
    goalId: GraphNodeId
): GraphNodeId[] {
    const path: GraphNodeId[] = [];
    const seen = new Set<GraphNodeId>();
    let current: GraphNodeId | null = goalId;

    while (current !== null && !seen.has(current)) {
        seen.add(current);
        path.push(current);
        current = predecessors.get(current) ?? null;
    }

    return path.reverse();
}

// ---------------------------------------------------------------------------
// Binary min-heap
// ---------------------------------------------------------------------------

interface HeapEntry<T> {
    priority: number;
    /** Insertion sequence — makes equal-priority pops FIFO (deterministic). */
    seq: number;
    value: T;
}

function entryBefore(a: HeapEntry<unknown>, b: HeapEntry<unknown>): boolean {
    return a.priority < b.priority || (a.priority === b.priority && a.seq < b.seq);
}

function swap<T>(list: T[], i: number, j: number): void {
    const temp = list[i];
    list[i] = list[j];
    list[j] = temp;
}

export class MinHeap<T> {
    private readonly entries: HeapEntry<T>[] = [];
    private nextSeq = 0;

    get size(): number {
        return this.entries.length;
    }

    isEmpty(): boolean {
        return this.entries.length === 0;
    }

    push(value: T, priority: number): void {
        this.entries.push({ priority, seq: this.nextSeq, value });
        this.nextSeq += 1;
        this.siftUp(this.entries.length - 1);
    }

    pop(): { value: T; priority: number } | undefined {
        if (this.entries.length === 0) return undefined;
        const top = this.entries[0];
        const last = this.entries.pop()!;
        if (this.entries.length > 0) {
            this.entries[0] = last;
            this.siftDown(0);
        }
        return { value: top.value, priority: top.priority };
    }

    private siftUp(start: number): void {
        let child = start;
        while (child > 0) {
            const parent = (child - 1) >> 1;
            if (!entryBefore(this.entries[child], this.entries[parent])) break;
            swap(this.entries, child, parent);
            child = parent;
        }
    }

    private siftDown(start: number): void {
        let parent = start;
        const length = this.entries.length;
        for (;;) {
            const left = parent * 2 + 1;
            if (left >= length) break;
            const right = left + 1;
            let smallest = left;
            if (right < length && entryBefore(this.entries[right], this.entries[left])) {
                smallest = right;
            }
            if (!entryBefore(this.entries[smallest], this.entries[parent])) break;
            swap(this.entries, parent, smallest);
            parent = smallest;
        }
    }
}

// ---------------------------------------------------------------------------
// Frontier operations (lazy deletion)
// ---------------------------------------------------------------------------

export interface FrontierItem {
    nodeId: GraphNodeId;
    g: number;
    h: number | null;
    f: number | null;
}

/**
 * Pops the next *valid* frontier entry, emitting an event for every discarded
 * entry: `stale-entry` when a better g already superseded it (lazy deletion),
 * `closed` when the node was finalized in the meantime (duplicate entries).
 * Returns null when the frontier is empty.
 */
export function popFrontier(
    heap: MinHeap<FrontierItem>,
    input: { log: EventLog; context: RunContext; g: Map<GraphNodeId, number>; closed: Set<GraphNodeId> }
): FrontierItem | null {
    while (!heap.isEmpty()) {
        const item = heap.pop()!.value;
        const best = input.g.get(item.nodeId);

        if (best !== undefined && item.g > best) {
            input.log.push({
                type: 'node-skipped',
                nodeId: item.nodeId,
                viaEdgeId: null,
                reason: 'stale-entry',
                message: `Discard stale entry for ${input.context.labelOf(item.nodeId)} (stored g = ${item.g}, superseded by g = ${best}).`,
            });
            continue;
        }

        if (input.closed.has(item.nodeId)) {
            input.log.push({
                type: 'node-skipped',
                nodeId: item.nodeId,
                viaEdgeId: null,
                reason: 'closed',
                message: `${input.context.labelOf(item.nodeId)} was already finalized — discarding the duplicate entry.`,
            });
            continue;
        }

        return item;
    }

    return null;
}

// ---------------------------------------------------------------------------
// Relaxation
// ---------------------------------------------------------------------------

export type RelaxOutcome = 'improved' | 'reopened' | 'no-improvement' | 'already-finalized';

export interface RelaxInput {
    log: EventLog;
    context: RunContext;
    edgeId: GraphEdgeId;
    fromId: GraphNodeId;
    toId: GraphNodeId;
    weight: number;
    g: Map<GraphNodeId, number>;
    predecessors: Map<GraphNodeId, GraphNodeId | null>;
    depths: Map<GraphNodeId, number>;
    closed: Set<GraphNodeId>;
    /** Priority components for the tentative state (null when no heuristic). */
    h: number | null;
    f: number | null;
}

/**
 * One relaxation of `fromId --weight--> toId`.
 *
 * On improvement: updates g/predecessor/depth, then emits `edge-relaxed`
 * followed by `node-discovered` (a NEW occurrence — even for a re-discovery,
 * the search tree mirrors every successful discovery) and, when the node had
 * already been finalized, `node-reopened` as well. Reopening is impossible
 * for consistent inputs with non-negative weights, but it is the correct
 * behavior when an inconsistent A* heuristic causes it — so relax always
 * reopens rather than silently dropping the better path.
 *
 * On non-improvement: emits a single `node-skipped` with the honest reason.
 */
export function relax(input: RelaxInput): RelaxOutcome {
    const { log, context, edgeId, fromId, toId, weight, g, predecessors, depths, closed } = input;
    const fromLabel = context.labelOf(fromId);
    const toLabel = context.labelOf(toId);
    const tentative = (g.get(fromId) ?? Number.POSITIVE_INFINITY) + weight;
    const existing = g.get(toId);

    if (existing !== undefined && tentative >= existing) {
        if (closed.has(toId)) {
            log.push({
                type: 'node-skipped',
                nodeId: toId,
                viaEdgeId: edgeId,
                reason: 'closed',
                message: `${toLabel} is already finalized at cost ${existing}; this route costs ${tentative} — no improvement.`,
            });
            return 'already-finalized';
        }
        log.push({
            type: 'node-skipped',
            nodeId: toId,
            viaEdgeId: edgeId,
            reason: 'better-in-frontier',
            message: `${toLabel} already has an entry with g = ${existing} ≤ ${tentative} — keeping the better entry.`,
        });
        return 'no-improvement';
    }

    const previousG = existing ?? null;
    const wasClosed = closed.has(toId);
    const depth = (depths.get(fromId) ?? 0) + 1;
    g.set(toId, tentative);
    predecessors.set(toId, fromId);
    depths.set(toId, depth);

    log.push({
        type: 'edge-relaxed',
        edgeId,
        fromId,
        toId,
        weight,
        previousG,
        newG: tentative,
        message: previousG === null
            ? `Relax ${fromLabel} → ${toLabel}: first route reaches ${toLabel} with g = ${tentative}.`
            : `Relax ${fromLabel} → ${toLabel}: g(${toLabel}) ${previousG} → ${tentative}.`,
    });

    log.push({
        type: 'node-discovered',
        nodeId: toId,
        viaEdgeId: edgeId,
        depth,
        g: tentative,
        h: input.h,
        f: input.f,
        message: previousG === null
            ? `Discover ${toLabel} via ${fromLabel} (g = ${tentative}).`
            : `Re-discover ${toLabel} via ${fromLabel} with improved g = ${tentative}.`,
    });

    if (wasClosed) {
        closed.delete(toId);
        log.push({
            type: 'node-reopened',
            nodeId: toId,
            g: tentative,
            message: `${toLabel} was finalized at ${previousG}, but g = ${tentative} is cheaper — reopening it (possible with an inconsistent heuristic).`,
        });
        return 'reopened';
    }

    return 'improved';
}

// ---------------------------------------------------------------------------
// Neighbor expansion
// ---------------------------------------------------------------------------

export interface ExpandInput {
    context: RunContext;
    log: EventLog;
    g: Map<GraphNodeId, number>;
    predecessors: Map<GraphNodeId, GraphNodeId | null>;
    depths: Map<GraphNodeId, number>;
    closed: Set<GraphNodeId>;
    heap: MinHeap<FrontierItem>;
    /** Per-node heuristic; null when the algorithm uses no heuristic. */
    hOf: (nodeId: GraphNodeId) => number | null;
}

/**
 * Examines every outgoing edge of `nodeId` in the documented neighbor order,
 * relaxing each and pushing improvements onto the frontier. The heap priority
 * is f = g + h when a heuristic is present, plain g otherwise — this single
 * line is the ONLY difference between UCS, Dijkstra, and A* expansion.
 */
export function expandNeighbors(nodeId: GraphNodeId, input: ExpandInput): void {
    const { context, log, g, predecessors, depths, closed, heap, hOf } = input;
    const neighbors = context.adjacency.get(nodeId) ?? [];

    for (const neighbor of neighbors) {
        const toId = neighbor.targetId;
        log.push({
            type: 'edge-examined',
            edgeId: neighbor.edgeId,
            fromId: nodeId,
            toId,
            weight: neighbor.weight,
            message: `Examine edge ${context.labelOf(nodeId)} → ${context.labelOf(toId)}.`,
        });

        const h = hOf(toId);
        const tentative = (g.get(nodeId) ?? Number.POSITIVE_INFINITY) + neighbor.weight;
        const f = h === null ? null : tentative + h;

        const outcome = relax({
            log,
            context,
            edgeId: neighbor.edgeId,
            fromId: nodeId,
            toId,
            weight: neighbor.weight,
            g,
            predecessors,
            depths,
            closed,
            h,
            f,
        });

        if (outcome === 'improved' || outcome === 'reopened') {
            heap.push({ nodeId: toId, g: tentative, h, f }, f ?? tentative);
            log.push({
                type: 'frontier-pushed',
                nodeId: toId,
                g: tentative,
                h,
                f,
                frontierSize: heap.size,
                message: f === null
                    ? `Add ${context.labelOf(toId)} to the frontier with cost g = ${tentative}.`
                    : `Add ${context.labelOf(toId)} to the frontier with f = ${f} (g ${tentative} + h ${h}).`,
            });
        }
    }
}

/** Convenience type shared by the weighted algorithm entry points. */
export type WeightedRun = { events: AlgorithmEvent[]; result: SearchResult; warnings?: string[] };
