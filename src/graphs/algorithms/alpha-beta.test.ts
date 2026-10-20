import { describe, expect, it } from 'vitest';
import { runAlphaBeta } from './alpha-beta';
import { runMinimax } from './minimax';
import { buildGameTree } from '../core/game-tree';
import { AlgorithmEvent } from '../core/types';
import {
    buildGameExample,
    gameExamples,
    minimaxWorkhorseExample,
    pruningShowcaseExample,
    samePlayerLevelsExample,
} from '../examples/game-examples';

function eventsOfType<T extends AlgorithmEvent['type']>(
    events: AlgorithmEvent[],
    type: T
): Extract<AlgorithmEvent, { type: T }>[] {
    return events.filter((event): event is Extract<AlgorithmEvent, { type: T }> => event.type === type);
}

describe('alpha-beta pruning', () => {
    it('agrees with minimax on every example (value and best line)', () => {
        // The correctness contract: pruning never changes the decision.
        for (const example of gameExamples) {
            const { tree } = buildGameExample(example);
            const minimaxRun = runMinimax(tree);
            const alphaBetaRun = runAlphaBeta(tree);

            expect(alphaBetaRun.result.rootValue, example.id).toBe(minimaxRun.result.rootValue);
            expect(alphaBetaRun.result.bestPath, example.id).toEqual(minimaxRun.result.bestPath);
        }
    });

    it('prunes a provably irrelevant sibling and reports it', () => {
        const { tree, idByLabel } = buildGameExample(minimaxWorkhorseExample);
        const run = runAlphaBeta(tree);

        expect(run.result.rootValue).toBe(2);
        const pruned = eventsOfType(run.events, 'branch-pruned');
        expect(pruned).toHaveLength(1);
        expect(pruned[0].parentId).toBe(idByLabel.B);
        expect(pruned[0].prunedChildIds).toEqual([idByLabel.B3]);
        expect(run.result.prunedBranches).toBe(1);
        // B already forces 1 below MAX's floor of 2 — the message explains why.
        expect(pruned[0].message).toContain('cannot change the result');
    });

    it('emits no evaluation events for pruned subtrees', () => {
        // In the showcase, D2 (a leaf) and all of F's subtree are pruned.
        const { tree, idByLabel } = buildGameExample(pruningShowcaseExample);
        const run = runAlphaBeta(tree);

        const evaluatedIds = new Set(
            eventsOfType(run.events, 'leaf-evaluated').map((event) => event.nodeId)
        );
        expect(evaluatedIds.has(idByLabel.D2)).toBe(false);
        expect(evaluatedIds.has(idByLabel.F1)).toBe(false);
        expect(evaluatedIds.has(idByLabel.F2)).toBe(false);
        // The pruned internal node F is never even expanded.
        const expandedIds = new Set(
            eventsOfType(run.events, 'game-node-expanded').map((event) => event.nodeId)
        );
        expect(expandedIds.has(idByLabel.F)).toBe(false);
    });

    it('evaluates fewer leaves than minimax where pruning applies', () => {
        const { tree } = buildGameExample(pruningShowcaseExample);
        const minimaxRun = runMinimax(tree);
        const alphaBetaRun = runAlphaBeta(tree);

        expect(minimaxRun.result.evaluatedLeaves).toBe(8);
        expect(alphaBetaRun.result.evaluatedLeaves).toBe(5); // C1, C2, D1, E1, E2
        expect(alphaBetaRun.result.prunedBranches).toBe(2); // D2 and the F subtree
        expect(
            eventsOfType(alphaBetaRun.events, 'leaf-evaluated').length
        ).toBeLessThan(eventsOfType(minimaxRun.events, 'leaf-evaluated').length);
    });

    it('cuts an entire subtree once the window closes', () => {
        const { tree, idByLabel } = buildGameExample(pruningShowcaseExample);
        const run = runAlphaBeta(tree);

        const pruned = eventsOfType(run.events, 'branch-pruned');
        expect(pruned).toHaveLength(2);
        // D: α rose to 6 on D1 (6 > β 5), skipping D2.
        expect(pruned[0].parentId).toBe(idByLabel.D);
        expect(pruned[0].prunedChildIds).toEqual([idByLabel.D2]);
        expect(pruned[0].alpha).toBe(6);
        expect(pruned[0].beta).toBe(5);
        // B: β fell to 2 on E's reply, skipping the entire F subtree.
        expect(pruned[1].parentId).toBe(idByLabel.B);
        expect(pruned[1].prunedChildIds).toEqual([idByLabel.F]);
        expect(pruned[1].alpha).toBe(5);
        expect(pruned[1].beta).toBe(2);
    });

    it('tracks alpha and beta through the window events', () => {
        const { tree, idByLabel } = buildGameExample(minimaxWorkhorseExample);
        const run = runAlphaBeta(tree);

        const alphas = eventsOfType(run.events, 'alpha-updated');
        const betas = eventsOfType(run.events, 'beta-updated');
        // R raises its floor to 2 after A's reply; nothing else moves α.
        expect(alphas).toHaveLength(1);
        expect(alphas[0].nodeId).toBe(idByLabel.R);
        expect(alphas[0].alpha).toBe(2);
        // β falls at each MIN node; only actual changes are logged.
        const betaValues = betas.map((event) => event.beta);
        expect(betaValues).toContain(1); // B drops to 1 after B2
        expect(betaValues).toContain(2); // C drops to 2 after C2
        // A2 (5) fails to lower A's beta below 3, so no event carries 5.
        expect(betaValues).not.toContain(5);
    });

    it('renders unbounded window ends as ∞ in expansion messages', () => {
        const { tree } = buildGameExample(minimaxWorkhorseExample);
        const run = runAlphaBeta(tree);

        const expanded = eventsOfType(run.events, 'game-node-expanded');
        expect(expanded[0].message).toContain('-∞');
        expect(expanded[0].message).toContain('+∞');
    });

    it('still decides when nothing can be pruned', () => {
        const result = buildGameTree([
            { label: 'R', player: 'max', children: ['A', 'B'] },
            { label: 'A', player: 'min', utility: 4, children: [] },
            { label: 'B', player: 'min', utility: 7, children: [] },
        ]);
        expect(result.ok).toBe(true);
        if (!result.ok) return;

        const run = runAlphaBeta(result.tree);
        expect(run.result.rootValue).toBe(7);
        expect(run.result.prunedBranches).toBe(0);
        expect(eventsOfType(run.events, 'branch-pruned')).toHaveLength(0);
        const minimaxRun = runMinimax(result.tree);
        expect(run.result.bestPath).toEqual(minimaxRun.result.bestPath);
    });

    it('handles a single-leaf game tree', () => {
        const result = buildGameTree([
            { label: 'Only', player: 'max', utility: 5, children: [] },
        ]);
        expect(result.ok).toBe(true);
        if (!result.ok) return;

        const run = runAlphaBeta(result.tree);
        expect(run.result.rootValue).toBe(5);
        expect(run.result.bestPath).toEqual([result.tree.rootId]);
        expect(run.result.evaluatedLeaves).toBe(1);
        expect(run.result.prunedBranches).toBe(0);
    });

    it('emits run-started with the alpha-beta framing and decision-made outcome', () => {
        const { tree } = buildGameExample(samePlayerLevelsExample);
        const run = runAlphaBeta(tree);

        const started = eventsOfType(run.events, 'run-started');
        expect(started[0].algorithm).toBe('alpha-beta');
        expect(started[0].message).toContain('identical results to minimax');
        expect(eventsOfType(run.events, 'run-completed')[0].outcome).toBe('decision-made');
    });

    it('carries the same warnings as minimax on non-alternating levels', () => {
        const { tree } = buildGameExample(samePlayerLevelsExample);
        const run = runAlphaBeta(tree);
        expect(run.warnings).toHaveLength(1);
        expect(run.warnings![0]).toContain('both belong to max');
    });

    it('is deterministic: identical inputs produce identical event streams', () => {
        const first = runAlphaBeta(buildGameExample(pruningShowcaseExample).tree).events;
        const second = runAlphaBeta(buildGameExample(pruningShowcaseExample).tree).events;
        expect(second).toEqual(first);
    });
});
