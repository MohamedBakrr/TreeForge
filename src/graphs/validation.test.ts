import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from './core/model';
import {
    GameTreeModel,
    GraphModel,
    SearchConfig,
} from './core/types';
import {
    formatIssues,
    validateGameTree,
    validateGraphModel,
    validateRunConfig,
} from './validation';

function buildGraph(
    edges: Array<[string, string] | [string, string, number]>
): GraphModel {
    let model = createGraph('undirected');
    const ids: Record<string, string> = {};

    for (const label of ['A', 'B', 'C', 'D']) {
        const result = addNode(model, { x: 0, y: 0, label });
        if (!result.ok) throw new Error(result.error);
        ids[label] = result.nodeId;
        model = result.model;
    }

    for (const [a, b, weight] of edges) {
        const result = addEdge(model, ids[a], ids[b], weight);
        if (!result.ok) throw new Error(result.error);
        model = result.model;
    }

    return model;
}

function configFor(model: GraphModel, overrides: Partial<SearchConfig> & { algorithm: SearchConfig['algorithm'] }): SearchConfig {
    const node = (label: string) => model.nodes.find((current) => current.label === label)?.id ?? null;
    return {
        startId: node('A'),
        goalId: node('D'),
        ...overrides,
    };
}

function issueMessages(model: GraphModel, config: SearchConfig): string {
    return formatIssues(validateRunConfig(model, config));
}

function gameTree(
    nodes: Array<{
        id: string;
        label: string;
        player: 'max' | 'min';
        utility?: number;
        childrenIds?: string[];
        parentId?: string | null;
    }>
): GameTreeModel {
    return {
        rootId: nodes[0].id,
        nodes: nodes.map((entry) => ({
            parentId: null,
            childrenIds: [],
            ...entry,
        })),
    };
}

describe('validateGraphModel', () => {
    it('accepts a model built through the public operations', () => {
        const model = buildGraph([['A', 'B', 2]]);
        const result = validateGraphModel(model);
        expect(result.ok).toBe(true);
    });

    it('rejects non-finite coordinates and weights', () => {
        const model = buildGraph([['A', 'B', 2]]);
        expect(validateGraphModel({ ...model, nodes: [{ ...model.nodes[0], x: Number.NaN }, ...model.nodes.slice(1)] }).ok).toBe(false);

        // setEdgeWeight itself refuses non-finite values, so reach the schema layer directly.
        const infiniteWeightModel: GraphModel = {
            ...model,
            edges: model.edges.map((edge) => ({ ...edge, weight: Number.POSITIVE_INFINITY })),
        };
        expect(validateGraphModel(infiniteWeightModel).ok).toBe(false);
    });

    it('keeps negative weights a run-config concern, not a model concern', () => {
        const positive = buildGraph([['A', 'B', 1]]);
        const negativeEdgeModel: GraphModel = {
            ...positive,
            edges: positive.edges.map((edge) => ({ ...edge, weight: -3 })),
        };
        // The model layer stores what the user drew; the algorithm layer decides what it can run on.
        expect(validateGraphModel(negativeEdgeModel).ok).toBe(true);
        expect(issueMessages(negativeEdgeModel, configFor(negativeEdgeModel, { algorithm: 'ucs' })))
            .toContain('UCS requires non-negative edge weights');
    });

    it('rejects duplicate ids, labels, and orders', () => {
        const model = buildGraph([['A', 'B', 1]]);
        expect(validateGraphModel({
            ...model,
            nodes: [...model.nodes, { ...model.nodes[0] }],
        }).ok).toBe(false);

        expect(validateGraphModel({
            ...model,
            nodes: [...model.nodes, { ...model.nodes[1], id: 'other-id' }],
        }).ok).toBe(false);

        expect(validateGraphModel({
            ...model,
            nodes: [...model.nodes, { ...model.nodes[1], id: 'other-id', label: 'Z' }],
        }).ok).toBe(false);
    });

    it('rejects dangling endpoints, self-loops, and stale creation counters', () => {
        const model = buildGraph([['A', 'B', 1]]);
        expect(validateGraphModel({
            ...model,
            edges: [{ id: 'e1', source: model.nodes[0].id, target: 'ghost', weight: 1 }],
        }).ok).toBe(false);
        expect(validateGraphModel({
            ...model,
            edges: [{ id: 'e1', source: model.nodes[0].id, target: model.nodes[0].id, weight: 1 }],
        }).ok).toBe(false);
        expect(validateGraphModel({ ...model, nextOrder: 1 }).ok).toBe(false);
    });
});

describe('validateRunConfig', () => {
    const model = buildGraph([['A', 'B', 1], ['B', 'D', 2]]);

    it('accepts a minimal DFS configuration without a goal', () => {
        const goalless = configFor(model, { algorithm: 'dfs', goalId: null });
        expect(validateRunConfig(model, goalless)).toEqual([]);
    });

    it('requires a start node for every algorithm', () => {
        const messages = issueMessages(model, configFor(model, { algorithm: 'bfs', startId: null }));
        expect(messages).toContain('Select a start node');
    });

    it('requires a goal for UCS and A* but not for Dijkstra', () => {
        expect(issueMessages(model, configFor(model, { algorithm: 'ucs', goalId: null })))
            .toContain('Select a goal node to run UCS');
        expect(issueMessages(model, configFor(model, { algorithm: 'astar', goalId: null })))
            .toContain('Select a goal node to run ASTAR');
        expect(issueMessages(model, configFor(model, { algorithm: 'dijkstra', goalId: null }))).toBe('');
    });

    it('flags start or goal references that no longer exist', () => {
        expect(issueMessages(model, configFor(model, { algorithm: 'bfs', startId: 'ghost' })))
            .toContain('start node no longer exists');
        expect(issueMessages(model, configFor(model, { algorithm: 'bfs', goalId: 'ghost' })))
            .toContain('goal node no longer exists');
    });

    it('rejects negative weights only for algorithms that require non-negative weights', () => {
        const negative = buildGraph([['A', 'B', -2]]);
        const negativeMessages = issueMessages(negative, configFor(negative, { algorithm: 'ucs' }));
        expect(negativeMessages).toContain('UCS requires non-negative edge weights');
        expect(negativeMessages).toContain('A → B (-2)');
        expect(issueMessages(negative, configFor(negative, { algorithm: 'dijkstra' })))
            .toContain('requires non-negative');
        expect(issueMessages(negative, configFor(negative, { algorithm: 'dfs' }))).toBe('');
        expect(issueMessages(negative, configFor(negative, { algorithm: 'bfs' }))).toBe('');
    });

    it('requires a finite non-negative heuristic on every node for A*', () => {
        const missing = issueMessages(model, configFor(model, { algorithm: 'astar' }));
        expect(missing).toContain('heuristic h(n)');
        expect(missing).toContain('A* needs a heuristic');

        const negativeHeuristic = {
            ...model,
            nodes: model.nodes.map((node) => ({ ...node, heuristic: node.label === 'B' ? -1 : 1 })),
        };
        expect(issueMessages(negativeHeuristic, configFor(negativeHeuristic, { algorithm: 'astar' })))
            .toContain('non-negative');

        const complete = {
            ...model,
            nodes: model.nodes.map((node) => ({ ...node, heuristic: 0 })),
        };
        expect(issueMessages(complete, configFor(complete, { algorithm: 'astar' }))).toBe('');
    });

    it('groups negative entered g(n) values into one message for weighted algorithms', () => {
        const negativeG = {
            ...model,
            nodes: model.nodes.map((node) => ({
                ...node,
                heuristic: 0,
                ...(node.label === 'B' ? { gValue: -2 } : node.label === 'C' ? { gValue: -1 } : {}),
            })),
        };
        const messages = issueMessages(negativeG, configFor(negativeG, { algorithm: 'astar' }));
        expect(messages).toContain('g(n) values must be non-negative');
        expect(messages).toContain('B (g = -2)');
        expect(messages).toContain('C (g = -1)');
        // DFS ignores costs entirely, entered g(n) included.
        expect(issueMessages(negativeG, configFor(negativeG, { algorithm: 'dfs' }))).toBe('');
    });

    it('accepts stored graphs with and without entered g(n) values', () => {
        const withG = {
            ...model,
            nodes: model.nodes.map((node, index) => (index === 0 ? { ...node, gValue: 3 } : node)),
        };
        const parsed = validateGraphModel(JSON.parse(JSON.stringify(withG)) as unknown);
        expect(parsed.ok).toBe(true);
        if (parsed.ok) expect(parsed.value.nodes[0].gValue).toBe(3);
        // Pre-g(n) snapshots simply have no gValue key.
        expect(validateGraphModel(JSON.parse(JSON.stringify(model)) as unknown).ok).toBe(true);
    });

    it('rejects empty graphs and non-search algorithms', () => {
        const empty = createGraph();
        expect(issueMessages(empty, configFor(empty, { algorithm: 'bfs', startId: null, goalId: null })))
            .toContain('graph is empty');
        expect(issueMessages(model, configFor(model, { algorithm: 'minimax' })))
            .toContain('not a graph search algorithm');
    });
});

describe('validateGameTree', () => {
    const valid = gameTree([
        { id: 'root', label: 'Root', player: 'max', childrenIds: ['l', 'r'], parentId: null },
        { id: 'l', label: 'L', player: 'min', utility: 3, parentId: 'root' },
        { id: 'r', label: 'R', player: 'min', utility: 5, parentId: 'root' },
    ]);

    it('accepts a well-formed game tree and a single-node tree', () => {
        expect(validateGameTree(valid).ok).toBe(true);
        const single = gameTree([{ id: 'only', label: 'Only', player: 'max', utility: 7 }]);
        expect(validateGameTree(single).ok).toBe(true);
    });

    it('rejects leaves without utilities and internal nodes with utilities', () => {
        const missingUtility = gameTree([
            { id: 'root', label: 'Root', player: 'max', childrenIds: ['l'], parentId: null },
            { id: 'l', label: 'L', player: 'min', parentId: 'root' },
        ]);
        const missingResult = validateGameTree(missingUtility);
        expect(missingResult.ok).toBe(false);
        if (missingResult.ok) return;
        expect(formatIssues(missingResult.issues)).toContain('needs a utility value');

        const internalUtility = gameTree([
            { id: 'root', label: 'Root', player: 'max', utility: 1, childrenIds: ['l'], parentId: null },
            { id: 'l', label: 'L', player: 'min', utility: 3, parentId: 'root' },
        ]);
        const internalResult = validateGameTree(internalUtility);
        expect(internalResult.ok).toBe(false);
        if (internalResult.ok) return;
        expect(formatIssues(internalResult.issues)).toContain('must not carry a utility');
    });

    it('rejects non-finite utilities, dangling children, and broken back-pointers', () => {
        const nonFinite = gameTree([
            { id: 'root', label: 'Root', player: 'max', childrenIds: ['l'], parentId: null },
            { id: 'l', label: 'L', player: 'min', utility: Number.POSITIVE_INFINITY, parentId: 'root' },
        ]);
        expect(validateGameTree(nonFinite).ok).toBe(false);

        const dangling = gameTree([
            { id: 'root', label: 'Root', player: 'max', childrenIds: ['ghost'], parentId: null },
        ]);
        const danglingResult = validateGameTree(dangling);
        expect(danglingResult.ok).toBe(false);
        if (danglingResult.ok) return;
        expect(formatIssues(danglingResult.issues)).toContain('missing child');

        const brokenPointer = gameTree([
            { id: 'root', label: 'Root', player: 'max', childrenIds: ['l'], parentId: null },
            { id: 'l', label: 'L', player: 'min', utility: 3, parentId: 'somewhere-else' },
        ]);
        const pointerResult = validateGameTree(brokenPointer);
        expect(pointerResult.ok).toBe(false);
        if (pointerResult.ok) return;
        expect(formatIssues(pointerResult.issues)).toContain('does not point back');
    });

    it('rejects detached branches, root parents, and duplicate labels', () => {
        const detached = gameTree([
            { id: 'root', label: 'Root', player: 'max', utility: 0 },
            { id: 'orphan', label: 'Orphan', player: 'min', utility: 1 },
        ]);
        const detachedResult = validateGameTree(detached);
        expect(detachedResult.ok).toBe(false);
        if (detachedResult.ok) return;
        expect(formatIssues(detachedResult.issues)).toContain('not reachable from the root');

        const rootedChild = gameTree([
            { id: 'root', label: 'Root', player: 'max', utility: 0, parentId: 'l' },
            { id: 'l', label: 'L', player: 'min', utility: 1 },
        ]);
        expect(validateGameTree(rootedChild).ok).toBe(false);

        const duplicateLabels = gameTree([
            { id: 'root', label: 'Root', player: 'max', childrenIds: ['l'], parentId: null },
            { id: 'l', label: 'Root', player: 'min', utility: 3, parentId: 'root' },
        ]);
        expect(validateGameTree(duplicateLabels).ok).toBe(false);
    });
});
