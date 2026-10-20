import { describe, expect, it } from 'vitest';
import { runDijkstra } from './dijkstra';
import { AlgorithmEvent, GraphModel, GraphNodeId } from '../core/types';
import {
    buildExampleGraph,
    disconnectedExample,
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

describe("Dijkstra's algorithm", () => {
    it('settles the minimum distance to every node in one run', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const run = runDijkstra(model, idByLabel.A, null);

        expect(run.result.kind).toBe('distances');
        if (run.result.kind !== 'distances') return;

        const labels = labelMap(model);
        for (const [nodeId, distance] of run.result.distances) {
            const expected: Record<string, number> = { A: 0, B: 2, C: 1, D: 6 };
            expect(distance).toBe(expected[labels.get(nodeId)!]);
        }
        expect(run.result.distances.size).toBe(model.nodes.length);
    });

    it('uses Number.POSITIVE_INFINITY for unreachable vertices, never omission', () => {
        const { model, idByLabel } = buildExampleGraph(disconnectedExample);
        const run = runDijkstra(model, idByLabel.A, null);

        expect(run.result.kind).toBe('distances');
        if (run.result.kind !== 'distances') return;
        expect(run.result.distances.get(idByLabel.A)).toBe(0);
        expect(run.result.distances.get(idByLabel.B)).toBe(1);
        expect(run.result.distances.get(idByLabel.C)).toBe(Number.POSITIVE_INFINITY);
        expect(run.result.distances.get(idByLabel.D)).toBe(Number.POSITIVE_INFINITY);

        const completed = eventsOfType(run.events, 'run-completed');
        expect(completed[0].outcome).toBe('distances-complete');
        expect(completed[0].message).toContain('unreachable');
    });

    it('annotates a goal but still runs to completion', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const run = runDijkstra(model, idByLabel.A, idByLabel.D);

        const goalEvents = eventsOfType(run.events, 'goal-reached');
        expect(goalEvents).toHaveLength(1);
        expect(goalEvents[0].nodeId).toBe(idByLabel.D);
        expect(goalEvents[0].cost).toBe(6);
        expect(goalEvents[0].message).toContain('continues');

        const reconstructed = eventsOfType(run.events, 'path-reconstructed');
        expect(reconstructed).toHaveLength(1);
        expect(labelsOf(model, reconstructed[0].path)).toEqual(['A', 'C', 'B', 'D']);

        // The result is still a complete distance table, not a path.
        expect(run.result.kind).toBe('distances');
        expect(eventsOfType(run.events, 'run-completed')[0].outcome).toBe('distances-complete');
    });

    it('records predecessors so the goal path is derivable', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const run = runDijkstra(model, idByLabel.A, null);

        expect(run.result.kind).toBe('distances');
        if (run.result.kind !== 'distances') return;
        const labels = labelMap(model);
        expect(labels.get(run.result.predecessors.get(idByLabel.B)!)).toBe('C');
        expect(labels.get(run.result.predecessors.get(idByLabel.D)!)).toBe('B');
        expect(run.result.predecessors.get(idByLabel.A)).toBeNull();
    });

    it('finalizes nodes in increasing distance order', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const run = runDijkstra(model, idByLabel.A, null);

        const finalized = eventsOfType(run.events, 'node-finalized');
        expect(finalized.map((event) => event.distance)).toEqual([0, 1, 2, 6]);
    });

    it('reports an unreachable goal in the completion message', () => {
        const { model, idByLabel } = buildExampleGraph(disconnectedExample);
        const run = runDijkstra(model, idByLabel.A, idByLabel.D);

        const goalEvents = eventsOfType(run.events, 'goal-reached');
        expect(goalEvents).toHaveLength(0);
        const completed = eventsOfType(run.events, 'run-completed');
        expect(completed[0].message).toContain('NOT reachable');

        expect(run.result.kind).toBe('distances');
        if (run.result.kind !== 'distances') return;
        expect(run.result.distances.get(idByLabel.D)).toBe(Number.POSITIVE_INFINITY);
    });

    it('handles a goal equal to the source', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const run = runDijkstra(model, idByLabel.A, idByLabel.A);

        const goalEvents = eventsOfType(run.events, 'goal-reached');
        expect(goalEvents).toHaveLength(1);
        expect(goalEvents[0].cost).toBe(0);
        expect(run.result.kind).toBe('distances');
    });

    it('is deterministic: identical inputs produce identical event streams', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const first = runDijkstra(model, idByLabel.A, null).events;
        const second = runDijkstra(model, idByLabel.A, null).events;
        expect(second).toEqual(first);
    });
});
