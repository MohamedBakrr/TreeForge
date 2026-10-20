/**
 * Depth-First Search with an explicit stack (iterative — no recursion limits,
 * and push/pop are visible as first-class events).
 *
 * Documented policy:
 * - Neighbor order: adjacency sorted by target creation order (see buildAdjacency).
 * - Nodes are marked discovered when *pushed*, so each node enters the stack
 *   at most once and cycles terminate naturally.
 * - The goal is tested when a node is *popped* (expanded), matching the
 *   frontier semantics of the other algorithms.
 * - DFS does NOT guarantee a shortest path; the returned goal path follows
 *   DFS's expansion history and is labeled as such in the UI.
 */

import { EventLog } from '../trace/events';
import {
    AlgorithmEvent,
    FailureResult,
    GraphModel,
    GraphNodeId,
    SearchResult,
    TraversalResult,
} from '../core/types';
import { createRunContext, reconstructPath, RunContext } from './shared';

interface StackEntry {
    nodeId: GraphNodeId;
    viaEdgeId: string | null;
    depth: number;
}

export function runDfs(
    model: GraphModel,
    startId: GraphNodeId,
    goalId: GraphNodeId | null
): { events: AlgorithmEvent[]; result: SearchResult } {
    const context = createRunContext(model);
    const log = new EventLog();

    log.push({ type: 'run-started', algorithm: 'dfs', message: `Depth-first search starting at ${context.labelOf(startId)}.` });

    const discovered = new Set<GraphNodeId>([startId]);
    const closed = new Set<GraphNodeId>();
    const predecessors = new Map<GraphNodeId, GraphNodeId | null>([[startId, null]]);
    const traversal: GraphNodeId[] = [];
    const stack: StackEntry[] = [{ nodeId: startId, viaEdgeId: null, depth: 0 }];

    log.push({ type: 'node-discovered', nodeId: startId, viaEdgeId: null, depth: 0, message: `${context.labelOf(startId)} is the start node.` });
    log.push({ type: 'frontier-pushed', nodeId: startId, g: 0, h: null, f: null, frontierSize: 1, message: `Push ${context.labelOf(startId)} onto the stack.` });

    const outcome = explore(context, log, {
        stack,
        discovered,
        closed,
        predecessors,
        traversal,
        goalId,
    });

    return { events: log.all(), result: outcome.result };
}

interface DfsState {
    stack: StackEntry[];
    discovered: Set<GraphNodeId>;
    closed: Set<GraphNodeId>;
    predecessors: Map<GraphNodeId, GraphNodeId | null>;
    traversal: GraphNodeId[];
    goalId: GraphNodeId | null;
}

function explore(context: RunContext, log: EventLog, state: DfsState): { result: SearchResult } {
    const { stack, discovered, closed, predecessors, traversal, goalId } = state;

    while (stack.length > 0) {
        // Top of stack = most recent branch (LIFO).
        const entry = stack.pop()!;
        const label = context.labelOf(entry.nodeId);
        log.push({
            type: 'frontier-popped',
            nodeId: entry.nodeId,
            g: entry.depth,
            h: null,
            f: null,
            frontierSize: stack.length,
            message: `Pop ${label} from the stack (depth ${entry.depth}).`,
        });

        closed.add(entry.nodeId);
        traversal.push(entry.nodeId);

        if (goalId !== null && entry.nodeId === goalId) {
            const path = reconstructPath(predecessors, entry.nodeId);
            log.push({ type: 'goal-reached', nodeId: entry.nodeId, cost: entry.depth, message: `Goal ${label} reached after ${entry.depth} edge${entry.depth === 1 ? '' : 's'}.` });
            log.push({ type: 'path-reconstructed', path, cost: entry.depth, message: `DFS path: ${path.map((id) => context.labelOf(id)).join(' → ')} (not necessarily the shortest path).` });
            log.push({ type: 'run-completed', outcome: 'goal-found', message: 'Search complete: goal found.' });
            return { result: { kind: 'path', path, cost: entry.depth, costMetric: 'edges' } };
        }

        // Push neighbors in reverse so the smallest-order neighbor pops first.
        const neighbors = context.adjacency.get(entry.nodeId) ?? [];
        for (let index = neighbors.length - 1; index >= 0; index -= 1) {
            const neighbor = neighbors[index];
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
                log.push({ type: 'node-skipped', nodeId: neighbor.targetId, viaEdgeId: neighbor.edgeId, reason: 'closed', message: `${targetLabel} was already expanded — skipping to keep the search finite.` });
            } else if (discovered.has(neighbor.targetId)) {
                log.push({ type: 'node-skipped', nodeId: neighbor.targetId, viaEdgeId: neighbor.edgeId, reason: 'already-pending', message: `${targetLabel} is already on the stack — skipping.` });
            } else {
                discovered.add(neighbor.targetId);
                predecessors.set(neighbor.targetId, entry.nodeId);
                log.push({ type: 'node-discovered', nodeId: neighbor.targetId, viaEdgeId: neighbor.edgeId, depth: entry.depth + 1, message: `Discover ${targetLabel} via ${label}.` });
                log.push({ type: 'frontier-pushed', nodeId: neighbor.targetId, g: entry.depth + 1, h: null, f: null, frontierSize: stack.length + 1, message: `Push ${targetLabel} onto the stack.` });
                stack.push({ nodeId: neighbor.targetId, viaEdgeId: neighbor.edgeId, depth: entry.depth + 1 });
            }
        }
    }

    if (goalId !== null) {
        log.push({
            type: 'run-completed',
            outcome: 'exhausted',
            message: `Stack empty — no path to ${context.labelOf(goalId)} exists from the start node.`,
        });
        const result: FailureResult = { kind: 'failure', reason: 'no-path', explored: [...traversal] };
        return { result };
    }

    const result: TraversalResult = { kind: 'traversal', order: [...traversal] };
    log.push({
        type: 'run-completed',
        outcome: 'traversal-complete',
        message: `Depth-first traversal complete: [${traversal.map((id) => context.labelOf(id)).join(', ')}].`,
    });
    return { result };
}
