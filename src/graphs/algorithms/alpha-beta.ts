/**
 * Alpha-beta pruning on a game tree.
 *
 * Documented policy:
 * - Identical traversal, tie-breaking, and value semantics to minimax (see
 *   `minimax.ts`); the ONLY difference is that each node threads an
 *   [alpha, beta] window downward and stops evaluating siblings once the
 *   window closes (beta ≤ alpha at a MAX node, alpha ≥ beta at a MIN node).
 * - A cut emits `branch-pruned` naming the parent and every skipped sibling;
 *   the skipped subtrees produce no events at all — they were never needed.
 * - Correctness contract: alpha-beta ALWAYS returns the same rootValue and
 *   bestPath as plain minimax on the same tree, just with fewer
 *   `leaf-evaluated` events. A shared fixture asserts this equality.
 */

import { GameNodeId, GameResult, GameRun, GameTreeModel } from '../core/types';
import { EventLog } from '../trace/events';
import {
    collectLevelWarnings,
    combineForPlayer,
    createGameContext,
    initialBound,
    reconstructBestPath,
} from './game-shared';
import { emitMoveSelected } from './minimax';

export function runAlphaBeta(tree: GameTreeModel): GameRun {
    const context = createGameContext(tree);
    const log = new EventLog();
    const values = new Map<GameNodeId, number>();
    let evaluatedLeaves = 0;
    let prunedBranches = 0;

    log.push({
        type: 'run-started',
        algorithm: 'alpha-beta',
        message: `Alpha-beta starting at ${context.root.label}: identical results to minimax, but a subtree is abandoned the moment its value cannot affect an ancestor.`,
    });

    const evaluate = (
        nodeId: GameNodeId,
        depth: number,
        alpha: number,
        beta: number
    ): number => {
        const node = context.nodeById.get(nodeId)!;

        if (node.childrenIds.length === 0) {
            const utility = node.utility ?? 0;
            evaluatedLeaves += 1;
            log.push({
                type: 'leaf-evaluated',
                nodeId: node.id,
                utility,
                message: `Leaf ${node.label} evaluates to utility ${utility}.`,
            });
            values.set(node.id, utility);
            return utility;
        }

        log.push({
            type: 'game-node-expanded',
            nodeId: node.id,
            player: node.player,
            depth,
            message: `${node.player === 'max' ? 'MAX' : 'MIN'} node ${node.label} evaluates its children left to right inside the window (α = ${formatBound(alpha)}, β = ${formatBound(beta)}) — depth ${depth}.`,
        });

        let value = initialBound(node.player);
        let currentAlpha = alpha;
        let currentBeta = beta;

        for (let index = 0; index < node.childrenIds.length; index += 1) {
            const childId = node.childrenIds[index];
            const childValue = evaluate(childId, depth + 1, currentAlpha, currentBeta);
            value = combineForPlayer(node.player, value, childValue);

            if (node.player === 'max') {
                const nextAlpha = Math.max(currentAlpha, value);
                // Only a moved bound is an "update" — no event when the child
                // failed to raise the floor.
                if (nextAlpha > currentAlpha) {
                    currentAlpha = nextAlpha;
                    log.push({
                        type: 'alpha-updated',
                        nodeId: node.id,
                        alpha: currentAlpha,
                        message: `${node.label} (MAX) guarantees at least ${currentAlpha}; MIN can discard anything smaller.`,
                    });
                }
            } else {
                const nextBeta = Math.min(currentBeta, value);
                if (nextBeta < currentBeta) {
                    currentBeta = nextBeta;
                    log.push({
                        type: 'beta-updated',
                        nodeId: node.id,
                        beta: currentBeta,
                        message: `${node.label} (MIN) forces at most ${currentBeta}; MAX can discard anything larger.`,
                    });
                }
            }

            const windowClosed = currentAlpha >= currentBeta;
            if (windowClosed && index + 1 < node.childrenIds.length) {
                const prunedChildIds = node.childrenIds.slice(index + 1);
                prunedBranches += prunedChildIds.length;
                log.push({
                    type: 'branch-pruned',
                    parentId: node.id,
                    prunedChildIds,
                    alpha: currentAlpha,
                    beta: currentBeta,
                    message: `Window closed at ${node.label} (α ${currentAlpha} ≥ β ${currentBeta}): skip ${prunedChildIds.length} remaining ${prunedChildIds.length === 1 ? 'child' : 'children'} (${prunedChildIds.map((id) => context.labelOf(id)).join(', ')}) — their values cannot change the result.`,
                });
                break;
            }
        }

        values.set(node.id, value);
        log.push({
            type: 'value-propagated',
            nodeId: node.id,
            player: node.player,
            value,
            message: `${node.label} takes the ${node.player === 'max' ? 'maximum' : 'minimum'} of its evaluated children: value ${value}.`,
        });
        return value;
    };

    const rootValue = evaluate(context.root.id, 0, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY);
    const bestPath = reconstructBestPath(context, values);
    emitMoveSelected(log, context, bestPath, rootValue);

    log.push({
        type: 'run-completed',
        outcome: 'decision-made',
        message: `Alpha-beta complete: value ${rootValue} at ${context.root.label}, ${evaluatedLeaves} leaves evaluated, ${prunedBranches} pruned.`,
    });

    const warnings = collectLevelWarnings(context);
    const result: GameResult = {
        kind: 'game',
        rootValue,
        bestPath,
        evaluatedLeaves,
        prunedBranches,
    };
    return { events: log.all(), result, ...(warnings.length > 0 ? { warnings } : {}) };
}

function formatBound(bound: number): string {
    if (bound === Number.NEGATIVE_INFINITY) return '-∞';
    if (bound === Number.POSITIVE_INFINITY) return '+∞';
    return String(bound);
}
