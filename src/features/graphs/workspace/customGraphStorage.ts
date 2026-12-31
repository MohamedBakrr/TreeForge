import { addEdge, addNode, createGraph } from '../../../graphs/core/model';
import { GraphModel } from '../../../graphs/core/types';
import { validateGraphModel } from '../../../graphs/validation';

/**
 * Persistence for the user's own graph, plus a friendly starter graph so the
 * editor never opens blank. Stored model is re-validated on read; anything
 * malformed falls back to the starter instead of crashing the workspace.
 */

const STORAGE_KEY = 'treeforge:custom-graph:v1';

export function starterGraph(): GraphModel {
    let model = createGraph('undirected');
    const ids: Record<string, string> = {};
    const nodes: Array<[string, number, number, number]> = [
        ['A', 150, 280, 6],
        ['B', 340, 130, 4],
        ['C', 340, 430, 5],
        ['D', 560, 200, 3],
        ['E', 560, 400, 2],
        ['F', 770, 280, 0],
    ];
    for (const [label, x, y, heuristic] of nodes) {
        const result = addNode(model, { x, y, label, heuristic });
        if (!result.ok) throw new Error(result.error);
        ids[label] = result.nodeId;
        model = result.model;
    }
    const edges: Array<[string, string, number]> = [
        ['A', 'B', 2],
        ['A', 'C', 5],
        ['B', 'D', 3],
        ['C', 'E', 2],
        ['D', 'E', 1],
        ['D', 'F', 4],
        ['E', 'F', 3],
        ['B', 'C', 4],
    ];
    for (const [from, to, weight] of edges) {
        const result = addEdge(model, ids[from], ids[to], weight);
        if (!result.ok) throw new Error(result.error);
        model = result.model;
    }
    return model;
}

export function readCustomGraph(): GraphModel {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return starterGraph();
        const parsed: unknown = JSON.parse(raw);
        const validated = validateGraphModel(parsed);
        return validated.ok ? validated.value : starterGraph();
    } catch {
        return starterGraph();
    }
}

export function writeCustomGraph(model: GraphModel): void {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(model));
    } catch {
        // Storage full/blocked: editing still works for the session.
    }
}
