import { describe, expect, it } from 'vitest';
import { runUcs } from '../../../graphs/algorithms/ucs';
import { starterGraph } from './customGraphStorage';

describe('starterGraph', () => {
    it('is a runnable weighted graph with heuristics for A*', () => {
        const model = starterGraph();
        expect(model.nodes).toHaveLength(6);
        expect(model.edges).toHaveLength(8);
        expect(model.nodes.every((node) => node.heuristic !== undefined)).toBe(true);

        const start = model.nodes.find((node) => node.label === 'A')!;
        const goal = model.nodes.find((node) => node.label === 'F')!;
        const run = runUcs(model, start.id, goal.id);
        expect(run.result.kind).toBe('path');
        if (run.result.kind === 'path') {
            expect(run.result.cost).toBeGreaterThan(0);
            expect(run.result.path[0]).toBe(start.id);
            expect(run.result.path[run.result.path.length - 1]).toBe(goal.id);
        }
    });
});
