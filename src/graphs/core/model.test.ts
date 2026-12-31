import { describe, expect, it } from 'vitest';
import {
    AdjacencyMap,
    addEdge,
    addNode,
    buildAdjacency,
    createGraph,
    generateLabel,
    graphStats,
    importGraph,
    moveNode,
    removeEdge,
    removeNode,
    setDirection,
    setEdgeWeight,
    setNodeGValue,
    setNodeHeuristic,
    setNodeLabel,
    setNodeValues,
} from './model';
import { GraphDirection, GraphModel, GraphNodeId } from './types';

function buildGraph(
    direction: GraphDirection,
    labels: string[],
    edges: Array<[string, string] | [string, string, number]> = []
): { model: GraphModel; idByLabel: Record<string, GraphNodeId> } {
    let model = createGraph(direction);
    const idByLabel: Record<string, GraphNodeId> = {};

    for (const label of labels) {
        const result = addNode(model, { x: 0, y: 0, label });
        if (!result.ok) throw new Error(result.error);
        idByLabel[label] = result.nodeId;
        model = result.model;
    }

    for (const [a, b, weight] of edges) {
        const result = addEdge(model, idByLabel[a], idByLabel[b], weight);
        if (!result.ok) throw new Error(result.error);
        model = result.model;
    }

    return { model, idByLabel };
}

function targetsOf(adjacency: AdjacencyMap, model: GraphModel, label: string): string[] {
    const node = model.nodes.find((current) => current.label === label)!;
    return (adjacency.get(node.id) ?? []).map((entry) =>
        model.nodes.find((current) => current.id === entry.targetId)!.label
    );
}

describe('graph model operations', () => {
    it('creates an empty undirected graph by default', () => {
        const model = createGraph();
        expect(model).toEqual({ nodes: [], edges: [], direction: 'undirected', nextOrder: 0 });
    });

    it('auto-labels nodes A, B, C and keeps label continuity after deletions', () => {
        let model = createGraph();
        const ids: GraphNodeId[] = [];
        for (let index = 0; index < 3; index += 1) {
            const result = addNode(model, { x: index, y: 0 });
            expect(result.ok).toBe(true);
            if (!result.ok) return;
            ids.push(result.nodeId);
            model = result.model;
        }

        expect(model.nodes.map((node) => node.label)).toEqual(['A', 'B', 'C']);

        model = removeNode(model, ids[1]);
        const added = addNode(model, { x: 9, y: 9 });
        expect(added.ok).toBe(true);
        if (!added.ok) return;
        // Creation order is never reused, so the new label is D, not B.
        expect(added.model.nodes.find((node) => node.id === added.nodeId)?.label).toBe('D');
    });

    it('generates Excel-style labels across the alphabet boundary', () => {
        expect(generateLabel(0)).toBe('A');
        expect(generateLabel(25)).toBe('Z');
        expect(generateLabel(26)).toBe('AA');
        expect(generateLabel(27)).toBe('AB');
        expect(generateLabel(51)).toBe('AZ');
        expect(generateLabel(52)).toBe('BA');
    });

    it('rejects duplicate and empty labels without touching the model', () => {
        const { model } = buildGraph('undirected', ['A', 'B']);
        const duplicate = addNode(model, { x: 0, y: 0, label: 'A' });
        expect(duplicate.ok).toBe(false);
        const empty = addNode(model, { x: 0, y: 0, label: '  ' });
        expect(empty.ok).toBe(false);
        expect(model.nodes).toHaveLength(2);
    });

    it('removes incident edges when a node is removed', () => {
        const { model, idByLabel } = buildGraph('undirected', ['A', 'B', 'C'], [
            ['A', 'B', 2],
            ['B', 'C', 3],
        ]);
        const next = removeNode(model, idByLabel.B);
        expect(next.nodes.map((node) => node.label)).toEqual(['A', 'C']);
        expect(next.edges).toHaveLength(0);
    });

    it('returns the same reference for unknown node ids', () => {
        const { model } = buildGraph('undirected', ['A']);
        expect(removeNode(model, 'missing')).toBe(model);
        expect(moveNode(model, 'missing', 5, 5)).toBe(model);
    });

    it('rejects self-loops, dangling endpoints, and non-finite weights', () => {
        const { model, idByLabel } = buildGraph('undirected', ['A', 'B']);
        expect(addEdge(model, idByLabel.A, idByLabel.A).ok).toBe(false);
        expect(addEdge(model, idByLabel.A, 'missing').ok).toBe(false);
        expect(addEdge(model, idByLabel.A, idByLabel.B, Number.NaN).ok).toBe(false);
        expect(model.edges).toHaveLength(0);
    });

    it('treats an undirected pair as one edge but allows opposite directed edges', () => {
        const undirected = buildGraph('undirected', ['A', 'B'], [['A', 'B', 1]]);
        expect(addEdge(undirected.model, undirected.idByLabel.B, undirected.idByLabel.A, 4).ok).toBe(false);

        const directed = buildGraph('directed', ['A', 'B']);
        const forward = addEdge(directed.model, directed.idByLabel.A, directed.idByLabel.B, 4);
        expect(forward.ok).toBe(true);
        if (!forward.ok) return;
        const backward = addEdge(forward.model, directed.idByLabel.B, directed.idByLabel.A, 4);
        expect(backward.ok).toBe(true);
    });

    it('defaults edge weights to 1 and updates them immutably', () => {
        const { model, idByLabel } = buildGraph('undirected', ['A', 'B'], [['A', 'B']]);
        expect(model.edges[0].weight).toBe(1);

        const weighted = setEdgeWeight(model, model.edges[0].id, 2.5);
        expect(weighted.ok).toBe(true);
        if (!weighted.ok) return;
        expect(weighted.model.edges[0].weight).toBe(2.5);
        expect(model.edges[0].weight).toBe(1);
        expect(setEdgeWeight(model, model.edges[0].id, Number.POSITIVE_INFINITY).ok).toBe(false);
        expect(removeEdge(model, model.edges[0].id).edges).toHaveLength(0);
        expect(idByLabel.A).toBeDefined();
    });

    it('edits labels and heuristics with validation', () => {
        const { model, idByLabel } = buildGraph('undirected', ['A', 'B']);

        const renamed = setNodeLabel(model, idByLabel.A, 'Start');
        expect(renamed.ok).toBe(true);
        expect(setNodeLabel(model, idByLabel.A, 'B').ok).toBe(false);
        expect(setNodeLabel(model, idByLabel.A, '   ').ok).toBe(false);

        const withHeuristic = setNodeHeuristic(model, idByLabel.A, 4.5);
        expect(withHeuristic.ok).toBe(true);
        if (!withHeuristic.ok) return;
        expect(withHeuristic.model.nodes[0].heuristic).toBe(4.5);
        expect(setNodeHeuristic(withHeuristic.model, idByLabel.A, Number.NaN).ok).toBe(false);

        const cleared = setNodeHeuristic(withHeuristic.model, idByLabel.A, undefined);
        expect(cleared.ok).toBe(true);
        if (!cleared.ok) return;
        expect('heuristic' in cleared.model.nodes[0]).toBe(false);
    });

    it('edits the entered g(n) with validation, alone and with h(n)', () => {
        const { model, idByLabel } = buildGraph('undirected', ['A', 'B']);

        const withG = setNodeGValue(model, idByLabel.A, 3.5);
        expect(withG.ok).toBe(true);
        if (!withG.ok) return;
        expect(withG.model.nodes[0].gValue).toBe(3.5);
        expect(setNodeGValue(model, idByLabel.A, -1).ok).toBe(false);
        expect(setNodeGValue(model, idByLabel.A, Number.NaN).ok).toBe(false);

        const both = setNodeValues(withG.model, idByLabel.A, { gValue: 4, heuristic: 2 });
        expect(both.ok).toBe(true);
        if (!both.ok) return;
        expect(both.model.nodes[0]).toMatchObject({ gValue: 4, heuristic: 2 });

        // Clearing one value leaves the other untouched.
        const clearedG = setNodeValues(both.model, idByLabel.A, { gValue: undefined, heuristic: 2 });
        expect(clearedG.ok).toBe(true);
        if (!clearedG.ok) return;
        expect('gValue' in clearedG.model.nodes[0]).toBe(false);
        expect(clearedG.model.nodes[0].heuristic).toBe(2);
    });

    it('is pure: operations never mutate the input model', () => {
        const { model, idByLabel } = buildGraph('undirected', ['A', 'B'], [['A', 'B', 1]]);
        const snapshot = structuredClone(model);

        addNode(model, { x: 0, y: 0, label: 'C' });
        removeNode(model, idByLabel.A);
        addEdge(model, idByLabel.A, idByLabel.B, 9);
        setEdgeWeight(model, model.edges[0].id, 9);
        moveNode(model, idByLabel.A, 100, 100);

        expect(model).toEqual(snapshot);
    });

    it('deep-clones through importGraph', () => {
        const { model } = buildGraph('undirected', ['A']);
        const clone = importGraph(model);
        expect(clone).toEqual(model);
        expect(clone).not.toBe(model);
        expect(clone.nodes).not.toBe(model.nodes);
        clone.nodes[0].label = 'mutated';
        expect(model.nodes[0].label).toBe('A');
    });

    it('switches direction and reports stats', () => {
        const { model } = buildGraph('undirected', ['A', 'B'], [['A', 'B', 2]]);
        const directed = setDirection(model, 'directed');
        expect(directed.direction).toBe('directed');
        expect(model.direction).toBe('undirected');
        expect(graphStats(model)).toEqual({ nodeCount: 2, edgeCount: 1, direction: 'undirected' });
    });
});

describe('adjacency construction', () => {
    it('lists undirected edges in both directions with the same weight', () => {
        const { model } = buildGraph('undirected', ['A', 'B'], [['A', 'B', 3]]);
        const adjacency = buildAdjacency(model);
        expect(targetsOf(adjacency, model, 'A')).toEqual(['B']);
        expect(targetsOf(adjacency, model, 'B')).toEqual(['A']);
        const nodeB = model.nodes.find((node) => node.label === 'B')!;
        expect(adjacency.get(nodeB.id)?.[0].weight).toBe(3);
    });

    it('lists directed edges only from source to target', () => {
        const { model } = buildGraph('directed', ['A', 'B'], [['A', 'B', 3]]);
        const adjacency = buildAdjacency(model);
        expect(targetsOf(adjacency, model, 'A')).toEqual(['B']);
        expect(targetsOf(adjacency, model, 'B')).toEqual([]);
    });

    it('sorts neighbors by target creation order regardless of edge insertion order', () => {
        // Insert the A→C edge before the A→B edge; adjacency must still be B, C.
        const { model, idByLabel } = buildGraph('undirected', ['A', 'B', 'C']);
        const withC = addEdge(model, idByLabel.A, idByLabel.C, 1);
        expect(withC.ok).toBe(true);
        if (!withC.ok) return;
        const withB = addEdge(withC.model, idByLabel.A, idByLabel.B, 1);
        expect(withB.ok).toBe(true);
        if (!withB.ok) return;

        const adjacency = buildAdjacency(withB.model);
        expect(targetsOf(adjacency, withB.model, 'A')).toEqual(['B', 'C']);
    });
});
