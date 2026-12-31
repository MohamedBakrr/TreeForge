/**
 * Input validation for graph models, run configurations, and game trees.
 *
 * Two layers:
 * 1. Schema validation (zod) for untrusted data such as localStorage snapshots.
 * 2. Semantic validation with actionable, domain-specific messages
 *    (negative weights per algorithm, missing heuristics, dangling endpoints…).
 *
 * Validation never mutates or "fixes" input; invalid data is rejected with
 * explanations, never silently altered.
 */

import { z } from 'zod';
import {
    ALGORITHM_REQUIREMENTS,
    GameTreeModel,
    GraphModel,
    isSearchAlgorithm,
    SearchConfig,
} from './core/types';

export interface ValidationIssue {
    /** Dotted path into the validated structure, e.g. "edges.2.weight". */
    path: string;
    message: string;
}

export type ValidationResult<T> =
    | { ok: true; value: T }
    | { ok: false; issues: ValidationIssue[] };

// ---------------------------------------------------------------------------
// Schema layer
// ---------------------------------------------------------------------------

const graphNodeSchema = z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    order: z.number().int().nonnegative(),
    x: z.number().finite(),
    y: z.number().finite(),
    heuristic: z.number().finite().optional(),
    gValue: z.number().finite().optional(),
});

const graphEdgeSchema = z.object({
    id: z.string().min(1),
    source: z.string().min(1),
    target: z.string().min(1),
    weight: z.number().finite(),
});

const graphModelSchema = z.object({
    nodes: z.array(graphNodeSchema),
    edges: z.array(graphEdgeSchema),
    direction: z.enum(['undirected', 'directed']),
    nextOrder: z.number().int().nonnegative(),
});

const gameTreeNodeSchema = z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    player: z.enum(['max', 'min']),
    utility: z.number().finite().optional(),
    childrenIds: z.array(z.string().min(1)),
    parentId: z.string().min(1).nullable(),
});

const gameTreeModelSchema = z.object({
    nodes: z.array(gameTreeNodeSchema).min(1),
    rootId: z.string().min(1),
});

function toIssues(error: z.ZodError): ValidationIssue[] {
    return error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
    }));
}

// ---------------------------------------------------------------------------
// Graph model
// ---------------------------------------------------------------------------

export function validateGraphModel(value: unknown): ValidationResult<GraphModel> {
    const parsed = graphModelSchema.safeParse(value);
    if (!parsed.success) return { ok: false, issues: toIssues(parsed.error) };

    const model = parsed.data as GraphModel;
    const issues: ValidationIssue[] = [];

    const seenIds = new Set<string>();
    const seenLabels = new Set<string>();
    const seenOrders = new Set<number>();
    model.nodes.forEach((node, index) => {
        if (seenIds.has(node.id)) issues.push({ path: `nodes.${index}.id`, message: `Duplicate node id ${node.id}.` });
        if (seenLabels.has(node.label)) issues.push({ path: `nodes.${index}.label`, message: `Duplicate node label ${node.label}.` });
        if (seenOrders.has(node.order)) issues.push({ path: `nodes.${index}.order`, message: `Duplicate node order ${node.order}.` });
        seenIds.add(node.id);
        seenLabels.add(node.label);
        seenOrders.add(node.order);
    });

    const seenEdgeIds = new Set<string>();
    model.edges.forEach((edge, index) => {
        const endpointIssue = (role: string, id: string) =>
            issues.push({ path: `edges.${index}.${role}`, message: `Edge ${edge.id} references a missing node (${id}).` });
        if (!seenIds.has(edge.source)) endpointIssue('source', edge.source);
        if (!seenIds.has(edge.target)) endpointIssue('target', edge.target);
        if (edge.source === edge.target) {
            issues.push({ path: `edges.${index}.target`, message: `Self-loop on ${edge.source} is not supported.` });
        }
        if (seenEdgeIds.has(edge.id)) issues.push({ path: `edges.${index}.id`, message: `Duplicate edge id ${edge.id}.` });
        seenEdgeIds.add(edge.id);
    });

    if (model.nextOrder < model.nodes.length) {
        issues.push({ path: 'nextOrder', message: 'nextOrder is smaller than the number of nodes; creation order was reused.' });
    }

    return issues.length > 0 ? { ok: false, issues } : { ok: true, value: model };
}

// ---------------------------------------------------------------------------
// Run configuration
// ---------------------------------------------------------------------------

/**
 * Returns issues for the given model + configuration pair. An empty array means
 * the configuration is runnable. Messages are written for end users.
 */
export function validateRunConfig(model: GraphModel, config: SearchConfig): ValidationIssue[] {
    const issues: ValidationIssue[] = [];

    if (!isSearchAlgorithm(config.algorithm)) {
        issues.push({ path: 'algorithm', message: `${config.algorithm} is not a graph search algorithm.` });
        return issues;
    }

    const requirements = ALGORITHM_REQUIREMENTS[config.algorithm];

    if (model.nodes.length === 0) {
        issues.push({ path: 'graph', message: 'The graph is empty. Add nodes or load an example first.' });
        return issues;
    }

    if (!config.startId) {
        issues.push({ path: 'startId', message: `Select a start node to run ${config.algorithm.toUpperCase()}.` });
    } else if (!model.nodes.some((node) => node.id === config.startId)) {
        issues.push({ path: 'startId', message: 'The selected start node no longer exists in the graph.' });
    }

    if (requirements.needsGoal) {
        if (!config.goalId) {
            issues.push({ path: 'goalId', message: `Select a goal node to run ${config.algorithm.toUpperCase()}.` });
        } else if (!model.nodes.some((node) => node.id === config.goalId)) {
            issues.push({ path: 'goalId', message: 'The selected goal node no longer exists in the graph.' });
        }
    } else if (config.goalId && !model.nodes.some((node) => node.id === config.goalId)) {
        issues.push({ path: 'goalId', message: 'The selected goal node no longer exists in the graph.' });
    }

    if (requirements.needsNonNegativeWeights) {
        const negative = model.edges.filter((edge) => edge.weight < 0);
        if (negative.length > 0) {
            const label = (id: string) => model.nodes.find((node) => node.id === id)?.label ?? id;
            const list = negative.map((edge) => `${label(edge.source)} → ${label(edge.target)} (${edge.weight})`).join(', ');
            issues.push({
                path: 'edges',
                message: `${config.algorithm.toUpperCase()} requires non-negative edge weights, but these are negative: ${list}.`,
            });
        }
    }

    if (requirements.needsNonNegativeWeights) {
        // The entered g(n) never feeds the run (g is computed from the start
        // and the edge weights), but a negative one is still a data error
        // worth one grouped message, exactly like negative h(n).
        const negativeG = model.nodes.filter((node) => node.gValue !== undefined && node.gValue < 0);
        if (negativeG.length > 0) {
            issues.push({
                path: 'nodes',
                message: `g(n) values must be non-negative, but these are negative: ${negativeG.map((node) => `${node.label} (g = ${node.gValue})`).join(', ')}.`,
            });
        }
    }

    if (requirements.needsHeuristics) {
        const missing = model.nodes.filter((node) => node.heuristic === undefined);
        if (missing.length > 0) {
            issues.push({
                path: 'nodes',
                message: `A* needs a heuristic h(n) for every node. Missing on: ${missing.map((node) => node.label).join(', ')}. Set h(n) per node, fill the missing ones with 0, or auto-compute them from the goal distance.`,
            });
        }
        const negative = model.nodes.filter((node) => node.heuristic !== undefined && node.heuristic < 0);
        if (negative.length > 0) {
            issues.push({
                path: 'nodes',
                message: `Heuristic values must be non-negative, but these are negative: ${negative.map((node) => `${node.label} (h = ${node.heuristic})`).join(', ')}.`,
            });
        }
    }

    return issues;
}

// ---------------------------------------------------------------------------
// Game tree
// ---------------------------------------------------------------------------

export function validateGameTree(value: unknown): ValidationResult<GameTreeModel> {
    const parsed = gameTreeModelSchema.safeParse(value);
    if (!parsed.success) return { ok: false, issues: toIssues(parsed.error) };

    const model = parsed.data as unknown as GameTreeModel;
    const issues: ValidationIssue[] = [];

    const byId = new Map(model.nodes.map((node) => [node.id, node]));
    const seenIds = new Set<string>();
    const seenLabels = new Set<string>();

    model.nodes.forEach((node, index) => {
        if (seenIds.has(node.id)) issues.push({ path: `nodes.${index}.id`, message: `Duplicate node id ${node.id}.` });
        if (seenLabels.has(node.label)) issues.push({ path: `nodes.${index}.label`, message: `Duplicate node label ${node.label}.` });
        seenIds.add(node.id);
        seenLabels.add(node.label);

        const isLeaf = node.childrenIds.length === 0;
        if (isLeaf && node.utility === undefined) {
            issues.push({ path: `nodes.${index}.utility`, message: `Leaf ${node.label} needs a utility value.` });
        }
        if (!isLeaf && node.utility !== undefined) {
            issues.push({ path: `nodes.${index}.utility`, message: `Internal node ${node.label} must not carry a utility; only leaves are terminal.` });
        }
        if (new Set(node.childrenIds).size !== node.childrenIds.length) {
            issues.push({ path: `nodes.${index}.childrenIds`, message: `Node ${node.label} lists a child more than once.` });
        }
        node.childrenIds.forEach((childId, childIndex) => {
            const child = byId.get(childId);
            if (!child) {
                issues.push({ path: `nodes.${index}.childrenIds.${childIndex}`, message: `${node.label} references a missing child (${childId}).` });
            } else if (child.parentId !== node.id) {
                issues.push({ path: `nodes.${index}.childrenIds.${childIndex}`, message: `${child.label} does not point back to ${node.label} as its parent.` });
            }
        });
    });

    const root = byId.get(model.rootId);
    if (!root) {
        issues.push({ path: 'rootId', message: 'The game tree has no root node.' });
    } else {
        if (root.parentId !== null) {
            issues.push({ path: 'rootId', message: `Root ${root.label} must not have a parent.` });
        }

        // Iterative reachability sweep; unreachable nodes mean a cycle or a detached subgraph.
        const reached = new Set<string>();
        const stack: string[] = [model.rootId];
        while (stack.length > 0) {
            const currentId = stack.pop()!;
            if (reached.has(currentId)) continue;
            reached.add(currentId);
            for (const childId of byId.get(currentId)?.childrenIds ?? []) stack.push(childId);
        }
        if (reached.size !== model.nodes.length) {
            const orphan = model.nodes.find((node) => !reached.has(node.id));
            issues.push({ path: 'nodes', message: `${orphan?.label ?? 'A node'} is not reachable from the root (cycle or detached branch).` });
        }
    }

    return issues.length > 0 ? { ok: false, issues } : { ok: true, value: model };
}

export function formatIssues(issues: ValidationIssue[]): string {
    return issues.map((issue) => issue.message).join(' ');
}
