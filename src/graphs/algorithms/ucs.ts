/**
 * Uniform-Cost Search (Dijkstra with a goal stop).
 *
 * Documented policy:
 * - Frontier priority: smallest accumulated cost g; equal costs pop in
 *   insertion order (the global deterministic tie policy).
 * - The goal is tested when a node is popped (goal-on-expansion): the first
 *   time the goal has the smallest frontier cost, that cost is provably
 *   minimal, so UCS stops there.
 * - Lazy deletion: improving an entry pushes a second entry; stale ones are
 *   discarded as `node-skipped` events with reason `stale-entry`.
 * - Edge weights must be non-negative (enforced by validation, not here).
 *
 * Honest relationship: UCS and Dijkstra run the same expansion loop — this
 * module stops at the goal, `dijkstra.ts` runs to completion for every node.
 */

import { GraphModel, GraphNodeId, SearchResult } from '../core/types';
import { EventLog } from '../trace/events';
import {
    createRunContext,
    ExpandInput,
    expandNeighbors,
    FrontierItem,
    MinHeap,
    popFrontier,
    reconstructPath,
    WeightedRun,
} from './shared';

export function runUcs(model: GraphModel, startId: GraphNodeId, goalId: GraphNodeId): WeightedRun {
    const context = createRunContext(model);
    const log = new EventLog();
    const g = new Map<GraphNodeId, number>([[startId, 0]]);
    const predecessors = new Map<GraphNodeId, GraphNodeId | null>([[startId, null]]);
    const depths = new Map<GraphNodeId, number>([[startId, 0]]);
    const closed = new Set<GraphNodeId>();
    const heap = new MinHeap<FrontierItem>();
    const finalized: GraphNodeId[] = [];

    log.push({
        type: 'run-started',
        algorithm: 'ucs',
        message: `Uniform-cost search starting at ${context.labelOf(startId)}: always expand the smallest accumulated cost g first. UCS is Dijkstra's loop with an early stop at the goal.`,
    });
    log.push({ type: 'node-discovered', nodeId: startId, viaEdgeId: null, depth: 0, g: 0, h: null, f: null, message: `${context.labelOf(startId)} is the start node with g = 0.` });
    heap.push({ nodeId: startId, g: 0, h: null, f: null }, 0);
    log.push({ type: 'frontier-pushed', nodeId: startId, g: 0, h: null, f: null, frontierSize: 1, message: `Add ${context.labelOf(startId)} to the frontier with cost g = 0.` });

    const expandInput: ExpandInput = { context, log, g, predecessors, depths, closed, heap, hOf: () => null };

    let item = popFrontier(heap, { log, context, g, closed });
    while (item !== null) {
        log.push({
            type: 'frontier-popped',
            nodeId: item.nodeId,
            g: item.g,
            h: null,
            f: null,
            frontierSize: heap.size,
            message: `Pop ${context.labelOf(item.nodeId)} — smallest frontier cost g = ${item.g}.`,
        });
        closed.add(item.nodeId);
        finalized.push(item.nodeId);
        log.push({
            type: 'node-finalized',
            nodeId: item.nodeId,
            distance: item.g,
            message: `g = ${item.g} for ${context.labelOf(item.nodeId)} is final: no cheaper route can exist once it is the cheapest frontier entry (weights are non-negative).`,
        });

        if (item.nodeId === goalId) {
            const path = reconstructPath(predecessors, item.nodeId);
            log.push({ type: 'goal-reached', nodeId: item.nodeId, cost: item.g, message: `Goal ${context.labelOf(goalId)} reached with minimum cost ${item.g}.` });
            log.push({ type: 'path-reconstructed', path, cost: item.g, message: `Least-cost path: ${path.map((id) => context.labelOf(id)).join(' → ')} (total weight ${item.g}).` });
            log.push({ type: 'run-completed', outcome: 'goal-found', message: 'Search complete: least-cost goal found.' });
            return { events: log.all(), result: { kind: 'path', path, cost: item.g, costMetric: 'weights' } };
        }

        expandNeighbors(item.nodeId, expandInput);
        item = popFrontier(heap, { log, context, g, closed });
    }

    const explored = [...finalized];
    log.push({
        type: 'run-completed',
        outcome: 'exhausted',
        message: `Frontier empty — no route to ${context.labelOf(goalId)} exists. Explored [${explored.map((id) => context.labelOf(id)).join(', ')}].`,
    });
    const result: SearchResult = { kind: 'failure', reason: 'no-path', explored };
    return { events: log.all(), result };
}
