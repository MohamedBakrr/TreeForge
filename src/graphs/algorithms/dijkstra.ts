/**
 * Dijkstra's algorithm — single-source shortest distances.
 *
 * Documented policy:
 * - Same expansion loop as UCS (smallest g first, lazy deletion, non-negative
 *   weights), but the run NEVER stops early: it finishes the frontier so the
 *   result proves the minimum distance to EVERY vertex. Unreachable vertices
 *   are reported as Number.POSITIVE_INFINITY, never silently omitted.
 * - A goal, when provided, is only *annotated*: `goal-reached` fires when the
 *   goal's distance is finalized and `path-reconstructed` follows, but the
 *   run continues — Dijkstra's point is the complete distance table.
 * - Edge weights must be non-negative (enforced by validation, not here).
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

export function runDijkstra(
    model: GraphModel,
    startId: GraphNodeId,
    goalId: GraphNodeId | null
): WeightedRun {
    const context = createRunContext(model);
    const log = new EventLog();
    const g = new Map<GraphNodeId, number>([[startId, 0]]);
    const predecessors = new Map<GraphNodeId, GraphNodeId | null>([[startId, null]]);
    const depths = new Map<GraphNodeId, number>([[startId, 0]]);
    const closed = new Set<GraphNodeId>();
    const heap = new MinHeap<FrontierItem>();

    log.push({
        type: 'run-started',
        algorithm: 'dijkstra',
        message: `Dijkstra's algorithm starting at ${context.labelOf(startId)}: settle the cheapest known distance to every node — the same loop as UCS, but with no goal stop so the final table is a proof, not a sample.`,
    });
    log.push({ type: 'node-discovered', nodeId: startId, viaEdgeId: null, depth: 0, g: 0, h: null, f: null, message: `${context.labelOf(startId)} is the source node with distance 0.` });
    heap.push({ nodeId: startId, g: 0, h: null, f: null }, 0);
    log.push({ type: 'frontier-pushed', nodeId: startId, g: 0, h: null, f: null, frontierSize: 1, message: `Add ${context.labelOf(startId)} to the frontier with distance 0.` });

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
            message: `Pop ${context.labelOf(item.nodeId)} — smallest frontier distance g = ${item.g}.`,
        });
        closed.add(item.nodeId);
        log.push({
            type: 'node-finalized',
            nodeId: item.nodeId,
            distance: item.g,
            message: `Distance to ${context.labelOf(item.nodeId)} is finalized at ${item.g}.`,
        });

        if (goalId === item.nodeId) {
            const path = reconstructPath(predecessors, item.nodeId);
            log.push({ type: 'goal-reached', nodeId: item.nodeId, cost: item.g, message: `Goal ${context.labelOf(goalId)} finalized at distance ${item.g} — Dijkstra continues so every other distance is proven too.` });
            log.push({ type: 'path-reconstructed', path, cost: item.g, message: `Shortest path to the goal: ${path.map((id) => context.labelOf(id)).join(' → ')} (total weight ${item.g}).` });
        }

        expandNeighbors(item.nodeId, expandInput);
        item = popFrontier(heap, { log, context, g, closed });
    }

    const distances = new Map<GraphNodeId, number>(
        model.nodes.map((node) => [node.id, g.get(node.id) ?? Number.POSITIVE_INFINITY])
    );
    const predecessorsFinal = new Map<GraphNodeId, GraphNodeId | null>(
        model.nodes.map((node) => [node.id, g.has(node.id) ? predecessors.get(node.id) ?? null : null])
    );

    const unreachableCount = [...distances.values()].filter((distance) => distance === Number.POSITIVE_INFINITY).length;
    const goalUnreachable = goalId !== null && distances.get(goalId) === Number.POSITIVE_INFINITY;
    log.push({
        type: 'run-completed',
        outcome: 'distances-complete',
        message: goalUnreachable
            ? `Frontier empty. ${context.labelOf(startId)} reaches every reachable node; the goal ${context.labelOf(goalId)} is NOT reachable (distance ∞).`
            : unreachableCount > 0
                ? `Frontier empty. All distances settled; ${unreachableCount} node${unreachableCount === 1 ? ' is' : 's are'} unreachable from ${context.labelOf(startId)} (distance ∞).`
                : `Frontier empty. Minimum distances from ${context.labelOf(startId)} are settled for every node.`,
    });

    const result: SearchResult = { kind: 'distances', distances, predecessors: predecessorsFinal };
    return { events: log.all(), result };
}
