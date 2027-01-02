import { addEdge, addNode, createGraph } from '../../../graphs/core/model';
import { GraphModel } from '../../../graphs/core/types';
import { validateGraphModel } from '../../../graphs/validation';
import {
    readWorkspaceState,
    writeWorkspaceState,
    type WriteStateResult,
} from '../../../app/workspaceState';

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
    // Envelope-aware read; legacy raw saves (pre-envelope) still load.
    const { data } = readWorkspaceState(STORAGE_KEY, (value) => {
        const validated = validateGraphModel(value);
        return validated.ok ? validated.value : null;
    });
    return data ?? starterGraph();
}

/**
 * Autosave. Returns 'stale' when another tab saved a newer graph after
 * this tab loaded — the write is refused so the newer graph is never
 * silently overwritten by this tab's older snapshot.
 */
export function writeCustomGraph(model: GraphModel): WriteStateResult {
    return writeWorkspaceState(STORAGE_KEY, model);
}
