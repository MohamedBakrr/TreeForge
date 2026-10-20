/**
 * Shared primitives for the game-tree algorithms (minimax, alpha-beta).
 *
 * Both algorithms assume a tree that passes `validateGameTree` — the same
 * contract the search algorithms make about validated models. Game trees
 * never mix edge weights with utilities: values are leaf numbers only.
 */

import {
    GameNodeId,
    GameTreeModel,
    GameTreeNode,
    Player,
} from '../core/types';

export interface GameContext {
    nodes: GameTreeNode[];
    nodeById: Map<GameNodeId, GameTreeNode>;
    root: GameTreeNode;
    labelOf: (nodeId: GameNodeId) => string;
}

export function createGameContext(tree: GameTreeModel): GameContext {
    const nodeById = new Map(tree.nodes.map((node) => [node.id, node]));
    return {
        nodes: tree.nodes,
        nodeById,
        root: nodeById.get(tree.rootId)!,
        labelOf: (nodeId) => nodeById.get(nodeId)?.label ?? nodeId,
    };
}

/** MAX keeps the larger candidate, MIN the smaller one. */
export function combineForPlayer(player: Player, current: number, candidate: number): number {
    return player === 'max' ? Math.max(current, candidate) : Math.min(current, candidate);
}

export function initialBound(player: Player): number {
    return player === 'max' ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
}

/**
 * Best line from the root through the propagated values: at each internal
 * node, the FIRST child (left to right) whose value equals the node's value.
 * Because propagation already picked max/min, such a child always exists on a
 * validated tree, and taking the first one is the documented leftmost tie
 * policy — including ties between different subtrees.
 */
export function reconstructBestPath(
    context: GameContext,
    values: Map<GameNodeId, number>
): GameNodeId[] {
    const path: GameNodeId[] = [context.root.id];
    let current = context.root;

    while (current.childrenIds.length > 0) {
        const parentValue = values.get(current.id);
        if (parentValue === undefined) break; // defensive: value never computed
        const nextId = current.childrenIds.find((childId) => values.get(childId) === parentValue);
        if (nextId === undefined) break; // defensive: malformed values map
        path.push(nextId);
        current = context.nodeById.get(nextId)!;
    }

    return path;
}

/**
 * Non-blocking advisories: player levels should alternate MAX/MIN down the
 * tree. Violations are flagged, never rejected — some teaching trees break
 * the convention on purpose, and the algorithms still evaluate them.
 */
export function collectLevelWarnings(context: GameContext): string[] {
    const warnings: string[] = [];
    for (const node of context.nodes) {
        for (const childId of node.childrenIds) {
            const child = context.nodeById.get(childId)!;
            if (child.player === node.player) {
                warnings.push(
                    `${node.label} and its child ${child.label} both belong to ${node.player}; player levels should alternate.`
                );
            }
        }
    }
    return warnings;
}
