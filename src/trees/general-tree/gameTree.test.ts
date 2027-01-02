import { describe, expect, it } from 'vitest';
import { CustomTreeModel, CustomTreeNode } from './customTree';
import { examAlphaBetaTree, levelPlayerAt, runCustomGameTree } from './gameTree';

function node(
    id: string,
    value: string,
    parentId: string | null,
    childrenIds: string[],
    x?: number,
): CustomTreeNode {
    return { id, value, parentId, childrenIds, ...(x !== undefined ? { x, y: 0 } : {}) };
}

describe('custom game tree (minimax / alpha-beta)', () => {
    it('exam preset: internal nodes empty, only leaves carry utilities', () => {
        const tree = examAlphaBetaTree();
        for (const node of tree.nodes) {
            if (node.childrenIds.length > 0) expect(node.value).toBe('');
            else expect(Number.isFinite(Number(node.value))).toBe(true);
        }
    });

    it('solves the exam image tree: root 11, α = 11, β = +∞, red branches pruned', () => {
        const run = runCustomGameTree(examAlphaBetaTree(), 'alpha-beta', 'max');
        expect(run.ok).toBe(true);
        if (!run.ok) return;
        const { result } = run;
        expect(result.rootValue).toBe(11);
        expect(result.bestChildId).toBe('exam-a');
        expect(result.finalBounds['exam-root']).toEqual({ alpha: 11, beta: Number.POSITIVE_INFINITY });
        // Final α/β at explored internal nodes, as annotated in the image.
        expect(result.finalBounds['exam-a']).toEqual({ alpha: Number.NEGATIVE_INFINITY, beta: 11 });
        expect(result.finalBounds['exam-a1']).toEqual({ alpha: 13, beta: Number.POSITIVE_INFINITY });
        expect(result.finalBounds['exam-a2']).toEqual({ alpha: 11, beta: 13 });
        expect(result.finalBounds['exam-a2a']).toEqual({ alpha: Number.NEGATIVE_INFINITY, beta: 5 });
        expect(result.finalBounds['exam-b']).toEqual({ alpha: 11, beta: 9 });
        expect(result.finalBounds['exam-b1']).toEqual({ alpha: 11, beta: Number.POSITIVE_INFINITY });
        expect(result.finalBounds['exam-b1a']).toEqual({ alpha: 11, beta: 1 });
        expect(result.finalBounds['exam-b1c']).toEqual({ alpha: 11, beta: 6 });
        expect(result.finalBounds['exam-c']).toEqual({ alpha: 11, beta: 10 });
        expect(result.finalBounds['exam-c1']).toEqual({ alpha: 11, beta: Number.POSITIVE_INFINITY });
        expect(result.finalBounds['exam-c1c']).toEqual({ alpha: 11, beta: 2 });
        // The red branches in the image, in prune order.
        expect(result.prunedTopIds).toEqual([
            'exam-b1a2', // 8
            'exam-b1c2', // 12
            'exam-b2', // 12 under the middle MIN
            'exam-c1c2', // 5
            'exam-c1c3', // 7
            'exam-c2', // the blank MAX subtree
        ]);
        expect(result.values['exam-a']).toBe(11);
        expect(result.values['exam-b']).toBe(9);
        expect(result.values['exam-c']).toBe(10);
        expect(result.evaluatedLeaves).toBeLessThan(result.totalLeaves);
        // Pruned subtrees were never entered, so they carry no α/β.
        expect(result.finalBounds['exam-c2']).toBeUndefined();
    });

    it('alpha-beta root value and best move match minimax on the exam tree', () => {
        const tree = examAlphaBetaTree();
        const minimax = runCustomGameTree(tree, 'minimax', 'max');
        const alphaBeta = runCustomGameTree(tree, 'alpha-beta', 'max');
        expect(minimax.ok && alphaBeta.ok).toBe(true);
        if (!minimax.ok || !alphaBeta.ok) return;
        expect(alphaBeta.result.rootValue).toBe(minimax.result.rootValue);
        expect(alphaBeta.result.bestChildId).toBe(minimax.result.bestChildId);
        expect(minimax.result.prunedTopIds).toEqual([]);
        expect(minimax.result.evaluatedLeaves).toBe(minimax.result.totalLeaves);
        expect(alphaBeta.result.evaluatedLeaves).toBeLessThan(minimax.result.evaluatedLeaves);
    });

    it('backs up values level by level and honours a MIN root', () => {
        // Root MIN: children MAX with leaves (3, 5) and (2, 9) → maxes 5, 9 → root 5.
        const tree: CustomTreeModel = {
            rootId: 'r',
            nodes: [
                node('r', 'R', null, ['a', 'b']),
                node('a', 'A', 'r', ['a1', 'a2']),
                node('b', 'B', 'r', ['b1', 'b2']),
                node('a1', '3', 'a', []),
                node('a2', '5', 'a', []),
                node('b1', '2', 'b', []),
                node('b2', '9', 'b', []),
            ],
        };
        const run = runCustomGameTree(tree, 'minimax', 'min');
        expect(run.ok).toBe(true);
        if (!run.ok) return;
        expect(run.result.rootValue).toBe(5);
        expect(run.result.bestChildId).toBe('a');
        expect(run.result.bestPathIds).toEqual(['r', 'a', 'a2']);
        expect(run.result.playerById).toEqual({
            r: 'min', a: 'max', b: 'max', a1: 'min', a2: 'min', b1: 'min', b2: 'min',
        });
    });

    it('visits children left to right as drawn, so dragging changes pruning', () => {
        // Root MAX → MIN children; left MIN returns 5 first, then the
        // right MIN's first leaf 2 closes the window and prunes its 9.
        const build = (leftX: number, rightX: number): CustomTreeModel => ({
            rootId: 'r',
            nodes: [
                node('r', 'R', null, ['a', 'b'], 0),
                node('a', 'A', 'r', ['a1'], leftX),
                node('b', 'B', 'r', ['b1', 'b2'], rightX),
                node('a1', '5', 'a', [], leftX),
                node('b1', '2', 'b', [], rightX),
                node('b2', '9', 'b', [], rightX + 50),
            ],
        });
        const normal = runCustomGameTree(build(-100, 100), 'alpha-beta', 'max');
        expect(normal.ok).toBe(true);
        if (!normal.ok) return;
        expect(normal.result.rootValue).toBe(5);
        expect(normal.result.prunedTopIds).toEqual(['b2']);

        // Drag B to the left of A: B is visited first, nothing prunes,
        // and the root value is unchanged.
        const swapped = runCustomGameTree(build(100, -100), 'alpha-beta', 'max');
        expect(swapped.ok).toBe(true);
        if (!swapped.ok) return;
        expect(swapped.result.rootValue).toBe(5);
        expect(swapped.result.prunedTopIds).toEqual([]);
        expect(swapped.result.evaluatedLeaves).toBe(3);
    });

    it('rejects forests and non-numeric leaves with grouped errors', () => {
        const forest: CustomTreeModel = {
            rootId: 'r',
            nodes: [node('r', '5', null, []), node('s', '7', null, [])],
        };
        const forestRun = runCustomGameTree(forest, 'alpha-beta', 'max');
        expect(forestRun.ok).toBe(false);
        if (!forestRun.ok) expect(forestRun.error).toMatch(/exactly one root/);

        const badLeaves: CustomTreeModel = {
            rootId: 'r',
            nodes: [
                node('r', 'R', null, ['a', 'b']),
                node('a', 'hello', 'r', []),
                node('b', 'world', 'r', []),
            ],
        };
        const badRun = runCustomGameTree(badLeaves, 'minimax', 'max');
        expect(badRun.ok).toBe(false);
        if (!badRun.ok) {
            expect(badRun.error).toContain('“hello”');
            expect(badRun.error).toContain('“world”');
        }

        // Empty leaves are not utility 0: they are grouped and named as
        // still empty, alongside any non-numeric leaves.
        const emptyLeaves: CustomTreeModel = {
            rootId: 'r',
            nodes: [
                node('r', '', null, ['a', 'b', 'c']),
                node('a', '', 'r', []),
                node('b', '  ', 'r', []),
                node('c', 'hello', 'r', []),
            ],
        };
        const emptyRun = runCustomGameTree(emptyLeaves, 'alpha-beta', 'max');
        expect(emptyRun.ok).toBe(false);
        if (!emptyRun.ok) {
            expect(emptyRun.error).toMatch(/2 leaves are still empty/);
            expect(emptyRun.error).toContain('“hello”');
            expect(emptyRun.error).toMatch(/internal nodes stay empty/);
        }

        // Blank internal nodes with numeric leaves solve normally.
        const blankInternal: CustomTreeModel = {
            rootId: 'r',
            nodes: [
                node('r', '', null, ['a', 'b']),
                node('a', '', 'r', ['a1', 'a2']),
                node('b', '', 'r', ['b1', 'b2']),
                node('a1', '3', 'a', []),
                node('a2', '5', 'a', []),
                node('b1', '2', 'b', []),
                node('b2', '9', 'b', []),
            ],
        };
        const blankRun = runCustomGameTree(blankInternal, 'alpha-beta', 'max');
        expect(blankRun.ok).toBe(true);
        if (blankRun.ok) {
            expect(blankRun.result.rootValue).toBe(3);
            expect(blankRun.result.steps[blankRun.result.steps.length - 1]?.message).toMatch(/best move → 3/);
        }
    });

    it('honours per-level players: MAX, MAX, MIN instead of alternating', () => {
        // Root MAX, level 1 MAX, level 2 MIN (leaves below).
        // A1 = min(4, 9) = 4, A2 = min(6, 1) = 1 → A = max = 4.
        // B1 = min(2, 7) = 2, B2 = min(5, 5) = 5 → B = max = 5.
        // Root = max(4, 5) = 5. Alternating would give a different tree.
        const tree: CustomTreeModel = {
            rootId: 'r',
            nodes: [
                node('r', 'R', null, ['a', 'b']),
                node('a', 'A', 'r', ['a1', 'a2']),
                node('b', 'B', 'r', ['b1', 'b2']),
                node('a1', 'A1', 'a', ['a1a', 'a1b']),
                node('a2', 'A2', 'a', ['a2a', 'a2b']),
                node('b1', 'B1', 'b', ['b1a', 'b1b']),
                node('b2', 'B2', 'b', ['b2a', 'b2b']),
                node('a1a', '4', 'a1', []),
                node('a1b', '9', 'a1', []),
                node('a2a', '6', 'a2', []),
                node('a2b', '1', 'a2', []),
                node('b1a', '2', 'b1', []),
                node('b1b', '7', 'b1', []),
                node('b2a', '5', 'b2', []),
                node('b2b', '5', 'b2', []),
            ],
        };
        const levels = ['max', 'max', 'min'] as const;
        const minimax = runCustomGameTree(tree, 'minimax', 'max', levels);
        expect(minimax.ok).toBe(true);
        if (!minimax.ok) return;
        expect(minimax.result.rootValue).toBe(5);
        expect(minimax.result.bestChildId).toBe('b');
        expect(minimax.result.values).toMatchObject({ a: 4, b: 5, a1: 4, a2: 1, b1: 2, b2: 5 });
        expect(minimax.result.levelPlayers).toEqual(['max', 'max', 'min', 'min']);
        expect(minimax.result.playerById.a).toBe('max');
        expect(minimax.result.playerById.a1).toBe('min');

        // Alpha-beta: root α = 4 after A, so inside B1 (MIN, α = 4)
        // the leaf 2 sets β = 2 ≤ α and prunes B1's second leaf.
        const alphaBeta = runCustomGameTree(tree, 'alpha-beta', 'max', levels);
        expect(alphaBeta.ok).toBe(true);
        if (!alphaBeta.ok) return;
        expect(alphaBeta.result.rootValue).toBe(5);
        expect(alphaBeta.result.prunedTopIds).toEqual(['b1b']);
        expect(alphaBeta.result.evaluatedLeaves).toBeLessThan(alphaBeta.result.totalLeaves);

        // Same tree with default alternating levels solves differently:
        // level 2 MAX → A1 = 9, A2 = 6, A = min = 6; B = min(7, 5) = 5;
        // root = max(6, 5) = 6.
        const alternating = runCustomGameTree(tree, 'minimax', 'max');
        expect(alternating.ok).toBe(true);
        if (!alternating.ok) return;
        expect(alternating.result.rootValue).toBe(6);
        expect(alternating.result.levelPlayers).toEqual(['max', 'min', 'max', 'min']);
    });

    it('levelPlayerAt falls back to alternating beyond chosen levels', () => {
        expect(levelPlayerAt('max', undefined, 0)).toBe('max');
        expect(levelPlayerAt('max', undefined, 1)).toBe('min');
        expect(levelPlayerAt('min', [null, 'min'], 1)).toBe('min');
        expect(levelPlayerAt('min', [null, 'min'], 2)).toBe('min');
        expect(levelPlayerAt('min', [null, 'min'], 3)).toBe('max');
        // Level 0 is always the root player, whatever was stored.
        expect(levelPlayerAt('max', ['min'], 0)).toBe('max');
    });

    it('steps snapshot α/β and pruned branches cumulatively for playback', () => {
        const run = runCustomGameTree(examAlphaBetaTree(), 'alpha-beta', 'max');
        expect(run.ok).toBe(true);
        if (!run.ok) return;
        const pruneSteps = run.result.steps.filter((step) => step.kind === 'prune');
        expect(pruneSteps.length).toBeGreaterThan(0);
        const last = run.result.steps[run.result.steps.length - 1];
        expect(last.kind).toBe('done');
        expect(last.prunedIds).toContain('exam-c2a');
        expect(last.bounds['exam-root']).toEqual({ alpha: 11, beta: Number.POSITIVE_INFINITY });
        // An early step knows nothing about later prunes.
        expect(run.result.steps[0].prunedIds).toEqual([]);
    });
});
