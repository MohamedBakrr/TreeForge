/**
 * Minimax on a game tree.
 *
 * Documented policy:
 * - Post-order depth-first over children in array order (left to right).
 * - MAX takes the largest child value, MIN the smallest; utilities live only
 *   on leaves, and game-tree edges never carry weights.
 * - The selected move is the FIRST child (left to right) achieving the
 *   propagated value at every level — the deterministic tie policy.
 * - Player levels should alternate MAX/MIN; violations are reported as
 *   warnings (flagged, not rejected) and the tree is still evaluated.
 *
 * Minimax visits every leaf by construction; alpha-beta visits the same
 * result with provably fewer leaves. Both must always agree on rootValue and
 * bestPath — that equality is asserted by the shared tests.
 */

import { GameResult, GameRun, GameTreeModel } from '../core/types';
import { EventLog } from '../trace/events';
import {
    collectLevelWarnings,
    combineForPlayer,
    createGameContext,
    GameContext,
    initialBound,
    reconstructBestPath,
} from './game-shared';

export function runMinimax(tree: GameTreeModel): GameRun {
    const context = createGameContext(tree);
    const log = new EventLog();
    const values = new Map<string, number>();
    let evaluatedLeaves = 0;

    log.push({
        type: 'run-started',
        algorithm: 'minimax',
        message: `Minimax starting at ${context.root.label}: MAX takes the largest child value, MIN the smallest, assuming perfect alternating play.`,
    });

    const evaluate = (nodeId: string, depth: number): number => {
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
            message: `${node.player === 'max' ? 'MAX' : 'MIN'} node ${node.label} evaluates ${node.childrenIds.length} ${node.childrenIds.length === 1 ? 'child' : 'children'} (depth ${depth}).`,
        });

        let value = initialBound(node.player);
        for (const childId of node.childrenIds) {
            const childValue = evaluate(childId, depth + 1);
            value = combineForPlayer(node.player, value, childValue);
        }

        values.set(node.id, value);
        log.push({
            type: 'value-propagated',
            nodeId: node.id,
            player: node.player,
            value,
            message: `${node.label} takes the ${node.player === 'max' ? 'maximum' : 'minimum'} of its children: value ${value}.`,
        });
        return value;
    };

    const rootValue = evaluate(context.root.id, 0);
    const bestPath = reconstructBestPath(context, values);
    emitMoveSelected(log, context, bestPath, rootValue);

    log.push({
        type: 'run-completed',
        outcome: 'decision-made',
        message: `Minimax complete: value ${rootValue} at ${context.root.label}, ${evaluatedLeaves} leaves evaluated, nothing pruned.`,
    });

    const warnings = collectLevelWarnings(context);
    const result: GameResult = {
        kind: 'game',
        rootValue,
        bestPath,
        evaluatedLeaves,
        prunedBranches: 0,
    };
    return { events: log.all(), result, ...(warnings.length > 0 ? { warnings } : {}) };
}

export function emitMoveSelected(
    log: EventLog,
    context: GameContext,
    path: string[],
    value: number
): void {
    log.push({
        type: 'move-selected',
        path,
        value,
        message: `Best line: ${path.map((id) => context.labelOf(id)).join(' → ')} with value ${value}.`,
    });
}
