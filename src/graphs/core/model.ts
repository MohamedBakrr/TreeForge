/**
 * Pure graph model operations.
 *
 * Every operation returns a NEW model and leaves the input untouched, so React
 * state updates and "import a lesson example" deep-copy semantics are natural.
 * Errors are returned as data (never thrown) so the UI can surface them inline.
 *
 * Determinism: nodes are ordered by `order` (creation index); adjacency lists
 * are sorted by (target order, edge id). Nothing depends on Map iteration order.
 */

import { v4 as uuidv4 } from 'uuid';
import {
    GraphDirection,
    GraphEdge,
    GraphEdgeId,
    GraphModel,
    GraphNode,
    GraphNodeId,
} from './types';

export interface AdjacentEdge {
    edgeId: GraphEdgeId;
    targetId: GraphNodeId;
    weight: number;
}

export type AdjacencyMap = Map<GraphNodeId, AdjacentEdge[]>;

export type ModelResult<T extends object = object> =
    | ({ ok: true; model: GraphModel } & T)
    | { ok: false; error: string };

const EMPTY_MODEL: GraphModel = { nodes: [], edges: [], direction: 'undirected', nextOrder: 0 };

export function createGraph(direction: GraphDirection = 'undirected'): GraphModel {
    return { ...EMPTY_MODEL, direction };
}

export function getNode(model: GraphModel, nodeId: GraphNodeId): GraphNode | undefined {
    return model.nodes.find((node) => node.id === nodeId);
}

export function getEdge(model: GraphModel, edgeId: GraphEdgeId): GraphEdge | undefined {
    return model.edges.find((edge) => edge.id === edgeId);
}

/** Excel-style labels: 0 → A, 25 → Z, 26 → AA, 27 → AB, … */
export function generateLabel(order: number): string {
    let value = order + 1;
    let label = '';
    while (value > 0) {
        const remainder = (value - 1) % 26;
        label = String.fromCharCode(65 + remainder) + label;
        value = Math.floor((value - 1) / 26);
    }
    return label;
}

export function addNode(
    model: GraphModel,
    input: { x: number; y: number; label?: string; heuristic?: number; gValue?: number }
): ModelResult<{ nodeId: GraphNodeId }> {
    const label = input.label ?? generateLabel(model.nextOrder);
    if (!label.trim()) {
        return { ok: false, error: 'A node label cannot be empty.' };
    }
    if (model.nodes.some((node) => node.label === label)) {
        return { ok: false, error: `Label ${label} is already used by another node.` };
    }

    const node: GraphNode = {
        id: uuidv4(),
        label,
        order: model.nextOrder,
        x: input.x,
        y: input.y,
        ...(input.heuristic !== undefined ? { heuristic: input.heuristic } : {}),
        ...(input.gValue !== undefined ? { gValue: input.gValue } : {}),
    };

    return {
        ok: true,
        nodeId: node.id,
        model: {
            ...model,
            nodes: [...model.nodes, node],
            nextOrder: model.nextOrder + 1,
        },
    };
}

export function removeNode(model: GraphModel, nodeId: GraphNodeId): GraphModel {
    if (!getNode(model, nodeId)) return model;
    return {
        ...model,
        nodes: model.nodes.filter((node) => node.id !== nodeId),
        edges: model.edges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId),
    };
}

export function moveNode(model: GraphModel, nodeId: GraphNodeId, x: number, y: number): GraphModel {
    return updateNode(model, nodeId, (node) => ({ ...node, x, y }));
}

/** Longest node name the canvas circle can carry legibly. */
export const MAX_GRAPH_LABEL_LENGTH = 12;

/**
 * Rename a node. Ids (not labels) key edges, start/goal and heuristics,
 * so renaming never rewires the graph; labels stay unique because run
 * explanations quote them.
 */
export function setNodeLabel(model: GraphModel, nodeId: GraphNodeId, rawLabel: string): ModelResult {
    const node = getNode(model, nodeId);
    if (!node) return { ok: false, error: 'Node not found.' };
    const label = rawLabel.trim();
    if (!label) return { ok: false, error: 'A node name cannot be empty.' };
    if (label.length > MAX_GRAPH_LABEL_LENGTH) {
        return { ok: false, error: `Keep the name to ${MAX_GRAPH_LABEL_LENGTH} characters or fewer.` };
    }
    if (model.nodes.some((other) => other.id !== nodeId && other.label === label)) {
        return { ok: false, error: `Name ${label} is already used by another node.` };
    }
    return { ok: true, model: updateNode(model, nodeId, (current) => ({ ...current, label })) };
}

export function setNodeHeuristic(
    model: GraphModel,
    nodeId: GraphNodeId,
    heuristic: number | undefined
): ModelResult {
    return setNodeValues(model, nodeId, { heuristic });
}

/**
 * Set or clear the user-entered g(n) of a node. Display/comparison only —
 * algorithms compute their own g — but it still must be a finite,
 * non-negative number so f = g + h stays meaningful.
 */
export function setNodeGValue(
    model: GraphModel,
    nodeId: GraphNodeId,
    gValue: number | undefined
): ModelResult {
    return setNodeValues(model, nodeId, { gValue });
}

/**
 * Set or clear a node's g(n) and/or h(n) in one update (the canvas popover
 * edits both together). Keys left out of `values` keep their current value;
 * a key explicitly set to undefined clears it.
 */
export function setNodeValues(
    model: GraphModel,
    nodeId: GraphNodeId,
    values: { gValue?: number | undefined; heuristic?: number | undefined }
): ModelResult {
    const node = getNode(model, nodeId);
    if (!node) return { ok: false, error: 'Node not found.' };
    if ('heuristic' in values && values.heuristic !== undefined && !Number.isFinite(values.heuristic)) {
        return { ok: false, error: 'A heuristic must be a finite number.' };
    }
    if ('gValue' in values && values.gValue !== undefined) {
        if (!Number.isFinite(values.gValue)) {
            return { ok: false, error: 'g(n) must be a finite number.' };
        }
        if (values.gValue < 0) {
            return { ok: false, error: 'g(n) must be non-negative.' };
        }
    }
    return {
        ok: true,
        model: updateNode(model, nodeId, (current) => {
            const next: GraphNode = { ...current };
            if ('heuristic' in values) {
                if (values.heuristic === undefined) delete next.heuristic;
                else next.heuristic = values.heuristic;
            }
            if ('gValue' in values) {
                if (values.gValue === undefined) delete next.gValue;
                else next.gValue = values.gValue;
            }
            return next;
        }),
    };
}

function updateNode(
    model: GraphModel,
    nodeId: GraphNodeId,
    update: (node: GraphNode) => GraphNode
): GraphModel {
    const node = getNode(model, nodeId);
    if (!node) return model;
    return {
        ...model,
        nodes: model.nodes.map((current) => (current.id === nodeId ? update(current) : current)),
    };
}

export function addEdge(
    model: GraphModel,
    sourceId: GraphNodeId,
    targetId: GraphNodeId,
    weight = 1
): ModelResult<{ edgeId: GraphEdgeId }> {
    const source = getNode(model, sourceId);
    const target = getNode(model, targetId);
    if (!source || !target) {
        return { ok: false, error: 'Both endpoints must exist before an edge is added.' };
    }
    if (sourceId === targetId) {
        return { ok: false, error: `A self-loop on ${source.label} is not supported.` };
    }
    if (!Number.isFinite(weight)) {
        return { ok: false, error: 'An edge weight must be a finite number.' };
    }
    if (model.edges.some((edge) => areSameEdge(model.direction, edge.source, edge.target, sourceId, targetId))) {
        return {
            ok: false,
            error: model.direction === 'undirected'
                ? `${source.label} and ${target.label} are already connected.`
                : `The edge ${source.label} → ${target.label} already exists.`,
        };
    }

    const edge: GraphEdge = { id: `${sourceId}->${targetId}`, source: sourceId, target: targetId, weight };
    return { ok: true, edgeId: edge.id, model: { ...model, edges: [...model.edges, edge] } };
}

export function removeEdge(model: GraphModel, edgeId: GraphEdgeId): GraphModel {
    if (!getEdge(model, edgeId)) return model;
    return { ...model, edges: model.edges.filter((edge) => edge.id !== edgeId) };
}

export function setEdgeWeight(model: GraphModel, edgeId: GraphEdgeId, weight: number): ModelResult {
    if (!getEdge(model, edgeId)) return { ok: false, error: 'Edge not found.' };
    if (!Number.isFinite(weight)) return { ok: false, error: 'An edge weight must be a finite number.' };
    return {
        ok: true,
        model: {
            ...model,
            edges: model.edges.map((edge) => (edge.id === edgeId ? { ...edge, weight } : edge)),
        },
    };
}

/**
 * Switching undirected → directed interprets every existing edge as
 * source → target in its stored orientation (documented, deterministic).
 */
export function setDirection(model: GraphModel, direction: GraphDirection): GraphModel {
    if (model.direction === direction) return model;
    return { ...model, direction };
}

export function importGraph(model: GraphModel): GraphModel {
    return structuredClone(model);
}

export function graphStats(model: GraphModel): { nodeCount: number; edgeCount: number; direction: GraphDirection } {
    return { nodeCount: model.nodes.length, edgeCount: model.edges.length, direction: model.direction };
}

function areSameEdge(
    direction: GraphDirection,
    aSource: GraphNodeId,
    aTarget: GraphNodeId,
    bSource: GraphNodeId,
    bTarget: GraphNodeId
): boolean {
    return direction === 'undirected'
        ? (aSource === bSource && aTarget === bTarget) || (aSource === bTarget && aTarget === bSource)
        : aSource === bSource && aTarget === bTarget;
}

/**
 * Adjacency with the documented neighbor policy:
 * every list sorted by (target node order, edge id). Undirected edges appear
 * in both directions with the same weight.
 */
export function buildAdjacency(model: GraphModel): AdjacencyMap {
    const orderById = new Map(model.nodes.map((node) => [node.id, node.order]));
    const adjacency: AdjacencyMap = new Map(model.nodes.map((node) => [node.id, []]));

    for (const edge of model.edges) {
        adjacency.get(edge.source)?.push({ edgeId: edge.id, targetId: edge.target, weight: edge.weight });
        if (model.direction === 'undirected') {
            adjacency.get(edge.target)?.push({ edgeId: edge.id, targetId: edge.source, weight: edge.weight });
        }
    }

    for (const list of adjacency.values()) {
        list.sort((a, b) => {
            const orderDiff = (orderById.get(a.targetId) ?? 0) - (orderById.get(b.targetId) ?? 0);
            return orderDiff !== 0 ? orderDiff : a.edgeId.localeCompare(b.edgeId);
        });
    }

    return adjacency;
}
