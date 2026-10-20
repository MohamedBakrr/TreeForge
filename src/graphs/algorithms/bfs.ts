/**
 * Breadth-First Search with an explicit queue.
 *
 * Documented policy:
 * - Neighbor order: adjacency sorted by target creation order (see buildAdjacency).
 * - Nodes are marked discovered when *enqueued*, so each node enters the queue
 *   at most once; the first discovery defines the BFS parent, which guarantees
 *   a minimum-edge-count path when one exists.
 * - The distance BFS minimizes is the NUMBER OF EDGES, not summed weights —
 *   on a weighted graph the UI must not present the result as least-cost.
 * - The goal is tested when a node is *dequeued* (expanded).
 */

import { EventLog } from '../trace/events';
import {
    AlgorithmEvent,
    GraphModel,
    GraphNodeId,
    SearchResult,
} from '../core/types';
import { createRunContext, reconstructPath, RunContext } from './shared';

interface QueueEntry {
    nodeId: GraphNodeId;
    viaEdgeId: string | null;
    depth: number;
}

interface BfsState {
    queue: QueueEntry[];
    head: number;
    discovered: Set<GraphNodeId>;
    closed: Set<GraphNodeId>;
    predecessors: Map<GraphNodeId, GraphNodeId | null>;
    traversal: GraphNodeId[];
    goalId: GraphNodeId | null;
}

export function runBfs(
    model: GraphModel,
    startId: GraphNodeId,
    goalId: GraphNodeId | null
): { events: AlgorithmEvent[]; result: SearchResult } {
    const context = createRunContext(model);
    const log = new EventLog();

    log.push({ type: 'run-started', algorithm: 'bfs', message: `Breadth-first search starting at ${context.labelOf(startId)}.` });

    const state: BfsState = {
        queue: [{ nodeId: startId, viaEdgeId: null, depth: 0 }],
        head: 0,
        discovered: new Set([startId]),
        closed: new Set(),
        predecessors: new Map([[startId, null]]),
        traversal: [],
        goalId,
    };

    log.push({ type: 'node-discovered', nodeId: startId, viaEdgeId: null, depth: 0, message: `${context.labelOf(startId)} is the start node.` });
    log.push({ type: 'frontier-pushed', nodeId: startId, g: 0, h: null, f: null, frontierSize: 1, message: `Enqueue ${context.labelOf(startId)}.` });

    explore(context, log, state);

    return { events: log.all(), result: buildResult(state) };
}

function explore(context: RunContext, log: EventLog, state: BfsState): void {
    const { queue, discovered, closed, predecessors, traversal, goalId } = state;

    while (state.head < queue.length) {
        const entry = queue[state.head];
        state.head += 1;
        const label = context.labelOf(entry.nodeId);
        const frontierSize = queue.length - state.head;

        log.push({
            type: 'frontier-popped',
            nodeId: entry.nodeId,
            g: entry.depth,
            h: null,
            f: null,
            frontierSize,
            message: `Dequeue ${label} (level ${entry.depth}); ${frontierSize} node${frontierSize === 1 ? '' : 's'} still queued.`,
        });

        closed.add(entry.nodeId);
        traversal.push(entry.nodeId);

        if (goalId !== null && entry.nodeId === goalId) {
            const path = reconstructPath(predecessors, entry.nodeId);
            log.push({ type: 'goal-reached', nodeId: entry.nodeId, cost: entry.depth, message: `Goal ${label} reached at level ${entry.depth}.` });
            log.push({ type: 'path-reconstructed', path, cost: entry.depth, message: `BFS path: ${path.map((id) => context.labelOf(id)).join(' → ')} — minimum edge count (${entry.depth}).` });
            log.push({ type: 'run-completed', outcome: 'goal-found', message: 'Search complete: goal found.' });
            return;
        }

        for (const neighbor of context.adjacency.get(entry.nodeId) ?? []) {
            const targetLabel = context.labelOf(neighbor.targetId);
            log.push({
                type: 'edge-examined',
                edgeId: neighbor.edgeId,
                fromId: entry.nodeId,
                toId: neighbor.targetId,
                weight: neighbor.weight,
                message: `Examine edge ${label} → ${targetLabel}.`,
            });

            if (closed.has(neighbor.targetId)) {
                log.push({ type: 'node-skipped', nodeId: neighbor.targetId, viaEdgeId: neighbor.edgeId, reason: 'closed', message: `${targetLabel} was already expanded — skipping.` });
            } else if (discovered.has(neighbor.targetId)) {
                log.push({ type: 'node-skipped', nodeId: neighbor.targetId, viaEdgeId: neighbor.edgeId, reason: 'already-pending', message: `${targetLabel} is already queued — its first discovery defines the shortest edge-count route.` });
            } else {
                discovered.add(neighbor.targetId);
                predecessors.set(neighbor.targetId, entry.nodeId);
                log.push({ type: 'node-discovered', nodeId: neighbor.targetId, viaEdgeId: neighbor.edgeId, depth: entry.depth + 1, message: `Discover ${targetLabel} via ${label} at level ${entry.depth + 1}.` });
                log.push({ type: 'frontier-pushed', nodeId: neighbor.targetId, g: entry.depth + 1, h: null, f: null, frontierSize: queue.length - state.head + 1, message: `Enqueue ${targetLabel}.` });
                queue.push({ nodeId: neighbor.targetId, viaEdgeId: neighbor.edgeId, depth: entry.depth + 1 });
            }
        }
    }

    log.push({
        type: 'run-completed',
        outcome: 'exhausted',
        message: goalId !== null
            ? `Queue emptied — no path to ${context.labelOf(goalId)} is reachable from the start node.`
            : 'Queue emptied — every reachable node has been visited.',
    });
}

function buildResult(state: BfsState): SearchResult {
    if (state.goalId !== null) {
        if (!state.traversal.includes(state.goalId)) {
            return { kind: 'failure', reason: 'no-path', explored: [...state.traversal] };
        }
        const path = reconstructPath(state.predecessors, state.goalId);
        const cost = path.length - 1;
        return { kind: 'path', path, cost, costMetric: 'edges' };
    }
    return { kind: 'traversal', order: [...state.traversal] };
}
