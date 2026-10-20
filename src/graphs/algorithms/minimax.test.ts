import { describe, expect, it } from 'vitest';
import { runMinimax } from './minimax';
import { buildGameTree } from '../core/game-tree';
import { AlgorithmEvent, GameTreeModel } from '../core/types';
import {
    buildGameExample,
    pruningShowcaseExample,
    samePlayerLevelsExample,
    minimaxWorkhorseExample,
} from '../examples/game-examples';

function eventsOfType<T extends AlgorithmEvent['type']>(
    events: AlgorithmEvent[],
    type: T
): Extract<AlgorithmEvent, { type: T }>[] {
    return events.filter((event): event is Extract<AlgorithmEvent, { type: T }> => event.type === type);
}

describe('minimax', () => {
    it('propagates leaf utilities up to the correct root value', () => {
        const { tree, idByLabel } = buildGameExample(minimaxWorkhorseExample);
        const run = runMinimax(tree);

        expect(run.result.kind).toBe('game');
        expect(run.result.rootValue).toBe(2); // max(min(3,5,2), min(9,1,4), min(7,2))

        // Every internal node carries its propagated value.
        const propagated = eventsOfType(run.events, 'value-propagated');
        const valueByLabel = new Map(
            propagated.map((event) => [tree.nodes.find((n) => n.id === event.nodeId)!.label, event.value])
        );
        expect(valueByLabel.get('A')).toBe(2);
        expect(valueByLabel.get('B')).toBe(1);
        expect(valueByLabel.get('C')).toBe(2);
        expect(valueByLabel.get('R')).toBe(2);
        expect(idByLabel.R).toBeDefined();
    });

    it('breaks value ties by keeping the leftmost child', () => {
        // A and C both evaluate to 2; the leftmost (A) must win at R, and
        // within A the leftmost child achieving 2 (A3) completes the line.
        const { tree } = buildGameExample(minimaxWorkhorseExample);
        const run = runMinimax(tree);

        expect(run.result.bestPath).toHaveLength(3);
        const labels = run.result.bestPath.map((id) => tree.nodes.find((n) => n.id === id)!.label);
        expect(labels).toEqual(['R', 'A', 'A3']);
    });

    it('evaluates every leaf and prunes nothing', () => {
        const { tree } = buildGameExample(minimaxWorkhorseExample);
        const run = runMinimax(tree);

        expect(run.result.evaluatedLeaves).toBe(8); // all 8 leaves visited
        expect(run.result.prunedBranches).toBe(0);
        expect(eventsOfType(run.events, 'branch-pruned')).toHaveLength(0);
        expect(eventsOfType(run.events, 'leaf-evaluated')).toHaveLength(8);
    });

    it('emits move-selected matching the result, then decision-made', () => {
        const { tree } = buildGameExample(pruningShowcaseExample);
        const run = runMinimax(tree);

        const selected = eventsOfType(run.events, 'move-selected');
        expect(selected).toHaveLength(1);
        expect(selected[0].path).toEqual(run.result.bestPath);
        expect(selected[0].value).toBe(run.result.rootValue);
        expect(selected[0].message).toContain('R → A → C → C2');

        const completed = eventsOfType(run.events, 'run-completed');
        expect(completed).toHaveLength(1);
        expect(completed[0].outcome).toBe('decision-made');
    });

    it('handles a single-leaf game tree (root is a leaf)', () => {
        const result = buildGameTree([
            { label: 'Only', player: 'max', utility: 5, children: [] },
        ]);
        expect(result.ok).toBe(true);
        if (!result.ok) return;

        const run = runMinimax(result.tree);
        expect(run.result.rootValue).toBe(5);
        expect(run.result.bestPath).toEqual([result.tree.rootId]);
        expect(run.result.evaluatedLeaves).toBe(1);
        expect(eventsOfType(run.events, 'leaf-evaluated')).toHaveLength(1);
        // A leaf root never emits game-node-expanded.
        expect(eventsOfType(run.events, 'game-node-expanded')).toHaveLength(0);
    });

    it('warns about non-alternating levels but still decides', () => {
        const { tree } = buildGameExample(samePlayerLevelsExample);
        const run = runMinimax(tree);

        expect(run.warnings).toBeDefined();
        expect(run.warnings).toHaveLength(1);
        expect(run.warnings![0]).toContain('both belong to max');
        // The violation never blocks the decision.
        expect(run.result.rootValue).toBe(5);
        expect(run.result.kind).toBe('game');
    });

    it('is silent on warnings for well-formed alternating trees', () => {
        const { tree } = buildGameExample(minimaxWorkhorseExample);
        const run = runMinimax(tree);
        expect(run.warnings).toBeUndefined();
    });

    it('names MAX/MIN and depth in expansion events', () => {
        const { tree } = buildGameExample(minimaxWorkhorseExample);
        const run = runMinimax(tree);

        const expanded = eventsOfType(run.events, 'game-node-expanded');
        expect(expanded[0].player).toBe('max');
        expect(expanded[0].depth).toBe(0);
        expect(expanded[0].message).toContain('MAX');
        // All three MIN replies expand at depth 1.
        const depthOne = expanded.filter((event) => event.depth === 1);
        expect(depthOne).toHaveLength(3);
        expect(depthOne.every((event) => event.player === 'min')).toBe(true);
    });

    it('evaluates deep trees in post-order (children before parents)', () => {
        const { tree } = buildGameExample(pruningShowcaseExample);
        const run = runMinimax(tree);

        const order = eventsOfType(run.events, 'value-propagated').map((event) => event.nodeId);
        const indexOf = (label: string) =>
            order.indexOf(tree.nodes.find((n) => n.label === label)!.id);
        // C before A, D before A, A before R.
        expect(indexOf('C')).toBeLessThan(indexOf('A'));
        expect(indexOf('D')).toBeLessThan(indexOf('A'));
        expect(indexOf('A')).toBeLessThan(indexOf('R'));
    });

    it('is deterministic: identical inputs produce identical event streams', () => {
        const first = runMinimax(buildGameExample(pruningShowcaseExample).tree).events;
        const second = runMinimax(buildGameExample(pruningShowcaseExample).tree).events;
        expect(second).toEqual(first);
    });

    it('evaluates a hand-built tree without examples', () => {
        const result = buildGameTree([
            { label: 'R', player: 'max', children: ['A', 'B'] },
            { label: 'A', player: 'min', utility: 4, children: [] },
            { label: 'B', player: 'min', utility: 7, children: [] },
        ]);
        expect(result.ok).toBe(true);
        if (!result.ok) return;

        const tree: GameTreeModel = result.tree;
        const run = runMinimax(tree);
        expect(run.result.rootValue).toBe(7); // max(4, 7)
        const labels = run.result.bestPath.map((id) => tree.nodes.find((n) => n.id === id)!.label);
        expect(labels).toEqual(['R', 'B']);
    });
});
