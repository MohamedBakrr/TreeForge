import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from '../core/model';
import { GraphDirection, GraphModel } from '../core/types';
import { convertGraphToTree } from './graphToTree';

/** Build a model from labels + [from, to, weight] edges; returns id lookup. */
function buildGraph(
    labels: string[],
    edges: Array<[string, string, number]>,
    direction: GraphDirection = 'undirected',
): { model: GraphModel; id: Record<string, string> } {
    let model = createGraph(direction);
    const id: Record<string, string> = {};
    labels.forEach((label, index) => {
        const result = addNode(model, { x: index * 100, y: 0, label });
        if (!result.ok) throw new Error(result.error);
        id[label] = result.nodeId;
        model = result.model;
    });
    for (const [from, to, weight] of edges) {
        const result = addEdge(model, id[from], id[to], weight);
        if (!result.ok) throw new Error(result.error);
        model = result.model;
    }
    return { model, id };
}

const labelsOf = (model: GraphModel, ids: string[]) =>
    ids.map((nodeId) => model.nodes.find((node) => node.id === nodeId)?.label);

describe('convertGraphToTree', () => {
    it('builds a BFS spanning tree from the chosen start', () => {
        const { model, id } = buildGraph(
            ['A', 'B', 'C', 'D', 'E'],
            [['A', 'B', 1], ['A', 'C', 1], ['B', 'D', 1], ['C', 'D', 1], ['D', 'E', 1]],
        );
        const result = convertGraphToTree(model, 'bfs', id.A);

        expect(labelsOf(model, result.roots)).toEqual(['A']);
        expect(labelsOf(model, result.visitOrder)).toEqual(['A', 'B', 'C', 'D', 'E']);
        expect(labelsOf(model, result.childrenById.get(id.A)!)).toEqual(['B', 'C']);
        expect(labelsOf(model, result.childrenById.get(id.B)!)).toEqual(['D']);
        expect(result.treeEdges).toHaveLength(4);
        expect(result.nonTreeEdges).toHaveLength(1);
        expect(result.nonTreeEdges[0]).toMatchObject({
            sourceId: id.C,
            targetId: id.D,
            kind: 'cross',
        });
        expect(result.totalWeight).toBe(4);
    });

    it('builds a DFS spanning tree and classifies the leftover edge as back', () => {
        const { model, id } = buildGraph(
            ['A', 'B', 'C', 'D'],
            [['A', 'B', 1], ['B', 'C', 1], ['C', 'D', 1], ['A', 'D', 1]],
        );
        const result = convertGraphToTree(model, 'dfs', id.A);

        expect(labelsOf(model, result.visitOrder)).toEqual(['A', 'B', 'C', 'D']);
        expect(labelsOf(model, result.childrenById.get(id.A)!)).toEqual(['B']);
        expect(labelsOf(model, result.childrenById.get(id.C)!)).toEqual(['D']);
        expect(result.nonTreeEdges).toHaveLength(1);
        expect(result.nonTreeEdges[0].kind).toBe('back');
    });

    it('roots every disconnected component as its own tree in a forest', () => {
        const { model, id } = buildGraph(
            ['A', 'B', 'C', 'D', 'E'],
            [['A', 'B', 2], ['C', 'D', 3]],
        );
        const result = convertGraphToTree(model, 'bfs', id.C);

        // Start component first, then the rest in node creation order.
        expect(labelsOf(model, result.roots)).toEqual(['C', 'A', 'E']);
        expect(result.treeEdges).toHaveLength(2);
        expect(result.parentById.get(id.E)).toBeNull();
        expect(result.visitOrder).toHaveLength(5);
    });

    it('follows edge direction for BFS/DFS, foresting unreachable nodes', () => {
        const { model, id } = buildGraph(
            ['A', 'B', 'C'],
            [['B', 'A', 1], ['B', 'C', 1]],
            'directed',
        );
        const result = convertGraphToTree(model, 'bfs', id.A);
        expect(labelsOf(model, result.roots)).toEqual(['A', 'B']);
        expect(labelsOf(model, result.childrenById.get(id.B)!)).toEqual(['C']);
        // B → A crosses between trees.
        expect(result.nonTreeEdges).toHaveLength(1);
        expect(result.nonTreeEdges[0].kind).toBe('cross');
    });

    it('classifies directed DFS forward and back edges', () => {
        const { model, id } = buildGraph(
            ['A', 'B', 'C'],
            [['A', 'B', 1], ['B', 'C', 1], ['A', 'C', 1], ['C', 'A', 1]],
            'directed',
        );
        const result = convertGraphToTree(model, 'dfs', id.A);
        const kinds = new Map(result.nonTreeEdges.map((edge) => [
            `${model.nodes.find((n) => n.id === edge.sourceId)?.label}->${model.nodes.find((n) => n.id === edge.targetId)?.label}`,
            edge.kind,
        ]));
        expect(kinds.get('A->C')).toBe('forward');
        expect(kinds.get('C->A')).toBe('back');
    });

    it('computes the MST with Kruskal and reports its cost', () => {
        const { model, id } = buildGraph(
            ['A', 'B', 'C', 'D'],
            [['A', 'B', 1], ['B', 'C', 2], ['A', 'C', 5], ['C', 'D', 1], ['B', 'D', 4]],
        );
        const result = convertGraphToTree(model, 'mst', id.A);

        expect(result.totalWeight).toBe(4); // A-B (1) + C-D (1) + B-C (2)
        expect(result.treeEdges.map((edge) => edge.weight).sort()).toEqual([1, 1, 2]);
        expect(labelsOf(model, result.roots)).toEqual(['A']);
        expect(result.nonTreeEdges).toHaveLength(2);
        expect(result.nonTreeEdges.every((edge) => edge.kind === 'cycle')).toBe(true);
        expect(result.directedTreatedAsUndirected).toBe(false);
    });

    it('roots an MST forest per component, honoring the start node', () => {
        const { model, id } = buildGraph(
            ['A', 'B', 'C', 'D'],
            [['A', 'B', 7], ['C', 'D', 3]],
        );
        const result = convertGraphToTree(model, 'mst', id.D);
        expect(labelsOf(model, result.roots)).toEqual(['D', 'A']);
        expect(labelsOf(model, result.childrenById.get(id.D)!)).toEqual(['C']);
        expect(result.totalWeight).toBe(10);
    });

    it('treats directed edges as undirected for MST and flags it', () => {
        const { model, id } = buildGraph(
            ['A', 'B', 'C'],
            [['B', 'A', 1], ['C', 'B', 2], ['A', 'C', 9]],
            'directed',
        );
        const result = convertGraphToTree(model, 'mst', id.A);
        expect(result.directedTreatedAsUndirected).toBe(true);
        expect(result.totalWeight).toBe(3);
        expect(labelsOf(model, result.roots)).toEqual(['A']);
        expect(labelsOf(model, result.visitOrder)).toEqual(['A', 'B', 'C']);
    });

    it('is deterministic on weight ties and never mutates the model', () => {
        const { model, id } = buildGraph(
            ['A', 'B', 'C'],
            [['A', 'B', 1], ['A', 'C', 1], ['B', 'C', 1]],
        );
        const snapshot = JSON.stringify(model);
        const first = convertGraphToTree(model, 'mst', id.A);
        const second = convertGraphToTree(model, 'mst', id.A);
        expect(first.treeEdges).toEqual(second.treeEdges);
        expect(labelsOf(model, first.childrenById.get(id.A)!)).toEqual(['B', 'C']);
        expect(JSON.stringify(model)).toBe(snapshot);
    });

    it('handles empty and single-node graphs', () => {
        const empty = convertGraphToTree(createGraph(), 'bfs', null);
        expect(empty.roots).toEqual([]);
        expect(empty.treeEdges).toEqual([]);
        expect(empty.totalWeight).toBe(0);

        const { model, id } = buildGraph(['A'], []);
        const single = convertGraphToTree(model, 'mst', id.A);
        expect(single.roots).toEqual([id.A]);
        expect(single.childrenById.get(id.A)).toEqual([]);
    });

    it('falls back to node order when the start id is missing', () => {
        const { model } = buildGraph(['A', 'B'], [['A', 'B', 1]]);
        const result = convertGraphToTree(model, 'dfs', 'does-not-exist');
        expect(labelsOf(model, result.roots)).toEqual(['A']);
    });
});
