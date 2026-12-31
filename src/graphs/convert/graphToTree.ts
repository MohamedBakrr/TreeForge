/**
 * Pure graph → tree/forest conversion.
 *
 * Three methods, one result shape:
 * - `bfs` / `dfs`: spanning forest following the graph's own direction
 *   (directed edges are followed source → target). The chosen start node
 *   roots the first tree; every node still unreached afterwards — a separate
 *   component, or one unreachable through directed edges — roots another
 *   tree, in node creation order.
 * - `mst`: minimum spanning forest by Kruskal. MST is an undirected notion,
 *   so a directed graph's edges are treated as undirected here (flagged via
 *   `directedTreatedAsUndirected` so the UI can say so). Each component is
 *   rooted at the start node when it contains it, else at its earliest node.
 *
 * Non-tree edges are classified: `back` (to an ancestor), `forward` (to a
 * descendant that is not a tree child), `cross` (between branches/trees or
 * already-discovered neighbours), and `cycle` (an MST-rejected edge that
 * would close a cycle). Neighbor order always follows the model policy:
 * target node creation order, then edge id — so results are deterministic.
 */

import { buildAdjacency } from '../core/model';
import { GraphEdge, GraphEdgeId, GraphModel, GraphNodeId } from '../core/types';

export type GraphToTreeMethod = 'bfs' | 'dfs' | 'mst';

export const GRAPH_TO_TREE_LABELS: Record<GraphToTreeMethod, string> = {
    bfs: 'BFS spanning tree',
    dfs: 'DFS spanning tree',
    mst: 'Minimum spanning tree (Kruskal)',
};

export type NonTreeEdgeKind = 'back' | 'forward' | 'cross' | 'cycle';

export const NON_TREE_EDGE_LABELS: Record<NonTreeEdgeKind, string> = {
    back: 'back edge',
    forward: 'forward edge',
    cross: 'cross edge',
    cycle: 'would form a cycle',
};

export interface ConvertedTreeEdge {
    edgeId: GraphEdgeId;
    parentId: GraphNodeId;
    childId: GraphNodeId;
    weight: number;
}

export interface NonTreeEdge {
    edgeId: GraphEdgeId;
    sourceId: GraphNodeId;
    targetId: GraphNodeId;
    weight: number;
    kind: NonTreeEdgeKind;
}

export interface GraphToTreeResult {
    method: GraphToTreeMethod;
    /** One root per tree in the forest, first tree first. */
    roots: GraphNodeId[];
    parentById: Map<GraphNodeId, GraphNodeId | null>;
    childrenById: Map<GraphNodeId, GraphNodeId[]>;
    treeEdges: ConvertedTreeEdge[];
    nonTreeEdges: NonTreeEdge[];
    /** Order nodes were first reached (roots included). */
    visitOrder: GraphNodeId[];
    /** Sum of tree-edge weights; for `mst` this is the MST cost. */
    totalWeight: number;
    nodeCount: number;
    /** True only for MST over a directed graph (edges read as undirected). */
    directedTreatedAsUndirected: boolean;
}

interface ForestBuilder {
    roots: GraphNodeId[];
    parentById: Map<GraphNodeId, GraphNodeId | null>;
    childrenById: Map<GraphNodeId, GraphNodeId[]>;
    treeEdges: ConvertedTreeEdge[];
    visitOrder: GraphNodeId[];
}

function newBuilder(model: GraphModel): ForestBuilder {
    return {
        roots: [],
        parentById: new Map(),
        childrenById: new Map(model.nodes.map((node) => [node.id, []])),
        treeEdges: [],
        visitOrder: [],
    };
}

function addRoot(builder: ForestBuilder, rootId: GraphNodeId) {
    builder.roots.push(rootId);
    builder.parentById.set(rootId, null);
    builder.visitOrder.push(rootId);
}

function addTreeEdge(
    builder: ForestBuilder,
    edgeId: GraphEdgeId,
    parentId: GraphNodeId,
    childId: GraphNodeId,
    weight: number,
) {
    builder.parentById.set(childId, parentId);
    builder.childrenById.get(parentId)?.push(childId);
    builder.treeEdges.push({ edgeId, parentId, childId, weight });
    builder.visitOrder.push(childId);
}

function orderedRootCandidates(model: GraphModel, startId: GraphNodeId | null): GraphNodeId[] {
    const ids = [...model.nodes]
        .sort((a, b) => a.order - b.order)
        .map((node) => node.id);
    if (startId && ids.includes(startId)) {
        return [startId, ...ids.filter((id) => id !== startId)];
    }
    return ids;
}

function bfsForest(model: GraphModel, startId: GraphNodeId | null): ForestBuilder {
    const adjacency = buildAdjacency(model);
    const builder = newBuilder(model);

    for (const candidate of orderedRootCandidates(model, startId)) {
        if (builder.parentById.has(candidate)) continue;
        addRoot(builder, candidate);
        const queue = [candidate];
        for (let head = 0; head < queue.length; head += 1) {
            const current = queue[head];
            for (const adjacent of adjacency.get(current) ?? []) {
                if (adjacent.targetId === current) continue; // self-loop: never a tree edge
                if (builder.parentById.has(adjacent.targetId)) continue;
                addTreeEdge(builder, adjacent.edgeId, current, adjacent.targetId, adjacent.weight);
                queue.push(adjacent.targetId);
            }
        }
    }
    return builder;
}

function dfsForest(model: GraphModel, startId: GraphNodeId | null): ForestBuilder {
    const adjacency = buildAdjacency(model);
    const builder = newBuilder(model);

    for (const candidate of orderedRootCandidates(model, startId)) {
        if (builder.parentById.has(candidate)) continue;
        addRoot(builder, candidate);
        // Explicit stack of iterators reproduces recursive DFS order exactly.
        const stack: Array<{ nodeId: GraphNodeId; nextIndex: number }> = [
            { nodeId: candidate, nextIndex: 0 },
        ];
        while (stack.length > 0) {
            const frame = stack[stack.length - 1];
            const neighbors = adjacency.get(frame.nodeId) ?? [];
            if (frame.nextIndex >= neighbors.length) {
                stack.pop();
                continue;
            }
            const adjacent = neighbors[frame.nextIndex];
            frame.nextIndex += 1;
            if (adjacent.targetId === frame.nodeId) continue;
            if (builder.parentById.has(adjacent.targetId)) continue;
            addTreeEdge(builder, adjacent.edgeId, frame.nodeId, adjacent.targetId, adjacent.weight);
            stack.push({ nodeId: adjacent.targetId, nextIndex: 0 });
        }
    }
    return builder;
}

class UnionFind {
    private parent = new Map<GraphNodeId, GraphNodeId>();

    constructor(ids: GraphNodeId[]) {
        for (const id of ids) this.parent.set(id, id);
    }

    find(id: GraphNodeId): GraphNodeId {
        let root = id;
        while (this.parent.get(root) !== root) root = this.parent.get(root)!;
        let current = id;
        while (this.parent.get(current) !== root) {
            const next = this.parent.get(current)!;
            this.parent.set(current, root);
            current = next;
        }
        return root;
    }

    /** Returns false when both ends already share a component (a cycle). */
    union(a: GraphNodeId, b: GraphNodeId): boolean {
        const rootA = this.find(a);
        const rootB = this.find(b);
        if (rootA === rootB) return false;
        this.parent.set(rootB, rootA);
        return true;
    }
}

function mstForest(model: GraphModel, startId: GraphNodeId | null): ForestBuilder {
    const orderById = new Map(model.nodes.map((node) => [node.id, node.order]));
    const sortedEdges = [...model.edges].sort((a, b) => {
        if (a.weight !== b.weight) return a.weight - b.weight;
        const sourceDiff = (orderById.get(a.source) ?? 0) - (orderById.get(b.source) ?? 0);
        if (sourceDiff !== 0) return sourceDiff;
        const targetDiff = (orderById.get(a.target) ?? 0) - (orderById.get(b.target) ?? 0);
        if (targetDiff !== 0) return targetDiff;
        return a.id.localeCompare(b.id);
    });

    const unionFind = new UnionFind(model.nodes.map((node) => node.id));
    const chosen: GraphEdge[] = [];
    for (const edge of sortedEdges) {
        if (edge.source === edge.target) continue; // self-loop can never join a tree
        if (unionFind.union(edge.source, edge.target)) chosen.push(edge);
    }

    // Orient the chosen edges away from each component's root. Neighbors are
    // visited in node creation order so child order is deterministic.
    const neighbors = new Map<GraphNodeId, Array<{ edge: GraphEdge; otherId: GraphNodeId }>>(
        model.nodes.map((node) => [node.id, []]),
    );
    for (const edge of chosen) {
        neighbors.get(edge.source)?.push({ edge, otherId: edge.target });
        neighbors.get(edge.target)?.push({ edge, otherId: edge.source });
    }
    for (const list of neighbors.values()) {
        list.sort((a, b) => {
            const orderDiff = (orderById.get(a.otherId) ?? 0) - (orderById.get(b.otherId) ?? 0);
            return orderDiff !== 0 ? orderDiff : a.edge.id.localeCompare(b.edge.id);
        });
    }

    const builder = newBuilder(model);
    for (const candidate of orderedRootCandidates(model, startId)) {
        if (builder.parentById.has(candidate)) continue;
        addRoot(builder, candidate);
        const queue = [candidate];
        for (let head = 0; head < queue.length; head += 1) {
            const current = queue[head];
            for (const { edge, otherId } of neighbors.get(current) ?? []) {
                if (builder.parentById.has(otherId)) continue;
                addTreeEdge(builder, edge.id, current, otherId, edge.weight);
                queue.push(otherId);
            }
        }
    }
    return builder;
}

function isAncestor(
    parentById: ReadonlyMap<GraphNodeId, GraphNodeId | null>,
    maybeAncestor: GraphNodeId,
    nodeId: GraphNodeId,
): boolean {
    let current = parentById.get(nodeId) ?? null;
    const seen = new Set<GraphNodeId>();
    while (current && !seen.has(current)) {
        if (current === maybeAncestor) return true;
        seen.add(current);
        current = parentById.get(current) ?? null;
    }
    return false;
}

function classifyNonTreeEdges(
    model: GraphModel,
    method: GraphToTreeMethod,
    builder: ForestBuilder,
): NonTreeEdge[] {
    const treeEdgeIds = new Set(builder.treeEdges.map((edge) => edge.edgeId));
    const result: NonTreeEdge[] = [];

    for (const edge of model.edges) {
        if (treeEdgeIds.has(edge.id)) continue;
        let kind: NonTreeEdgeKind;
        if (method === 'mst' || edge.source === edge.target) {
            kind = 'cycle';
        } else if (isAncestor(builder.parentById, edge.target, edge.source)) {
            kind = 'back';
        } else if (isAncestor(builder.parentById, edge.source, edge.target)) {
            // In an undirected DFS tree an ancestor edge is a back edge
            // whichever way it was stored; directed/BFS keep "forward".
            kind = method === 'dfs' && model.direction === 'undirected' ? 'back' : 'forward';
        } else {
            kind = 'cross';
        }
        result.push({
            edgeId: edge.id,
            sourceId: edge.source,
            targetId: edge.target,
            weight: edge.weight,
            kind,
        });
    }
    return result;
}

/**
 * Convert a graph to a spanning tree/forest. The input model is never
 * mutated, so the workspace can return to the original graph untouched.
 * An empty graph converts to an empty forest.
 */
export function convertGraphToTree(
    model: GraphModel,
    method: GraphToTreeMethod,
    startId: GraphNodeId | null,
): GraphToTreeResult {
    const builder = method === 'bfs'
        ? bfsForest(model, startId)
        : method === 'dfs'
            ? dfsForest(model, startId)
            : mstForest(model, startId);

    return {
        method,
        roots: builder.roots,
        parentById: builder.parentById,
        childrenById: builder.childrenById,
        treeEdges: builder.treeEdges,
        nonTreeEdges: classifyNonTreeEdges(model, method, builder),
        visitOrder: builder.visitOrder,
        totalWeight: builder.treeEdges.reduce((sum, edge) => sum + edge.weight, 0),
        nodeCount: model.nodes.length,
        directedTreatedAsUndirected: method === 'mst' && model.direction === 'directed',
    };
}
