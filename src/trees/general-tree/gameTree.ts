/**
 * Minimax / alpha-beta pruning over the "build your own" general tree,
 * exam-style: each level is MAX or MIN (alternating from the root by
 * default, overridable per level — e.g. MAX, MAX, MIN), children are
 * visited left to right AS DRAWN (stored x position when every sibling
 * has one, otherwise insertion order — which is also the tidy-layout
 * order), leaves carry numeric utilities, and internal values are
 * backed up. Alpha-beta follows the textbook (AIMA Fig. 5.7) form:
 * α = best value MAX has secured on the path, β = best MIN can force,
 * prune the remaining siblings the moment α ≥ β.
 *
 * Every step carries cumulative snapshots (backed-up values, current
 * α/β per entered internal node, pruned node ids) so the canvas can
 * replay the exact state the student would write on paper: final α/β
 * at the root, at each explored internal node, and at the top of each
 * pruned branch, with pruned branches marked.
 */

import {
    CustomTreeModel,
    CustomTreeNode,
    CustomTreeNodeId,
    CustomTreeStep,
    getCustomNode,
    rootsOf,
} from './customTree';

export type GamePlayer = 'max' | 'min';
export type CustomGameAlgorithm = 'minimax' | 'alpha-beta';

export interface AlphaBetaBounds {
    alpha: number;
    beta: number;
}

export interface CustomGameStep extends CustomTreeStep {
    kind: 'enter' | 'leaf' | 'update' | 'prune' | 'return' | 'done';
    player: GamePlayer;
    /** Backed-up values known after this step (leaves read + returns). */
    values: Record<CustomTreeNodeId, number>;
    /** Current α/β of every internal node entered so far (alpha-beta). */
    bounds: Record<CustomTreeNodeId, AlphaBetaBounds>;
    /** Cumulative pruned node ids (branch tops and their descendants). */
    prunedIds: CustomTreeNodeId[];
    /** Branch tops pruned by THIS step (empty except on prune steps). */
    prunedTopIds: CustomTreeNodeId[];
}

export interface CustomGameResult {
    algorithm: CustomGameAlgorithm;
    rootPlayer: GamePlayer;
    rootId: CustomTreeNodeId;
    rootValue: number;
    /** First (leftmost) root child achieving the root value, if any. */
    bestChildId: CustomTreeNodeId | null;
    /** Root-to-leaf line realising the root value (leftmost ties). */
    bestPathIds: CustomTreeNodeId[];
    steps: CustomGameStep[];
    values: Record<CustomTreeNodeId, number>;
    /** Final α/β per explored internal node (alpha-beta; {} for minimax). */
    finalBounds: Record<CustomTreeNodeId, AlphaBetaBounds>;
    prunedIds: CustomTreeNodeId[];
    prunedTopIds: CustomTreeNodeId[];
    evaluatedLeaves: number;
    totalLeaves: number;
    playerById: Record<CustomTreeNodeId, GamePlayer>;
    depthById: Record<CustomTreeNodeId, number>;
    /** Resolved player per depth level (index = depth, root = 0). */
    levelPlayers: GamePlayer[];
}

export type CustomGameRun =
    | { ok: true; result: CustomGameResult }
    | { ok: false; error: string };

export function formatBound(bound: number): string {
    if (bound === Number.NEGATIVE_INFINITY) return '-∞';
    if (bound === Number.POSITIVE_INFINITY) return '+∞';
    return String(bound);
}

function otherPlayer(player: GamePlayer): GamePlayer {
    return player === 'max' ? 'min' : 'max';
}

function playerLabel(player: GamePlayer): string {
    return player === 'max' ? 'MAX' : 'MIN';
}

/**
 * Player for a depth level: an explicit per-level choice wins;
 * otherwise levels alternate from the root player. Level 0 is always
 * the root player.
 */
export function levelPlayerAt(
    rootPlayer: GamePlayer,
    levelPlayers: readonly (GamePlayer | null | undefined)[] | undefined,
    depth: number,
): GamePlayer {
    if (depth === 0) return rootPlayer;
    const chosen = levelPlayers?.[depth];
    if (chosen === 'max' || chosen === 'min') return chosen;
    return depth % 2 === 0 ? rootPlayer : otherPlayer(rootPlayer);
}

/** Deepest level in the tree (root = 0); -1 for an empty tree. */
export function gameTreeMaxDepth(tree: CustomTreeModel): number {
    let maxDepth = -1;
    const walk = (node: CustomTreeNode, depth: number) => {
        maxDepth = Math.max(maxDepth, depth);
        for (const childId of node.childrenIds) {
            const child = getCustomNode(tree, childId);
            if (child) walk(child, depth + 1);
        }
    };
    for (const rootId of rootsOf(tree)) {
        const root = getCustomNode(tree, rootId);
        if (root) walk(root, 0);
    }
    return maxDepth;
}

/**
 * Children in visit order: left to right as drawn when every sibling
 * carries a stored x, else insertion order (the tidy layout order).
 */
export function gameChildrenInOrder(
    tree: CustomTreeModel,
    node: CustomTreeNode,
): CustomTreeNode[] {
    const children = node.childrenIds
        .map((id) => getCustomNode(tree, id))
        .filter((child): child is CustomTreeNode => Boolean(child));
    if (children.length > 1 && children.every((child) => child.x !== undefined)) {
        return [...children].sort((a, b) => (a.x ?? 0) - (b.x ?? 0));
    }
    return children;
}

function subtreeIds(tree: CustomTreeModel, rootId: CustomTreeNodeId): CustomTreeNodeId[] {
    const ids: CustomTreeNodeId[] = [];
    const stack = [rootId];
    while (stack.length > 0) {
        const id = stack.pop()!;
        ids.push(id);
        const node = getCustomNode(tree, id);
        if (node) stack.push(...node.childrenIds);
    }
    return ids;
}

export function runCustomGameTree(
    tree: CustomTreeModel,
    algorithm: CustomGameAlgorithm,
    rootPlayer: GamePlayer,
    levelPlayers?: readonly (GamePlayer | null | undefined)[],
): CustomGameRun {
    const roots = rootsOf(tree);
    if (roots.length === 0) {
        return { ok: false, error: 'The tree is empty — build a game tree first, or load the exam example.' };
    }
    if (roots.length > 1) {
        return {
            ok: false,
            error: `A game tree needs exactly one root, but there are ${roots.length} separate trees. Connect them under one root (Connect tool), then run again.`,
        };
    }
    const root = getCustomNode(tree, roots[0])!;
    if (tree.nodes.length > 2000) {
        return { ok: false, error: 'This tree is too large to solve step by step (over 2000 nodes).' };
    }

    // Leaves must carry numeric utilities; internal nodes stay empty
    // (their labels, if any from traversal building, are ignored).
    // An empty leaf is NOT utility 0 — it still needs its number.
    const leaves = tree.nodes.filter((node) => node.childrenIds.length === 0);
    const emptyLeaves = leaves.filter((node) => node.value.trim() === '');
    const badLeaves = leaves.filter(
        (node) => node.value.trim() !== '' && !Number.isFinite(Number(node.value.trim())),
    );
    if (emptyLeaves.length > 0 || badLeaves.length > 0) {
        const parts: string[] = [];
        if (emptyLeaves.length > 0) {
            parts.push(
                `${emptyLeaves.length} ${emptyLeaves.length === 1 ? 'leaf is' : 'leaves are'} still empty`,
            );
        }
        if (badLeaves.length > 0) {
            parts.push(
                `${badLeaves.length === 1 ? 'this leaf is' : 'these leaves are'} not a number: ${badLeaves.map((node) => `“${node.value}”`).join(', ')}`,
            );
        }
        return {
            ok: false,
            error: `Only leaves carry a value, and it must be a number (the utility) — ${parts.join('; ')}. Double-click each leaf to set its utility; internal nodes stay empty.`,
        };
    }

    const playerById: Record<CustomTreeNodeId, GamePlayer> = {};
    const depthById: Record<CustomTreeNodeId, number> = {};
    const assignLevels = (node: CustomTreeNode, depth: number) => {
        playerById[node.id] = levelPlayerAt(rootPlayer, levelPlayers, depth);
        depthById[node.id] = depth;
        for (const child of gameChildrenInOrder(tree, node)) {
            assignLevels(child, depth + 1);
        }
    };
    assignLevels(root, 0);
    const maxDepth = Math.max(0, ...Object.values(depthById));
    const resolvedLevelPlayers = Array.from(
        { length: maxDepth + 1 },
        (_, depth) => levelPlayerAt(rootPlayer, levelPlayers, depth),
    );

    const totalLeaves = tree.nodes.filter((node) => node.childrenIds.length === 0).length;
    const values: Record<CustomTreeNodeId, number> = {};
    const bounds: Record<CustomTreeNodeId, AlphaBetaBounds> = {};
    const pruned = new Set<CustomTreeNodeId>();
    const prunedTops: CustomTreeNodeId[] = [];
    const steps: CustomGameStep[] = [];
    let evaluatedLeaves = 0;

    const pushStep = (
        kind: CustomGameStep['kind'],
        node: CustomTreeNode,
        message: string,
        prunedTopIds: CustomTreeNodeId[] = [],
    ) => {
        steps.push({
            kind,
            nodeId: node.id,
            value: node.value,
            player: playerById[node.id],
            message,
            values: { ...values },
            bounds: Object.fromEntries(
                Object.entries(bounds).map(([id, entry]) => [id, { ...entry }]),
            ),
            prunedIds: Array.from(pruned),
            prunedTopIds,
        });
    };

    const evaluate = (
        node: CustomTreeNode,
        alpha: number,
        beta: number,
    ): number => {
        const player = playerById[node.id];
        if (node.childrenIds.length === 0) {
            const utility = Number(node.value.trim());
            evaluatedLeaves += 1;
            values[node.id] = utility;
            pushStep('leaf', node, `Leaf ${node.value} → utility ${utility}.`);
            return utility;
        }

        if (algorithm === 'alpha-beta') {
            bounds[node.id] = { alpha, beta };
            pushStep(
                'enter',
                node,
                `${playerLabel(player)} node entered with α = ${formatBound(alpha)}, β = ${formatBound(beta)} — visit children left to right.`,
            );
        } else {
            pushStep(
                'enter',
                node,
                `${playerLabel(player)} node entered — take the ${player === 'max' ? 'maximum' : 'minimum'} of its children, left to right.`,
            );
        }

        let value = player === 'max' ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
        let currentAlpha = alpha;
        let currentBeta = beta;
        const children = gameChildrenInOrder(tree, node);

        for (let index = 0; index < children.length; index += 1) {
            const child = children[index];
            const childValue = evaluate(child, currentAlpha, currentBeta);
            const previousValue = value;
            value = player === 'max'
                ? Math.max(value, childValue)
                : Math.min(value, childValue);

            if (algorithm === 'alpha-beta') {
                const previousAlpha = currentAlpha;
                const previousBeta = currentBeta;
                if (player === 'max') currentAlpha = Math.max(currentAlpha, value);
                else currentBeta = Math.min(currentBeta, value);
                bounds[node.id] = { alpha: currentAlpha, beta: currentBeta };
                const boundNote = player === 'max'
                    ? (currentAlpha !== previousAlpha
                        ? `α: ${formatBound(previousAlpha)} → ${formatBound(currentAlpha)}`
                        : `α stays ${formatBound(currentAlpha)}`)
                    : (currentBeta !== previousBeta
                        ? `β: ${formatBound(previousBeta)} → ${formatBound(currentBeta)}`
                        : `β stays ${formatBound(currentBeta)}`);
                pushStep(
                    'update',
                    node,
                    `${playerLabel(player)} node: child returned ${childValue}, so v = ${value}; ${boundNote} (α = ${formatBound(currentAlpha)}, β = ${formatBound(currentBeta)}).`,
                );

                if (currentAlpha >= currentBeta && index + 1 < children.length) {
                    const skipped = children.slice(index + 1);
                    for (const skippedNode of skipped) {
                        prunedTops.push(skippedNode.id);
                        for (const id of subtreeIds(tree, skippedNode.id)) pruned.add(id);
                    }
                    pushStep(
                        'prune',
                        node,
                        `α = ${formatBound(currentAlpha)} ≥ β = ${formatBound(currentBeta)} at this ${playerLabel(player)} node — prune ${skipped.length === 1 ? 'the remaining branch' : `the ${skipped.length} remaining branches`} ✂: ${skipped.length === 1 ? 'it' : 'they'} cannot change any decision above.`,
                        skipped.map((skippedNode) => skippedNode.id),
                    );
                    break;
                }
            } else {
                pushStep(
                    'update',
                    node,
                    `${playerLabel(player)} node: child returned ${childValue}, so ${player === 'max' ? 'max' : 'min'} so far = ${value}${previousValue === value ? ' (unchanged)' : ''}.`,
                );
            }
        }

        values[node.id] = value;
        if (algorithm === 'alpha-beta') {
            bounds[node.id] = { alpha: currentAlpha, beta: currentBeta };
            pushStep(
                'return',
                node,
                `Return ${value} from this ${playerLabel(player)} node. Final α = ${formatBound(currentAlpha)}, β = ${formatBound(currentBeta)}.`,
            );
        } else {
            pushStep(
                'return',
                node,
                `Return ${value} from this ${playerLabel(player)} node (${player === 'max' ? 'maximum' : 'minimum'} of its children).`,
            );
        }
        return value;
    };

    const rootValue = evaluate(
        root,
        Number.NEGATIVE_INFINITY,
        Number.POSITIVE_INFINITY,
    );

    // Best line: leftmost child whose backed-up value equals the node's.
    const bestPathIds: CustomTreeNodeId[] = [root.id];
    let current = root;
    while (current.childrenIds.length > 0) {
        const next = gameChildrenInOrder(tree, current)
            .find((child) => values[child.id] === values[current.id]);
        if (!next) break;
        bestPathIds.push(next.id);
        current = next;
    }
    const bestChildId = bestPathIds[1] ?? null;
    // Internal nodes are empty, so name the best move by its backed-up
    // value (the highlighted branch), not by a label it does not have.
    const bestMoveNote = bestChildId ? `, best move → ${values[bestChildId]}` : '';

    pushStep(
        'done',
        root,
        algorithm === 'alpha-beta'
            ? `Done: root value ${rootValue}${bestMoveNote}. Final α = ${formatBound(bounds[root.id]?.alpha ?? Number.NEGATIVE_INFINITY)}, β = ${formatBound(bounds[root.id]?.beta ?? Number.POSITIVE_INFINITY)}. Read ${evaluatedLeaves} of ${totalLeaves} leaves; pruned ${prunedTops.length} branch${prunedTops.length === 1 ? '' : 'es'} ✂. Same answer as minimax.`
            : `Done: root value ${rootValue}${bestMoveNote}. Read all ${totalLeaves} leaves — minimax never prunes.`,
    );

    return {
        ok: true,
        result: {
            algorithm,
            rootPlayer,
            rootId: root.id,
            rootValue,
            bestChildId,
            bestPathIds,
            steps,
            values: { ...values },
            finalBounds: algorithm === 'alpha-beta'
                ? Object.fromEntries(
                    Object.entries(bounds).map(([id, entry]) => [id, { ...entry }]),
                )
                : {},
            prunedIds: Array.from(pruned),
            prunedTopIds: [...prunedTops],
            evaluatedLeaves,
            totalLeaves,
            playerById,
            depthById,
            levelPlayers: resolvedLevelPlayers,
        },
    };
}

/**
 * The exact game tree from Mohamed's exam image (CS 540-2, Fall 2019,
 * problem 1b): root MAX, children left to right, leaf utilities as
 * drawn. Internal nodes are empty — only leaves carry a value — so
 * the loaded tree looks like the question before you solve it; the
 * backed-up values appear during the run.
 * Alpha-beta on it: root 11, α = 11, β = +∞, pruned branch tops are
 * the red branches in the image (12 under the middle MIN, 8, 12,
 * the blank MAX subtree, and 5 + 7 under the 2).
 */
export function examAlphaBetaTree(): CustomTreeModel {
    interface Spec {
        id: string;
        value: string;
        x: number;
        y: number;
        children?: Spec[];
    }
    const leaf = (id: string, value: string, x: number, y: number): Spec => ({ id, value, x, y });
    const spec: Spec = {
        id: 'exam-root', value: '', x: 600, y: 60,
        children: [
            {
                id: 'exam-a', value: '', x: 220, y: 190,
                children: [
                    {
                        id: 'exam-a1', value: '', x: 90, y: 320,
                        children: [leaf('exam-a1a', '4', 40, 450), leaf('exam-a1b', '13', 155, 450)],
                    },
                    {
                        id: 'exam-a2', value: '', x: 300, y: 320,
                        children: [
                            {
                                id: 'exam-a2a', value: '', x: 255, y: 450,
                                children: [leaf('exam-a2a1', '5', 215, 580), leaf('exam-a2a2', '10', 310, 580)],
                            },
                            leaf('exam-a2b', '11', 385, 450),
                        ],
                    },
                    leaf('exam-a3', '16', 475, 320),
                ],
            },
            {
                id: 'exam-b', value: '', x: 620, y: 190,
                children: [
                    {
                        id: 'exam-b1', value: '', x: 605, y: 320,
                        children: [
                            {
                                id: 'exam-b1a', value: '', x: 515, y: 450,
                                children: [leaf('exam-b1a1', '1', 475, 580), leaf('exam-b1a2', '8', 560, 580)],
                            },
                            leaf('exam-b1b', '9', 625, 450),
                            {
                                id: 'exam-b1c', value: '', x: 725, y: 450,
                                children: [leaf('exam-b1c1', '6', 685, 580), leaf('exam-b1c2', '12', 775, 580)],
                            },
                        ],
                    },
                    leaf('exam-b2', '12', 775, 320),
                ],
            },
            {
                id: 'exam-c', value: '', x: 955, y: 190,
                children: [
                    {
                        id: 'exam-c1', value: '', x: 870, y: 320,
                        children: [
                            leaf('exam-c1a', '10', 800, 450),
                            leaf('exam-c1b', '8', 880, 450),
                            {
                                id: 'exam-c1c', value: '', x: 965, y: 450,
                                children: [
                                    leaf('exam-c1c1', '2', 915, 580),
                                    leaf('exam-c1c2', '5', 985, 580),
                                    leaf('exam-c1c3', '7', 1060, 580),
                                ],
                            },
                        ],
                    },
                    {
                        id: 'exam-c2', value: '', x: 1045, y: 320,
                        children: [leaf('exam-c2a', '7', 1025, 450), leaf('exam-c2b', '4', 1115, 450)],
                    },
                ],
            },
        ],
    };

    const nodes: CustomTreeNode[] = [];
    const walk = (node: Spec, parentId: string | null) => {
        nodes.push({
            id: node.id,
            value: node.value,
            parentId,
            childrenIds: (node.children ?? []).map((child) => child.id),
            x: node.x,
            y: node.y,
        });
        for (const child of node.children ?? []) walk(child, node.id);
    };
    walk(spec, null);
    return { rootId: spec.id, nodes };
}
