/**
 * A* search — UCS with a heuristic.
 *
 * Documented policy:
 * - Frontier priority: f = g + h, where h(n) is the node's heuristic value.
 * - The goal is tested when popped. This is optimal when h is admissible;
 *   it is also why the UI must never present A* as "always optimal" with a
 *   user-supplied heuristic.
 * - Reopening: with an INCONSISTENT heuristic a finalized node can later be
 *   reached more cheaply. `relax` reopens it (emit `node-reopened`), so the
 *   algorithm still finds the true optimum whenever h happens to be
 *   admissible, and never silently keeps a worse path.
 * - `warnings` reports heuristic problems the run can actually detect:
 *   missing/negative h, h(goal) ≠ 0 (breaks admissibility at the goal), and
 *   consistency violations h(u) > w(u,v) + h(v) over the graph's edges.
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

const MAX_REPORTED_VIOLATIONS = 3;

export function runAstar(
    model: GraphModel,
    startId: GraphNodeId,
    goalId: GraphNodeId
): WeightedRun {
    const context = createRunContext(model);
    const log = new EventLog();
    const g = new Map<GraphNodeId, number>([[startId, 0]]);
    const predecessors = new Map<GraphNodeId, GraphNodeId | null>([[startId, null]]);
    const depths = new Map<GraphNodeId, number>([[startId, 0]]);
    const closed = new Set<GraphNodeId>();
    const heap = new MinHeap<FrontierItem>();
    const finalized: GraphNodeId[] = [];
    const hOf = (nodeId: GraphNodeId): number | null => context.nodeById.get(nodeId)?.heuristic ?? null;

    const warnings = collectHeuristicWarnings(model, context, goalId);

    const startH = hOf(startId);
    log.push({
        type: 'run-started',
        algorithm: 'astar',
        message: `A* search starting at ${context.labelOf(startId)}: expand the smallest f = g + h first, steering toward ${context.labelOf(goalId)} instead of flooding the graph like Dijkstra.`,
    });
    log.push({ type: 'node-discovered', nodeId: startId, viaEdgeId: null, depth: 0, g: 0, h: startH, f: startH, message: `${context.labelOf(startId)} is the start node with g = 0${startH === null ? '' : `, h = ${startH}`}.` });
    heap.push({ nodeId: startId, g: 0, h: startH, f: startH }, startH ?? 0);
    log.push({ type: 'frontier-pushed', nodeId: startId, g: 0, h: startH, f: startH, frontierSize: 1, message: startH === null
        ? `Add ${context.labelOf(startId)} to the frontier with cost g = 0.`
        : `Add ${context.labelOf(startId)} to the frontier with f = ${startH} (g 0 + h ${startH}).` });

    const expandInput: ExpandInput = { context, log, g, predecessors, depths, closed, heap, hOf };

    let item = popFrontier(heap, { log, context, g, closed });
    while (item !== null) {
        log.push({
            type: 'frontier-popped',
            nodeId: item.nodeId,
            g: item.g,
            h: item.h,
            f: item.f,
            frontierSize: heap.size,
            message: `Pop ${context.labelOf(item.nodeId)} — smallest f = ${item.f ?? item.g} (g ${item.g}${item.h === null ? '' : ` + h ${item.h}`}).`,
        });
        closed.add(item.nodeId);
        finalized.push(item.nodeId);
        log.push({
            type: 'node-finalized',
            nodeId: item.nodeId,
            distance: item.g,
            message: `g = ${item.g} for ${context.labelOf(item.nodeId)} is final for this priority order.`,
        });

        if (item.nodeId === goalId) {
            const path = reconstructPath(predecessors, item.nodeId);
            log.push({ type: 'goal-reached', nodeId: item.nodeId, cost: item.g, message: `Goal ${context.labelOf(goalId)} reached with f = ${item.f ?? item.g} and cost g = ${item.g}.` });
            log.push({ type: 'path-reconstructed', path, cost: item.g, message: `A* path: ${path.map((id) => context.labelOf(id)).join(' → ')} (total weight ${item.g}).` });
            log.push({ type: 'run-completed', outcome: 'goal-found', message: 'Search complete: goal found.' });
            const run: WeightedRun = { events: log.all(), result: { kind: 'path', path, cost: item.g, costMetric: 'weights' } };
            if (warnings.length > 0) run.warnings = warnings;
            return run;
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
    const run: WeightedRun = { events: log.all(), result };
    if (warnings.length > 0) run.warnings = warnings;
    return run;
}

/**
 * Statically detectable heuristic problems. Anything requiring true shortest
 * distances (admissibility over the whole graph) is NOT checked — these are
 * exactly the warnings a user can act on while editing heuristic values.
 */
function collectHeuristicWarnings(
    model: GraphModel,
    context: ReturnType<typeof createRunContext>,
    goalId: GraphNodeId
): string[] {
    const warnings: string[] = [];

    for (const node of model.nodes) {
        if (node.heuristic === undefined) {
            warnings.push(`${node.label} has no heuristic value; A* will treat it as h = 0 for that node (Dijkstra-like behavior there).`);
        } else if (node.heuristic < 0) {
            warnings.push(`${node.label} has a negative heuristic h = ${node.heuristic}; heuristics must be non-negative.`);
        }
    }

    const goalNode = context.nodeById.get(goalId);
    if (goalNode?.heuristic !== undefined && goalNode.heuristic !== 0) {
        warnings.push(`h(goal) = ${goalNode.heuristic} for ${goalNode.label} — admissibility requires h(goal) = 0, so A* may stop on a suboptimal path.`);
    }

    const violations: string[] = [];
    const check = (fromId: GraphNodeId, toId: GraphNodeId, weight: number): void => {
        const from = context.nodeById.get(fromId);
        const to = context.nodeById.get(toId);
        if (from?.heuristic === undefined || to?.heuristic === undefined) return;
        if (from.heuristic > weight + to.heuristic) {
            violations.push(`${from.label}: h ${from.heuristic} > w ${weight} + h ${to.heuristic} (edge ${from.label} → ${to.label})`);
        }
    };
    for (const edge of model.edges) {
        check(edge.source, edge.target, edge.weight);
        if (model.direction === 'undirected') check(edge.target, edge.source, edge.weight);
    }

    if (violations.length > 0) {
        const shown = violations.slice(0, MAX_REPORTED_VIOLATIONS).join('; ');
        const more = violations.length > MAX_REPORTED_VIOLATIONS ? ` (+${violations.length - MAX_REPORTED_VIOLATIONS} more)` : '';
        warnings.push(`Heuristic is inconsistent — h(u) ≤ w + h(v) fails for: ${shown}${more}. A* may reopen nodes and can return a suboptimal path.`);
    }

    return warnings;
}
