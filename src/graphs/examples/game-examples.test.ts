import { describe, expect, it } from 'vitest';
import { buildGameExample, gameExamples } from './game-examples';
import { runMinimax } from '../algorithms/minimax';
import { runAlphaBeta } from '../algorithms/alpha-beta';
import { GameAlgorithmId, GameRun, GameTreeModel } from '../core/types';
import { validateGameTree } from '../validation';

/**
 * Regression fixtures: every documented expectation in `game-examples.ts`
 * must hold for the algorithm it names. The expectations were hand-computed
 * from the tree shapes, so a failure here means an engine drifted from the
 * documented semantics (or an example was edited without recomputing).
 */

const runners: Record<GameAlgorithmId, (tree: GameTreeModel) => GameRun> = {
    minimax: runMinimax,
    'alpha-beta': runAlphaBeta,
};

describe('game examples', () => {
    it('have unique ids and document both algorithms', () => {
        const ids = gameExamples.map((example) => example.id);
        expect(new Set(ids).size).toBe(ids.length);

        for (const example of gameExamples) {
            expect(example.title.length, example.id).toBeGreaterThan(0);
            expect(example.summary.length, example.id).toBeGreaterThan(0);
            expect(example.notes.length, example.id).toBeGreaterThan(0);
            const algorithms = example.expectations.map((expectation) => expectation.algorithm);
            expect(algorithms, example.id).toContain('minimax');
            expect(algorithms, example.id).toContain('alpha-beta');
        }
    });

    it('build structurally valid trees that satisfy validateGameTree', () => {
        for (const example of gameExamples) {
            const { tree, idByLabel } = buildGameExample(example);
            expect(validateGameTree(tree).ok, example.id).toBe(true);
            expect(Object.keys(idByLabel).length, example.id).toBe(tree.nodes.length);
        }
    });

    it('expected path labels all exist in their example', () => {
        for (const example of gameExamples) {
            const { idByLabel } = buildGameExample(example);
            for (const expectation of example.expectations) {
                for (const label of expectation.expectedPathLabels) {
                    expect(idByLabel[label], `${example.id}: ${label}`).toBeDefined();
                }
            }
        }
    });

    for (const example of gameExamples) {
        for (const expectation of example.expectations) {
            it(`${example.id} × ${expectation.algorithm} matches its documented expectations`, () => {
                const { tree } = buildGameExample(example);
                const run = runners[expectation.algorithm](tree);

                expect(run.result.kind).toBe('game');
                expect(run.result.rootValue).toBe(expectation.expectedRootValue);

                const pathLabels = run.result.bestPath.map(
                    (nodeId) => tree.nodes.find((node) => node.id === nodeId)!.label
                );
                expect(pathLabels).toEqual(expectation.expectedPathLabels);

                expect(run.result.evaluatedLeaves).toBe(expectation.expectedEvaluatedLeaves);
                expect(run.result.prunedBranches).toBe(expectation.expectedPrunedBranches);
                expect(run.warnings ?? []).toHaveLength(expectation.expectedWarningCount ?? 0);
            });
        }
    }

    it('every example states a pruning saving for alpha-beta where one exists', () => {
        // Examples with any expectation of pruning must show alpha-beta
        // evaluating strictly fewer leaves than minimax on the same tree.
        for (const example of gameExamples) {
            const alphaBeta = example.expectations.find((e) => e.algorithm === 'alpha-beta')!;
            const minimax = example.expectations.find((e) => e.algorithm === 'minimax')!;
            if (alphaBeta.expectedPrunedBranches > 0) {
                expect(
                    alphaBeta.expectedEvaluatedLeaves,
                    example.id
                ).toBeLessThan(minimax.expectedEvaluatedLeaves);
            }
        }
    });
});
