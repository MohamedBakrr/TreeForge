import { GraphModel, GraphNode, GraphNodeId } from './core/types';

/** Nodes that still need an A* heuristic, in creation order. */
export function missingHeuristicNodes(model: GraphModel): GraphNode[] {
    return model.nodes.filter((node) => node.heuristic === undefined);
}

/** Fill only the missing h(n) values; existing values are never overwritten. */
export function fillMissingHeuristics(model: GraphModel, value = 0): GraphModel {
    if (!Number.isFinite(value) || value < 0) return model;
    if (missingHeuristicNodes(model).length === 0) return model;
    return {
        ...model,
        nodes: model.nodes.map((node) => (node.heuristic === undefined ? { ...node, heuristic: value } : node)),
    };
}

/**
 * Straight-line distance to the goal, scaled by the cheapest
 * weight-per-pixel among existing edges so h stays in edge-weight units
 * (and admissible when edge weights respect that ratio). Falls back to
 * distance/100 when the graph has no usable edge. Goal gets h = 0.
 * Existing values are overwritten: this is an explicit "compute for me".
 */
export function euclideanHeuristics(model: GraphModel, goalId: GraphNodeId): GraphModel {
    const goal = model.nodes.find((node) => node.id === goalId);
    if (!goal) return model;
    const byId = new Map(model.nodes.map((node) => [node.id, node]));
    let scale = Number.POSITIVE_INFINITY;
    for (const edge of model.edges) {
        const source = byId.get(edge.source);
        const target = byId.get(edge.target);
        if (!source || !target || edge.weight <= 0) continue;
        const distance = Math.hypot(target.x - source.x, target.y - source.y);
        if (distance > 0) scale = Math.min(scale, edge.weight / distance);
    }
    if (!Number.isFinite(scale)) scale = 0.01;
    return {
        ...model,
        nodes: model.nodes.map((node) => ({
            ...node,
            heuristic: Math.round(Math.hypot(goal.x - node.x, goal.y - node.y) * scale * 100) / 100,
        })),
    };
}

export type WeightParse = { ok: true; value: number } | { ok: false; error: string };

/** Parse a user-typed weight/heuristic. Decimals allowed; h(n) must be ≥ 0. */
export function parseWeightInput(raw: string, kind: 'edge' | 'heuristic'): WeightParse {
    const trimmed = raw.trim();
    if (trimmed === '') return { ok: false, error: kind === 'edge' ? 'Enter a weight.' : 'Enter an h(n) value, or clear it in the list.' };
    const value = Number(trimmed);
    if (!Number.isFinite(value)) return { ok: false, error: 'That is not a number.' };
    if (kind === 'heuristic' && value < 0) return { ok: false, error: 'h(n) must be non-negative.' };
    return { ok: true, value };
}
