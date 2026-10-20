import { describe, expect, it } from 'vitest';
import { runUcs } from './ucs';
import { addEdge, addNode, createGraph } from '../core/model';
import { AlgorithmEvent, GraphModel, GraphNodeId } from '../core/types';
import {
    buildExampleGraph,
    disconnectedExample,
    weightedShortcutsExample,
} from '../examples/search-examples';
import { deriveSearchTree } from '../search-tree';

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
    edges: Array<[string, string, number]>
): { model: GraphModel; idByLabel: Record<string, GraphNodeId> } {
    let model = createGraph('directed');
    const idByLabel: Record<string, GraphNodeId> = {};
    for (const label of labels) {
        const result = addNode(model, { x: 0, y: 0, label });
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

describe('uniform-cost search', () => {
    it('finds the least-weight path, not the fewest-edge path', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const run = runUcs(model, idByLabel.A, idByLabel.D);

        expect(run.result.kind).toBe('path');
        if (run.result.kind !== 'path') return;
        expect(labelsOf(model, run.result.path)).toEqual(['A', 'C', 'B', 'D']);
        expect(run.result.cost).toBe(6);
        expect(run.result.costMetric).toBe('weights');
    });

    it('finalizes costs and explains why they are final', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const run = runUcs(model, idByLabel.A, idByLabel.D);

        const finalized = eventsOfType(run.events, 'node-finalized');
        expect(finalized.map((event) => event.distance)).toEqual([0, 1, 2, 6]);
        expect(finalized[1].message).toContain('final');

        const goalEvents = eventsOfType(run.events, 'goal-reached');
        expect(goalEvents).toHaveLength(1);
        expect(goalEvents[0].cost).toBe(6);
    });

    it('discards stale entries and re-discovers the improved node', () => {
        // B pushes X at g = 6 first; C then improves X to g = 5, leaving a
        // stale X(6) entry that must be discarded when it surfaces.
        const { model, idByLabel } = buildDirectedGraph(
            ['A', 'B', 'C', 'X', 'E'],
            [['A', 'B', 1], ['A', 'C', 5], ['B', 'X', 5], ['C', 'X', 0], ['X', 'E', 10]]
        );
        const run = runUcs(model, idByLabel.A, idByLabel.E);

        expect(run.result.kind).toBe('path');
        if (run.result.kind !== 'path') return;
        expect(labelsOf(model, run.result.path)).toEqual(['A', 'C', 'X', 'E']);
        expect(run.result.cost).toBe(15);

        const stale = eventsOfType(run.events, 'node-skipped').filter((event) => event.reason === 'stale-entry');
        expect(stale).toHaveLength(1);
        expect(stale[0].nodeId).toBe(idByLabel.X);

        // Occurrence semantics: X was genuinely discovered twice, so the search
        // tree holds TWO X occurrences with different parents and costs.
        const tree = deriveSearchTree(run.events);
        const xOccurrences = tree.occurrenceIdsByGraphId.get(idByLabel.X) ?? [];
        expect(xOccurrences).toHaveLength(2);

        const [first, second] = xOccurrences.map((id) => tree.byOccurrenceId.get(id)!);
        expect(first.g).toBe(6);
        expect(first.parentOccurrenceId).toBe(tree.occurrenceIdsByGraphId.get(idByLabel.B)?.[0]);
        expect(second.g).toBe(5);
        expect(second.parentOccurrenceId).toBe(tree.occurrenceIdsByGraphId.get(idByLabel.C)?.[0]);
    });

    it('breaks equal-cost ties by insertion order (creation order)', () => {
        const { model, idByLabel } = buildDirectedGraph(
            ['A', 'B', 'C'],
            [['A', 'C', 1], ['A', 'B', 1]] // C's edge inserted first, but B has smaller order
        );
        const run = runUcs(model, idByLabel.A, idByLabel.C);

        // B and C both reach g = 1; B was pushed first among the g=1 entries
        // (neighbor iteration is by creation order: B before C), so B pops first.
        const popped = eventsOfType(run.events, 'frontier-popped');
        expect(labelsOf(model, popped.map((event) => event.nodeId))).toEqual(['A', 'B', 'C']);
    });

    it('reports honest failure when the goal is unreachable', () => {
        const { model, idByLabel } = buildExampleGraph(disconnectedExample);
        const run = runUcs(model, idByLabel.A, idByLabel.D);

        expect(run.result.kind).toBe('failure');
        if (run.result.kind !== 'failure') return;
        expect(run.result.reason).toBe('no-path');
        expect(labelsOf(model, run.result.explored)).toEqual(['A', 'B']);
        expect(eventsOfType(run.events, 'run-completed')[0].outcome).toBe('exhausted');
    });

    it('handles a goal equal to the start node', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const run = runUcs(model, idByLabel.A, idByLabel.A);
        expect(run.result.kind).toBe('path');
        if (run.result.kind !== 'path') return;
        expect(run.result.cost).toBe(0);
        expect(labelsOf(model, run.result.path)).toEqual(['A']);
    });

    it('accepts zero-weight edges (non-negative includes zero)', () => {
        const { model, idByLabel } = buildDirectedGraph(['A', 'B'], [['A', 'B', 0]]);
        const run = runUcs(model, idByLabel.A, idByLabel.B);
        expect(run.result.kind).toBe('path');
        if (run.result.kind !== 'path') return;
        expect(run.result.cost).toBe(0);
    });

    it('is deterministic: identical inputs produce identical event streams', () => {
        const { model, idByLabel } = buildExampleGraph(weightedShortcutsExample);
        const first = runUcs(model, idByLabel.A, idByLabel.D).events;
        const second = runUcs(model, idByLabel.A, idByLabel.D).events;
        expect(second).toEqual(first);
    });
});
