import { describe, expect, it } from 'vitest';
import { runMinimax } from './minimax';
import { runAlphaBeta } from './alpha-beta';
import { buildGameTree, GameTreeNodeSpec } from '../core/game-tree';
import { AlgorithmEvent, GameRun, Player } from '../core/types';
import {
    buildGameExample,
    gameExamples,
} from '../examples/game-examples';

/**
 * Cross-algorithm contract tests. These encode the properties that must hold
 * for EVERY game tree, not just the curated examples:
 *
 * 1. Minimax and alpha-beta always agree on rootValue and bestPath.
 * 2. Alpha-beta never evaluates more leaves than minimax.
 * 3. Reported counts always match the event stream (single source of truth).
 * 4. Game runs never emit graph-search events — utilities and edge weights
 *    must never mix.
 */

const GAME_EVENT_TYPES = new Set<AlgorithmEvent['type']>([
    'run-started',
    'game-node-expanded',
    'leaf-evaluated',
    'value-propagated',
    'alpha-updated',
    'beta-updated',
    'branch-pruned',
    'move-selected',
    'run-completed',
]);

function expectCountsMatchEvents(run: GameRun): void {
    const leafEvents = run.events.filter((event) => event.type === 'leaf-evaluated');
    expect(run.result.evaluatedLeaves).toBe(leafEvents.length);

    const prunedFromEvents = run.events
        .filter(
            (event): event is Extract<AlgorithmEvent, { type: 'branch-pruned' }> =>
                event.type === 'branch-pruned'
        )
        .reduce((sum, event) => sum + event.prunedChildIds.length, 0);
    expect(run.result.prunedBranches).toBe(prunedFromEvents);
}

describe('game algorithm contracts', () => {
    it('minimax and alpha-beta agree on every curated example', () => {
        for (const example of gameExamples) {
            const { tree } = buildGameExample(example);
            const minimaxRun = runMinimax(tree);
            const alphaBetaRun = runAlphaBeta(tree);

            expect(alphaBetaRun.result.rootValue, `${example.id} rootValue`).toBe(
                minimaxRun.result.rootValue
            );
            expect(alphaBetaRun.result.bestPath, `${example.id} bestPath`).toEqual(
                minimaxRun.result.bestPath
            );
        }
    });

    it('alpha-beta never evaluates more leaves than minimax, and prunes strictly somewhere', () => {
        let strictSavingsObserved = false;
        for (const example of gameExamples) {
            const { tree } = buildGameExample(example);
            const minimaxRun = runMinimax(tree);
            const alphaBetaRun = runAlphaBeta(tree);

            expect(
                alphaBetaRun.result.evaluatedLeaves,
                `${example.id} leaf count`
            ).toBeLessThanOrEqual(minimaxRun.result.evaluatedLeaves);
            // Minimax is the floor: it always visits every leaf exactly once.
            expect(minimaxRun.result.prunedBranches).toBe(0);
            if (
                alphaBetaRun.result.evaluatedLeaves < minimaxRun.result.evaluatedLeaves
            ) {
                strictSavingsObserved = true;
            }
        }
        // The example set must actually demonstrate pruning somewhere.
        expect(strictSavingsObserved).toBe(true);
    });

    it('result counts always match the emitted events', () => {
        for (const example of gameExamples) {
            const { tree } = buildGameExample(example);
            expectCountsMatchEvents(runMinimax(tree));
            expectCountsMatchEvents(runAlphaBeta(tree));
        }
    });

    it('game runs emit only game events — never graph-search events', () => {
        for (const example of gameExamples) {
            const { tree } = buildGameExample(example);
            for (const run of [runMinimax(tree), runAlphaBeta(tree)]) {
                for (const event of run.events) {
                    expect(
                        GAME_EVENT_TYPES.has(event.type),
                        `${example.id}: unexpected ${event.type}`
                    ).toBe(true);
                }
            }
        }
    });

    it('the best path only contains evaluated nodes', () => {
        for (const example of gameExamples) {
            const { tree } = buildGameExample(example);
            for (const run of [runMinimax(tree), runAlphaBeta(tree)]) {
                const evaluated = new Set(
                    run.events
                        .filter(
                            (event): event is Extract<
                                AlgorithmEvent,
                                { type: 'leaf-evaluated' | 'value-propagated' }
                            > =>
                                event.type === 'leaf-evaluated' ||
                                event.type === 'value-propagated'
                        )
                        .map((event) => event.nodeId)
                );
                for (const nodeId of run.result.bestPath) {
                    expect(evaluated.has(nodeId), `${example.id}: path node evaluated`).toBe(true);
                }
                // And the path is a real parent→child chain from the root.
                expect(run.result.bestPath[0]).toBe(tree.rootId);
                for (let index = 1; index < run.result.bestPath.length; index += 1) {
                    const parent = tree.nodes.find((n) => n.id === run.result.bestPath[index - 1])!;
                    expect(parent.childrenIds, `${example.id}: chain link`).toContain(
                        run.result.bestPath[index]
                    );
                }
            }
        }
    });

    /**
     * Seeded stress test: 200 small random game trees (deterministic LCG, no
     * new dependency). This is the strongest practical statement of the
     * pruning-correctness theorem for our exact implementations — any
     * divergence between minimax and alpha-beta in value, path, or leaf
     * accounting fails here.
     */
    it('minimax ≡ alpha-beta on 200 seeded random trees', () => {
        // mulberry32: tiny, fast, fully deterministic PRNG.
        let seed = 0x9e3779b9;
        const next = (): number => {
            seed = (seed + 0x6d2b79f5) | 0;
            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const nextInt = (maxExclusive: number): number => Math.floor(next() * maxExclusive);

        let nextLabel = 0;
        const specs: GameTreeNodeSpec[] = [];
        const build = (depth: number, player: Player, maxDepth: number): string => {
            const label = `n${nextLabel++}`;
            const mustBeLeaf = depth === maxDepth;
            const branching = mustBeLeaf ? 0 : nextInt(3); // 0..2 children
            const children: string[] = [];
            // Occasional non-alternating player to exercise warning paths.
            const childPlayer: Player = nextInt(8) === 0 ? player : player === 'max' ? 'min' : 'max';
            for (let index = 0; index < branching; index += 1) {
                children.push(build(depth + 1, childPlayer, maxDepth));
            }
            const utility = branching === 0 ? nextInt(19) - 9 : undefined;
            specs.push({
                label,
                player,
                ...(utility !== undefined ? { utility } : {}),
                children,
            });
            return label;
        };

        for (let caseIndex = 0; caseIndex < 200; caseIndex += 1) {
            specs.length = 0;
            nextLabel = 0;
            build(0, 'max', 2 + nextInt(3)); // depths 2..4

            // Children were created before their parents (post-order push),
            // so reverse to make specs parent-before-child for readability;
            // the builder links by label, so order only fixes ids.
            const result = buildGameTree([...specs].reverse());
            expect(result.ok, `case ${caseIndex}`).toBe(true);
            if (!result.ok) continue;

            const minimaxRun = runMinimax(result.tree);
            const alphaBetaRun = runAlphaBeta(result.tree);

            expect(alphaBetaRun.result.rootValue, `case ${caseIndex} rootValue`).toBe(
                minimaxRun.result.rootValue
            );
            expect(alphaBetaRun.result.bestPath, `case ${caseIndex} bestPath`).toEqual(
                minimaxRun.result.bestPath
            );
            expect(
                alphaBetaRun.result.evaluatedLeaves,
                `case ${caseIndex} leaf count`
            ).toBeLessThanOrEqual(minimaxRun.result.evaluatedLeaves);
            expectCountsMatchEvents(minimaxRun);
            expectCountsMatchEvents(alphaBetaRun);
        }
    });
});
