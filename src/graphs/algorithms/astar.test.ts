import { describe, expect, it } from 'vitest';
import { runAstar } from './astar';
import { addEdge, addNode, createGraph } from '../core/model';
import { AlgorithmEvent, GraphModel, GraphNodeId } from '../core/types';
import {
    buildExampleGraph,
    dfsVsBfsExample,
    weightedShortcutsExample,
} from '../examples/search-examples';

function eventsOfType<T extends AlgorithmEvent['type']>(
    events: AlgorithmEvent[],
    type: T
): Extract<AlgorithmEvent, { type: T }>[] {
    return events.filter((event): event is Extract<AlgorithmEvent, { type: T }> => event.type === type);
}

function labelMap(model: GraphModel): Map<GraphNodeId, string> {
    return new Map(model.nodes.map((node) => [node.id, node.label]));
}

function labelsOf(model: GraphModel, ids: GraphNodeId[]): string[] {
    const labels = labelMap(model);
    return ids.map((id) => labels.get(id) ?? id);
}

function buildDirectedGraph(
    labels: string[],
    edges: Array<[string, string, number]>,
    heuristics?: Record<string, number>
): { model: GraphModel; idByLabel: Record<string, GraphNodeId> } {
    let model = createGraph('directed');
    const idByLabel: Record<string, GraphNodeId> = {};
    for (const label of labels) {
        const result = addNode(model, {
            x: 0,
            y: 0,
            label,
            ...(heuristics && label in heuristics ? { heuristic: heuristics[label] } : {}),
        });
        if (!result.ok) throw new Error(result.error);
        idByLabel[label] = result.nodeId;
        model = result.model;
    }
    for (const [from, to, weight] of edges) {
        const result = addEdge(model, idByLabel[from], idByLabel[to], weight);
        if (!result.ok) throw new Error(result.error);
        model = result.model;
    }
    return { model, idByLabel };
}

describe('A* search', () => {
    it('finds the optimal path with an admissible heuristic, no warnings', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const run = runAstar(model, idByLabel.A, idByLabel.D);

        expect(run.result.kind).toBe('path');
        if (run.result.kind !== 'path') return;
        expect(labelsOf(model, run.result.path)).toEqual(['A', 'C', 'B', 'D']);
        expect(run.result.cost).toBe(6);
        expect(run.result.costMetric).toBe('weights');

        // The heuristic on this example is admissible and consistent, so A*
        // must be silent — no advisories to show the user.
        expect(run.warnings).toBeUndefined();
    });

    it('carries g, h, and f through the frontier events', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const run = runAstar(model, idByLabel.A, idByLabel.D);

        // The start node pops first (f = 0 + h(A) = 5), then C with
        // g = 1, h = 5, f = 6 — ahead of B's f = 14.
        const popped = eventsOfType(run.events, 'frontier-popped');
        expect(popped[0].nodeId).toBe(idByLabel.A);
        expect(popped[0].f).toBe(5);
        const firstPop = popped[1];
        expect(firstPop.nodeId).toBe(idByLabel.C);
        expect(firstPop.g).toBe(1);
        expect(firstPop.h).toBe(5);
        expect(firstPop.f).toBe(6);
        expect(firstPop.message).toContain('f = 6');

        const pushes = eventsOfType(run.events, 'frontier-pushed');
        // pushes[0] is the start node itself: f = 0 + h(A) = 5.
        expect(pushes[0].nodeId).toBe(idByLabel.A);
        expect(pushes[0].f).toBe(5);
        // C is pushed during A's expansion with g 1 + h 5 = 6.
        const pushC = pushes.find((event) => event.nodeId === idByLabel.C);
        expect(pushC?.f).toBe(6);
        expect(pushC?.message).toContain('f = 6');
    });

    it('reopens a finalized node when an inconsistent heuristic hides a cheaper route', () => {
        // h(B) = 10 is wildly inconsistent: it claims B is 10 away from the
        // goal when the real cost is 2. A* pops C (f = 10) before B (f = 11),
        // finalizes C at g = 10, then B discovers the cheaper C (g = 2) and
        // reopens it — after which the true optimum is found.
        const { model, idByLabel } = buildDirectedGraph(
            ['A', 'B', 'C', 'D'],
            [['A', 'B', 1], ['A', 'C', 10], ['B', 'C', 1], ['C', 'D', 1]],
            { A: 0, B: 10, C: 0, D: 0 }
        );
        const run = runAstar(model, idByLabel.A, idByLabel.D);

        // Without reopening, A* would return A → C → D (cost 11). With it, the
        // true optimum A → B → C → D (cost 3) is found.
        expect(run.result.kind).toBe('path');
        if (run.result.kind !== 'path') return;
        expect(labelsOf(model, run.result.path)).toEqual(['A', 'B', 'C', 'D']);
        expect(run.result.cost).toBe(3);

        const reopened = eventsOfType(run.events, 'node-reopened');
        expect(reopened.length).toBeGreaterThanOrEqual(1);
        expect(reopened[0].nodeId).toBe(idByLabel.C);
        expect(reopened[0].g).toBe(2);
        expect(reopened[0].message).toContain('reopening');
    });

    it('warns about an inconsistent heuristic', () => {
        const { model, idByLabel } = buildDirectedGraph(
            ['A', 'B', 'C', 'D'],
            [['A', 'B', 1], ['A', 'C', 10], ['B', 'C', 1], ['C', 'D', 1]],
            { A: 0, B: 10, C: 0, D: 0 }
        );
        const run = runAstar(model, idByLabel.A, idByLabel.D);

        expect(run.warnings).toBeDefined();
        const inconsistent = run.warnings!.find((w) => w.includes('inconsistent'));
        expect(inconsistent).toBeDefined();
        expect(inconsistent).toContain('h(u) ≤ w + h(v)');
        expect(inconsistent).toContain('reopen');
    });

    it('warns when h(goal) is not zero', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        // Mutate D's heuristic to a non-zero value to simulate a user error.
        const mutated = {
            ...model,
            nodes: model.nodes.map((node) =>
                node.id === idByLabel.D ? { ...node, heuristic: 2 } : node
            ),
        };
        const run = runAstar(mutated, idByLabel.A, idByLabel.D);

        expect(run.warnings).toBeDefined();
        const goalWarning = run.warnings!.find((w) => w.includes('h(goal)'));
        expect(goalWarning).toBeDefined();
        expect(goalWarning).toContain('suboptimal');
    });

    it('warns when a node is missing its heuristic', () => {
        const { model, idByLabel } = buildDirectedGraph(
            ['A', 'B', 'C'],
            [['A', 'B', 1], ['B', 'C', 1]],
            { A: 5, B: 5 } // C has no heuristic
        );
        const run = runAstar(model, idByLabel.A, idByLabel.C);

        expect(run.warnings).toBeDefined();
        const missingWarning = run.warnings!.find((w) => w.includes('no heuristic value'));
        expect(missingWarning).toBeDefined();
        expect(missingWarning).toContain('C');
    });

    it('warns when a heuristic value is negative', () => {
        const { model, idByLabel } = buildDirectedGraph(
            ['A', 'B'],
            [['A', 'B', 1]],
            { A: 0, B: -1 }
        );
        const run = runAstar(model, idByLabel.A, idByLabel.B);

        expect(run.warnings).toBeDefined();
        const negativeWarning = run.warnings!.find((w) => w.includes('negative'));
        expect(negativeWarning).toBeDefined();
        expect(negativeWarning).toContain('B');
    });

    it('falls back to Dijkstra-like behavior when no heuristics are present', () => {
        // dfsVsBfsExample has no heuristic values; A* with h = 0 everywhere
        // should still find a correct path (same as Dijkstra).
        const { model, idByLabel } = buildExampleGraph(dfsVsBfsExample);
        const run = runAstar(model, idByLabel.A, idByLabel.E);

        expect(run.result.kind).toBe('path');
        if (run.result.kind !== 'path') return;
        expect(labelsOf(model, run.result.path)).toEqual(['A', 'B', 'D', 'E']);
        expect(run.result.cost).toBe(3);
        // Should have warned about every missing heuristic.
        expect(run.warnings!.length).toBe(model.nodes.length);
    });

    it('reports honest failure when the goal is unreachable', () => {
        const { model, idByLabel } = buildDirectedGraph(
            ['A', 'B', 'C'],
            [['A', 'B', 1]],
            { A: 0, B: 0, C: 0 }
        );
        const run = runAstar(model, idByLabel.A, idByLabel.C);

        expect(run.result.kind).toBe('failure');
        if (run.result.kind !== 'failure') return;
        expect(run.result.reason).toBe('no-path');
        expect(eventsOfType(run.events, 'run-completed')[0].outcome).toBe('exhausted');
    });

    it('handles a goal equal to the start node', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const run = runAstar(model, idByLabel.A, idByLabel.A);

        expect(run.result.kind).toBe('path');
        if (run.result.kind !== 'path') return;
        expect(run.result.cost).toBe(0);
        expect(labelsOf(model, run.result.path)).toEqual(['A']);
    });

    it('is deterministic: identical inputs produce identical event streams', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const first = runAstar(model, idByLabel.A, idByLabel.D).events;
        const second = runAstar(model, idByLabel.A, idByLabel.D).events;
        expect(second).toEqual(first);
    });
});
