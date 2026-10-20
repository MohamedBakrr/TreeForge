import { describe, expect, it } from 'vitest';
import { buildGameTree } from './game-tree';
import { validateGameTree } from '../validation';

describe('buildGameTree', () => {
    it('wires ids, parents, and left-to-right child order from specs', () => {
        const result = buildGameTree([
            { label: 'R', player: 'max', children: ['A', 'B'] },
            { label: 'A', player: 'min', utility: 3, children: [] },
            { label: 'B', player: 'min', utility: 5, children: [] },
        ]);
        expect(result.ok).toBe(true);
        if (!result.ok) return;

        const { tree, idByLabel } = result;
        expect(tree.rootId).toBe('g0');
        expect(idByLabel).toEqual({ R: 'g0', A: 'g1', B: 'g2' });

        const root = tree.nodes[0];
        expect(root.childrenIds).toEqual(['g1', 'g2']); // array order is the tie policy
        expect(tree.nodes[1].parentId).toBe('g0');
        expect(tree.nodes[2].parentId).toBe('g0');
        expect(tree.nodes[1].utility).toBe(3);
        expect(tree.nodes[0].utility).toBeUndefined();
    });

    it('produces trees that satisfy validateGameTree', () => {
        const result = buildGameTree([
            { label: 'R', player: 'max', children: ['A'] },
            { label: 'A', player: 'min', children: ['L'] },
            { label: 'L', player: 'max', utility: 1, children: [] },
        ]);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(validateGameTree(result.tree).ok).toBe(true);
    });

    it('is deterministic: the same spec builds an identical tree', () => {
        const specs = [
            { label: 'R', player: 'max' as const, children: ['A'] },
            { label: 'A', player: 'min' as const, utility: 2, children: [] },
        ];
        const first = buildGameTree(specs);
        const second = buildGameTree(specs);
        expect(first.ok && second.ok).toBe(true);
        if (!first.ok || !second.ok) return;
        expect(second.tree).toEqual(first.tree);
    });

    it('rejects an empty spec list', () => {
        const result = buildGameTree([]);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error).toContain('at least a root');
    });

    it('rejects an empty label', () => {
        const result = buildGameTree([
            { label: 'R', player: 'max', children: [' '] },
            { label: ' ', player: 'min', utility: 1, children: [] },
        ]);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error).toContain('empty label');
    });

    it('rejects duplicate labels', () => {
        const result = buildGameTree([
            { label: 'R', player: 'max', children: ['A'] },
            { label: 'A', player: 'min', utility: 1, children: [] },
            { label: 'A', player: 'min', utility: 2, children: [] },
        ]);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error).toContain('Duplicate node label A');
    });

    it('rejects a reference to an unknown child', () => {
        const result = buildGameTree([
            { label: 'R', player: 'max', children: ['X'] },
        ]);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error).toContain('unknown child (X)');
    });

    it('rejects a leaf without a utility (via validateGameTree)', () => {
        const result = buildGameTree([
            { label: 'R', player: 'max', children: ['A'] },
            { label: 'A', player: 'min', children: [] },
        ]);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error).toContain('needs a utility');
    });

    it('rejects an internal node carrying a utility (via validateGameTree)', () => {
        const result = buildGameTree([
            { label: 'R', player: 'max', utility: 7, children: ['A'] },
            { label: 'A', player: 'min', utility: 1, children: [] },
        ]);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error).toContain('must not carry a utility');
    });
});
