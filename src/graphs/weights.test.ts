import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from './core/model';
import { GraphModel } from './core/types';
import { euclideanHeuristics, fillMissingHeuristics, manualF, missingHeuristicNodes, parseNodeValues, parseWeightInput } from './weights';

function graph(): { model: GraphModel; ids: Record<string, string> } {
    let model = createGraph('undirected');
    const ids: Record<string, string> = {};
    for (const [label, x, y, heuristic] of [['A', 0, 0, 5], ['B', 300, 0, undefined], ['C', 300, 400, undefined]] as const) {
        const result = addNode(model, { x, y, label, heuristic });
        if (!result.ok) throw new Error(result.error);
        ids[label] = result.nodeId;
        model = result.model;
    }
    const edge = addEdge(model, ids.A, ids.B, 3);
    if (!edge.ok) throw new Error(edge.error);
    return { model: edge.model, ids };
}

describe('graph weights helpers', () => {
    it('lists missing heuristics and fills only those', () => {
        const { model } = graph();
        expect(missingHeuristicNodes(model).map((n) => n.label)).toEqual(['B', 'C']);
        const filled = fillMissingHeuristics(model);
        expect(filled.nodes.map((n) => n.heuristic)).toEqual([5, 0, 0]);
        expect(fillMissingHeuristics(filled)).toBe(filled);
    });

    it('computes scaled euclidean heuristics with goal at zero', () => {
        const { model, ids } = graph();
        const next = euclideanHeuristics(model, ids.C);
        const byLabel = Object.fromEntries(next.nodes.map((n) => [n.label, n.heuristic]));
        // Cheapest ratio is 3/300 = 0.01 per px; A is 500px from C, B is 400px.
        expect(byLabel).toEqual({ A: 5, B: 4, C: 0 });
    });

    it('parses decimals and rejects bad input', () => {
        expect(parseWeightInput('2.5', 'edge')).toEqual({ ok: true, value: 2.5 });
        expect(parseWeightInput('-1', 'edge')).toEqual({ ok: true, value: -1 });
        expect(parseWeightInput('-1', 'heuristic').ok).toBe(false);
        expect(parseWeightInput('', 'edge').ok).toBe(false);
        expect(parseWeightInput('abc', 'heuristic').ok).toBe(false);
        expect(parseWeightInput('1.5', 'g')).toEqual({ ok: true, value: 1.5 });
        expect(parseWeightInput('-1', 'g').ok).toBe(false);
    });

    it('parses g(n) + h(n) together; empty clears either one', () => {
        expect(parseNodeValues('4', '2.5')).toEqual({ ok: true, gValue: 4, heuristic: 2.5 });
        expect(parseNodeValues('', '2')).toEqual({ ok: true, gValue: undefined, heuristic: 2 });
        expect(parseNodeValues('4', '  ')).toEqual({ ok: true, gValue: 4, heuristic: undefined });
        expect(parseNodeValues('', '')).toEqual({ ok: true, gValue: undefined, heuristic: undefined });
        const bad = parseNodeValues('-1', '2');
        expect(bad.ok).toBe(false);
        if (!bad.ok) expect(bad.error).toContain('g(n) must be non-negative');
    });

    it('computes manual f = g + h only when both values exist', () => {
        const base = { id: 'a', label: 'A', order: 0, x: 0, y: 0 };
        expect(manualF({ ...base, gValue: 4, heuristic: 2.5 })).toBe(6.5);
        expect(manualF({ ...base, gValue: 4 })).toBeUndefined();
        expect(manualF({ ...base, heuristic: 2 })).toBeUndefined();
        expect(manualF(base)).toBeUndefined();
    });
});
