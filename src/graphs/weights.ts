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

/** Parse a user-typed weight/g(n)/h(n). Decimals allowed; g(n) and h(n) must be ≥ 0. */
export function parseWeightInput(raw: string, kind: 'edge' | 'heuristic' | 'g'): WeightParse {
    const trimmed = raw.trim();
    if (trimmed === '') {
        return {
            ok: false,
            error: kind === 'edge'
                ? 'Enter a weight.'
                : `Enter an ${kind === 'g' ? 'g(n)' : 'h(n)'} value, or leave it empty to clear it.`,
        };
    }
    const value = Number(trimmed);
    if (!Number.isFinite(value)) return { ok: false, error: 'That is not a number.' };
    if (kind !== 'edge' && value < 0) {
        return { ok: false, error: `${kind === 'g' ? 'g(n)' : 'h(n)'} must be non-negative.` };
    }
    return { ok: true, value };
}

export type NodeValuesParse =
    | { ok: true; gValue: number | undefined; heuristic: number | undefined }
    | { ok: false; error: string };

/**
 * Parse the node popover's g(n) + h(n) fields together. An empty field
 * clears that value; a filled field must be a finite, non-negative number.
 */
export function parseNodeValues(gRaw: string, hRaw: string): NodeValuesParse {
    const parse = (raw: string, kind: 'g' | 'heuristic'): number | undefined | string => {
        if (raw.trim() === '') return undefined;
        const parsed = parseWeightInput(raw, kind);
        return parsed.ok ? parsed.value : parsed.error;
    };
    const gValue = parse(gRaw, 'g');
    if (typeof gValue === 'string') return { ok: false, error: gValue };
    const heuristic = parse(hRaw, 'heuristic');
    if (typeof heuristic === 'string') return { ok: false, error: heuristic };
    return { ok: true, gValue, heuristic };
}

/**
 * f(n) = g(n) + h(n) from the user's own entered values, or undefined when
 * either is missing. Display only — a run computes its own g and f.
 */
export function manualF(node: GraphNode): number | undefined {
    if (node.gValue === undefined || node.heuristic === undefined) return undefined;
    return Math.round((node.gValue + node.heuristic) * 100) / 100;
}
