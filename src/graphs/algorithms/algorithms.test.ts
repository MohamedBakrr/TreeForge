import { describe, expect, it } from 'vitest';
import { runBfs } from './bfs';
import { runDfs } from './dfs';
import {
    AlgorithmEvent,
    FailureResult,
    GraphModel,
    PathResult,
    SearchResult,
    TraversalResult,
} from '../core/types';
import {
    buildExampleGraph,
    dfsVsBfsExample,
    disconnectedExample,
    cyclicTriangleExample,
} from '../examples/search-examples';

function labelsOf(model: GraphModel, ids: string[]): string[] {
    return ids.map((id) => model.nodes.find((node) => node.id === id)?.label ?? id);
}

function runExampleDfs(example: typeof dfsVsBfsExample, start: string, goal: string | null) {
    const { model, idByLabel } = buildExampleGraph(example);
    return { model, run: runDfs(model, idByLabel[start], goal ? idByLabel[goal] : null) };
}

function runExampleBfs(example: typeof dfsVsBfsExample, start: string, goal: string | null) {
    const { model, idByLabel } = buildExampleGraph(example);
    return { model, run: runBfs(model, idByLabel[start], goal ? idByLabel[goal] : null) };
}

function eventsOfType(events: AlgorithmEvent[], type: AlgorithmEvent['type']): AlgorithmEvent[] {
    return events.filter((event) => event.type === type);
}

describe('depth-first search', () => {
    it('produces the documented traversal order for the diamond example', () => {
        const { model, run } = runExampleDfs(dfsVsBfsExample, 'A', null);
        expect(run.result.kind).toBe('traversal');
        expect(labelsOf(model, (run.result as TraversalResult).order)).toEqual(['A', 'B', 'D', 'E', 'C']);
    });

    it('returns the DFS-discovered goal path, labeled as not necessarily shortest', () => {
        const { model, run } = runExampleDfs(dfsVsBfsExample, 'A', 'E');
        const result = run.result as PathResult;
        expect(result.kind).toBe('path');
        expect(labelsOf(model, result.path)).toEqual(['A', 'B', 'D', 'E']);
        expect(result.cost).toBe(3);
        expect(result.costMetric).toBe('edges');
        expect(run.events.some((event) =>
            event.type === 'path-reconstructed' && event.message.includes('not necessarily the shortest path')
        )).toBe(true);
    });

    it('terminates on cyclic graphs by skipping closed and pending nodes', () => {
        const { model, run } = runExampleDfs(cyclicTriangleExample, 'A', null);
        expect(labelsOf(model, (run.result as TraversalResult).order)).toEqual(['A', 'B', 'C']);

        const pops = eventsOfType(run.events, 'frontier-popped');
        expect(pops).toHaveLength(3);
        const skips = eventsOfType(run.events, 'node-skipped');
        expect(skips.length).toBeGreaterThan(0);
        // Every node is popped exactly once — the cycle never loops.
        const poppedIds = pops.map((event) => (event.type === 'frontier-popped' ? event.nodeId : ''));
        expect(new Set(poppedIds).size).toBe(poppedIds.length);
    });

    it('marks the reason for every skipped edge', () => {
        const { run } = runExampleDfs(dfsVsBfsExample, 'A', null);
        const skips = eventsOfType(run.events, 'node-skipped');
        const reasons = skips.map((event) => (event.type === 'node-skipped' ? event.reason : ''));
        expect(reasons).toContain('closed');
        expect(reasons).toContain('already-pending');
    });

    it('reports honest failure when the goal is unreachable', () => {
        const { model, run } = runExampleDfs(disconnectedExample, 'A', 'D');
        const result = run.result as FailureResult;
        expect(result.kind).toBe('failure');
        expect(result.reason).toBe('no-path');
        expect(labelsOf(model, result.explored)).toEqual(['A', 'B']);
        expect(run.events.some((event) =>
            event.type === 'run-completed' && event.outcome === 'exhausted'
        )).toBe(true);
    });

    it('handles a goal equal to the start node', () => {
        const { model, run } = runExampleDfs(dfsVsBfsExample, 'A', 'A');
        const result = run.result as PathResult;
        expect(result.kind).toBe('path');
        expect(labelsOf(model, result.path)).toEqual(['A']);
        expect(result.cost).toBe(0);
    });

    it('is deterministic: identical inputs produce identical event streams', () => {
        const { model, idByLabel } = buildExampleGraph(dfsVsBfsExample);
        const first = runDfs(model, idByLabel.A, idByLabel.E).events;
        const second = runDfs(model, idByLabel.A, idByLabel.E).events;
        expect(second).toEqual(first);
    });
});

describe('breadth-first search', () => {
    it('produces the level-order traversal of the diamond example', () => {
        const { model, run } = runExampleBfs(dfsVsBfsExample, 'A', null);
        expect(run.result.kind).toBe('traversal');
        expect(labelsOf(model, (run.result as TraversalResult).order)).toEqual(['A', 'B', 'C', 'D', 'E']);
    });

    it('returns a minimum-edge-count path and records levels in the events', () => {
        const { model, run } = runExampleBfs(dfsVsBfsExample, 'A', 'E');
        const result = run.result as PathResult;
        expect(labelsOf(model, result.path)).toEqual(['A', 'B', 'D', 'E']);
        expect(result.cost).toBe(3);

        const popDepths = run.events
            .filter((event) => event.type === 'frontier-popped')
            .map((event) => (event.type === 'frontier-popped' ? event.g : -1));
        expect(popDepths).toEqual([0, 1, 1, 2, 3]);
    });

    it('skips the second discovery of an already-queued node', () => {
        const { run } = runExampleBfs(dfsVsBfsExample, 'A', null);
        const skips = eventsOfType(run.events, 'node-skipped');
        const pendingSkip = skips.find((event) => event.type === 'node-skipped' && event.reason === 'already-pending');
        expect(pendingSkip).toBeDefined();
        expect(pendingSkip?.message).toContain('already queued');
    });

    it('fails honestly on the disconnected example', () => {
        const { model, run } = runExampleBfs(disconnectedExample, 'A', 'D');
        const result = run.result as FailureResult;
        expect(result.kind).toBe('failure');
        expect(labelsOf(model, result.explored)).toEqual(['A', 'B']);
    });

    it('is deterministic: identical inputs produce identical event streams', () => {
        const { model, idByLabel } = buildExampleGraph(dfsVsBfsExample);
        const first = runBfs(model, idByLabel.A, null).events;
        const second = runBfs(model, idByLabel.A, null).events;
        expect(second).toEqual(first);
    });
});

describe('dfs and bfs on the same graph', () => {
    it('expand the same nodes in different orders — the core teaching contrast', () => {
        const { model, idByLabel } = buildExampleGraph(dfsVsBfsExample);
        const dfs = runDfs(model, idByLabel.A, null).result as TraversalResult;
        const bfs = runBfs(model, idByLabel.A, null).result as TraversalResult;

        expect(dfs.order).not.toEqual(bfs.order);
        expect(labelsOf(model, dfs.order)).toEqual(['A', 'B', 'D', 'E', 'C']);
        expect(labelsOf(model, bfs.order)).toEqual(['A', 'B', 'C', 'D', 'E']);
        expect(idByLabel.A).toBeDefined();
    });

    it('visit every reachable node exactly once on both algorithms', () => {
        for (const run of [
            runExampleDfs(dfsVsBfsExample, 'A', null).run,
            runExampleBfs(dfsVsBfsExample, 'A', null).run,
        ]) {
            const order = (run.result as TraversalResult).order;
            expect(new Set(order).size).toBe(order.length);
        }
    });
});

// Guard against accidental signature drift in the shared result shape.
it('search results always carry a kind discriminator', () => {
    const results: SearchResult[] = [
        runExampleDfs(dfsVsBfsExample, 'A', null).run.result,
        runExampleBfs(dfsVsBfsExample, 'A', 'E').run.result,
        runExampleBfs(disconnectedExample, 'A', 'D').run.result,
    ];
    expect(results.map((result) => result.kind)).toEqual(['traversal', 'path', 'failure']);
});
