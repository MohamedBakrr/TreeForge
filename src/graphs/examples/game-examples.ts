/**
 * Built-in example game trees with documented expected results.
 *
 * Each example states its learning objective and carries machine-checkable
 * expectations for BOTH game algorithms (`examples/game-examples.test.ts`
 * runs them as regression fixtures). Every expected value here was computed
 * by hand from the tree shape; the fixture test proves the engines agree.
 *
 * The headline property: minimax and alpha-beta must always produce the same
 * rootValue and bestPath — alpha-beta just evaluates fewer leaves. Examples
 * are chosen to make that saving visible (see the `expectedEvaluatedLeaves`
 * / `expectedPrunedBranches` fields).
 */

import { buildGameTree, GameTreeNodeSpec } from '../core/game-tree';
import {
    GameAlgorithmId,
    GameNodeId,
    GameTreeModel,
} from '../core/types';

export interface GameExampleExpectation {
    algorithm: GameAlgorithmId;
    expectedRootValue: number;
    /** Best path as labels, root first. */
    expectedPathLabels: string[];
    expectedEvaluatedLeaves: number;
    expectedPrunedBranches: number;
    /**
     * Expected number of non-alternating-level warnings. Absent means "expect
     * no warnings" (the well-formed examples).
     */
    expectedWarningCount?: number;
}

export interface GameExample {
    id: string;
    title: string;
    /** One sentence: what this game tree teaches. */
    summary: string;
    /** Node specs, first entry is the root. */
    nodes: GameTreeNodeSpec[];
    notes: string[];
    expectations: GameExampleExpectation[];
}

/**
 * Builds an example's tree. Throws on invalid specs — like the graph
 * example builder, a broken built-in is a programming error, not user data.
 */
export function buildGameExample(spec: Pick<GameExample, 'nodes'>): {
    tree: GameTreeModel;
    idByLabel: Record<string, GameNodeId>;
} {
    const result = buildGameTree(spec.nodes);
    if (!result.ok) throw new Error(`Example game tree invalid: ${result.error}`);
    return { tree: result.tree, idByLabel: result.idByLabel };
}

/**
 * The classic three-way minimax workhorse.
 *
 *       R (MAX)
 *    /    |     \
 *  A     B     C      (all MIN)
 * /|\   /|\   /|\
 * 3 5 2  9 1 4  7 2
 *
 * Hand computation: A = min(3,5,2) = 2, B = min(9,1,4) = 1,
 * C = min(7,2) = 2, so R = max(2,1,2) = 2 — a TIE between A and C,
 * resolved leftmost (A). Alpha-beta prunes B3 after B2 drops beta to 1
 * below alpha 2, proving the pruned child could not have changed the result.
 */
export const minimaxWorkhorseExample: GameExample = {
    id: 'minimax-workhorse',
    title: 'Three-way MIN reply',
    summary: 'The textbook MIN/MAX alternation: MAX picks the best of three MIN replies, and ties resolve leftmost.',
    nodes: [
        { label: 'R', player: 'max', children: ['A', 'B', 'C'] },
        { label: 'A', player: 'min', children: ['A1', 'A2', 'A3'] },
        { label: 'B', player: 'min', children: ['B1', 'B2', 'B3'] },
        { label: 'C', player: 'min', children: ['C1', 'C2'] },
        { label: 'A1', player: 'max', utility: 3, children: [] },
        { label: 'A2', player: 'max', utility: 5, children: [] },
        { label: 'A3', player: 'max', utility: 2, children: [] },
        { label: 'B1', player: 'max', utility: 9, children: [] },
        { label: 'B2', player: 'max', utility: 1, children: [] },
        { label: 'B3', player: 'max', utility: 4, children: [] },
        { label: 'C1', player: 'max', utility: 7, children: [] },
        { label: 'C2', player: 'max', utility: 2, children: [] },
    ],
    notes: [
        'A and C both evaluate to 2; the leftmost (A) is selected — child order is the tie-break authority.',
        'Alpha-beta skips B3 only: once MIN at B forces at most 1 and MAX already guarantees 2, B3 cannot matter.',
        'Both algorithms must report value 2 and the line R → A → A3.',
    ],
    expectations: [
        { algorithm: 'minimax', expectedRootValue: 2, expectedPathLabels: ['R', 'A', 'A3'], expectedEvaluatedLeaves: 8, expectedPrunedBranches: 0 },
        { algorithm: 'alpha-beta', expectedRootValue: 2, expectedPathLabels: ['R', 'A', 'A3'], expectedEvaluatedLeaves: 7, expectedPrunedBranches: 1 },
    ],
};

/**
 * A two-ply tree where alpha-beta shines: strong replies arrive early, so
 * whole subtrees are abandoned.
 *
 *         R (MAX)
 *        /      \
 *      A        B        (both MIN)
 *     / \      / \
 *    C   D    E   F      (all MAX)
 *   3 5  6 9  1 2  0 8
 *
 * Hand computation: C = max(3,5) = 5, D = max(6,9) = 9, A = min(5,9) = 5;
 * E = max(1,2) = 2, F = max(0,8) = 8, B = min(2,8) = 2;
 * R = max(5,2) = 5 via A → C → leaf 5.
 *
 * Alpha-beta: D2 is pruned (6 already beats A's 5, so 9 is irrelevant), and
 * F is pruned whole (B is stuck at 2 once E returns 2, below MAX's floor of
 * 5) — 5 of 8 leaves evaluated.
 */
export const pruningShowcaseExample: GameExample = {
    id: 'pruning-showcase',
    title: 'Early strength prunes whole subtrees',
    summary: 'A deeper tree where alpha-beta abandons one leaf and one entire four-node subtree, evaluating 5 of 8 leaves.',
    nodes: [
        { label: 'R', player: 'max', children: ['A', 'B'] },
        { label: 'A', player: 'min', children: ['C', 'D'] },
        { label: 'B', player: 'min', children: ['E', 'F'] },
        { label: 'C', player: 'max', children: ['C1', 'C2'] },
        { label: 'D', player: 'max', children: ['D1', 'D2'] },
        { label: 'E', player: 'max', children: ['E1', 'E2'] },
        { label: 'F', player: 'max', children: ['F1', 'F2'] },
        { label: 'C1', player: 'min', utility: 3, children: [] },
        { label: 'C2', player: 'min', utility: 5, children: [] },
        { label: 'D1', player: 'min', utility: 6, children: [] },
        { label: 'D2', player: 'min', utility: 9, children: [] },
        { label: 'E1', player: 'min', utility: 1, children: [] },
        { label: 'E2', player: 'min', utility: 2, children: [] },
        { label: 'F1', player: 'min', utility: 0, children: [] },
        { label: 'F2', player: 'min', utility: 8, children: [] },
    ],
    notes: [
        'D2 is skipped: D already returns 6, which beats A\'s guaranteed 5, so utility 9 can never be reached.',
        'The whole F subtree is skipped: once E settles B at 2, MAX\'s floor of 5 makes F irrelevant.',
        'Pruned nodes produce NO evaluation events — the tree cannot pretend an abandoned branch was examined.',
    ],
    expectations: [
        { algorithm: 'minimax', expectedRootValue: 5, expectedPathLabels: ['R', 'A', 'C', 'C2'], expectedEvaluatedLeaves: 8, expectedPrunedBranches: 0 },
        { algorithm: 'alpha-beta', expectedRootValue: 5, expectedPathLabels: ['R', 'A', 'C', 'C2'], expectedEvaluatedLeaves: 5, expectedPrunedBranches: 2 },
    ],
};

/**
 * A deliberately non-alternating tree: MAX answers MAX on the left branch.
 * Levels SHOULD alternate, but violations are flagged (a warning), never
 * rejected — the algorithms still evaluate the tree honestly.
 *
 *   R (MAX)
 *  /      \
 * A       B
 * (MAX)   (MIN)
 * / \     / \
 * 3   5   2   9
 *
 * Hand computation: A = max(3,5) = 5, B = min(2,9) = 2, R = max(5,2) = 5.
 * One warning: R and its child A both belong to MAX.
 */
export const samePlayerLevelsExample: GameExample = {
    id: 'same-player-levels',
    title: 'Two MAX levels in a row',
    summary: 'A rule-breaking tree: consecutive MAX levels are flagged with a warning but still evaluated to a decision.',
    nodes: [
        { label: 'R', player: 'max', children: ['A', 'B'] },
        { label: 'A', player: 'max', children: ['A1', 'A2'] },
        { label: 'B', player: 'min', children: ['B1', 'B2'] },
        { label: 'A1', player: 'min', utility: 3, children: [] },
        { label: 'A2', player: 'min', utility: 5, children: [] },
        { label: 'B1', player: 'max', utility: 2, children: [] },
        { label: 'B2', player: 'max', utility: 9, children: [] },
    ],
    notes: [
        'R and A are both MAX — the derivation warns but never rejects.',
        'Alpha-beta prunes B2: B already forces 2, below MAX\'s floor of 5.',
        'The decision is identical for both algorithms: value 5 via R → A → A2.',
    ],
    expectations: [
        { algorithm: 'minimax', expectedRootValue: 5, expectedPathLabels: ['R', 'A', 'A2'], expectedEvaluatedLeaves: 4, expectedPrunedBranches: 0, expectedWarningCount: 1 },
        { algorithm: 'alpha-beta', expectedRootValue: 5, expectedPathLabels: ['R', 'A', 'A2'], expectedEvaluatedLeaves: 3, expectedPrunedBranches: 1, expectedWarningCount: 1 },
    ],
};

export const gameExamples: GameExample[] = [
    minimaxWorkhorseExample,
    pruningShowcaseExample,
    samePlayerLevelsExample,
];
