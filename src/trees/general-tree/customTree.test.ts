import { describe, expect, it } from 'vitest';
import {
    CUSTOM_TRAVERSAL_LABELS,
    addCustomChild,
    addFreeNode,
    clearCustomTree,
    connectCustomNodes,
    createCustomTree,
    customNodeDepth,
    customTreeStats,
    disconnectCustomNode,
    getCustomNode,
    removeCustomNode,
    removeCustomSubtree,
    renameCustomNode,
    rerootCustomTree,
    rootsOf,
    searchCustomTree,
    setCustomNodePositions,
    starterCustomTree,
    subtreeIds,
    traverseCustomTree,
    validateCustomTree,
    type CustomTreeModel,
} from './customTree';

/** root A with children B, C, D; B has E, F; D has G. */
function sampleTree(): CustomTreeModel {
    let tree = createCustomTree();
    const add = (parentId: string | null, value: string, id: string) => {
        const result = addCustomChild(tree, parentId, value, id);
        if (!result.ok) throw new Error(result.error);
        tree = result.tree;
    };
    add(null, 'A', 'a');
    add('a', 'B', 'b');
    add('a', 'C', 'c');
    add('a', 'D', 'd');
    add('b', 'E', 'e');
    add('b', 'F', 'f');
    add('d', 'G', 'g');
    return tree;
}

/** sampleTree plus a second, unconnected tree: root X (free position) with child Y. */
function forestTree(): CustomTreeModel {
    const free = addFreeNode(sampleTree(), 'X', 300, 40, 'x');
    if (!free.ok) throw new Error(free.error);
    const child = addCustomChild(free.tree, 'x', 'Y', 'y');
    if (!child.ok) throw new Error(child.error);
    return child.tree;
}

describe('custom general tree engine', () => {
    it('starts empty and the starter is visibly non-binary', () => {
        expect(createCustomTree()).toEqual({ rootId: null, nodes: [] });
        const starter = starterCustomTree();
        expect(getCustomNode(starter, starter.rootId!)?.childrenIds).toHaveLength(3);
        expect(validateCustomTree(starter)).toEqual(starter);
    });

    it('adds a root, then unlimited children in insertion order, without mutating the input', () => {
        const empty = createCustomTree();
        const root = addCustomChild(empty, null, '  root  ', 'r');
        expect(root.ok).toBe(true);
        if (!root.ok) return;
        expect(empty.nodes).toHaveLength(0);
        expect(getCustomNode(root.tree, 'r')?.value).toBe('root');

        let tree = root.tree;
        for (const [id, value] of [['c1', '1'], ['c2', 'two'], ['c3', '3'], ['c4', '4']] as const) {
            const result = addCustomChild(tree, 'r', value, id);
            expect(result.ok).toBe(true);
            if (result.ok) tree = result.tree;
        }
        expect(getCustomNode(tree, 'r')?.childrenIds).toEqual(['c1', 'c2', 'c3', 'c4']);
        expect(tree.nodes.map((node) => node.value)).toEqual(['root', '1', 'two', '3', '4']);
    });

    it('adds blank nodes (game-tree internal nodes start empty) and rejects unknown parents', () => {
        const tree = sampleTree();
        const blank = addCustomChild(tree, 'a', '   ', 'blank');
        expect(blank.ok).toBe(true);
        if (blank.ok) {
            expect(getCustomNode(blank.tree, 'blank')?.value).toBe('');
            // Blank nodes persist: validation round-trips them.
            expect(validateCustomTree(blank.tree)).toEqual(blank.tree);
            expect(validateCustomTree(JSON.parse(JSON.stringify(blank.tree)))).toEqual(blank.tree);
        }
        const free = addFreeNode(tree, '', 10, 20, 'free-blank');
        expect(free.ok).toBe(true);
        if (free.ok) expect(getCustomNode(free.tree, 'free-blank')?.value).toBe('');
        expect(addCustomChild(tree, 'missing', 'X')).toMatchObject({ ok: false });
        expect(addCustomChild(createCustomTree(), 'missing', 'X')).toMatchObject({ ok: false });
        expect(addCustomChild(tree, 'a', 'x'.repeat(25))).toMatchObject({ ok: false });
    });

    it('adding with no parent beside existing roots starts a new tree, main root stays', () => {
        const tree = sampleTree();
        const result = addCustomChild(tree, null, 'X', 'x');
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.tree.rootId).toBe('a');
        expect(getCustomNode(result.tree, 'x')).toMatchObject({ parentId: null, childrenIds: [] });
        expect(rootsOf(result.tree)).toEqual(['a', 'x']);
        expect(validateCustomTree(result.tree)).toEqual(result.tree);
        expect(tree.nodes).toHaveLength(7);
    });

    it('allows duplicate values', () => {
        const result = addCustomChild(sampleTree(), 'c', 'B', 'b2');
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.tree.nodes.filter((node) => node.value === 'B')).toHaveLength(2);
        }
    });

    it('renames a node and can clear it back to empty', () => {
        const tree = sampleTree();
        const renamed = renameCustomNode(tree, 'c', '  hello ');
        expect(renamed.ok).toBe(true);
        if (renamed.ok) expect(getCustomNode(renamed.tree, 'c')?.value).toBe('hello');
        expect(getCustomNode(tree, 'c')?.value).toBe('C');
        const cleared = renameCustomNode(tree, 'c', '  ');
        expect(cleared.ok).toBe(true);
        if (cleared.ok) expect(getCustomNode(cleared.tree, 'c')?.value).toBe('');
        expect(renameCustomNode(tree, 'missing', 'X')).toMatchObject({ ok: false });
    });

    it('deletes a node together with its whole subtree', () => {
        const tree = sampleTree();
        const result = removeCustomSubtree(tree, 'b');
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.removedIds).toEqual(['b', 'e', 'f']);
        expect(result.tree.nodes.map((node) => node.id)).toEqual(['a', 'c', 'd', 'g']);
        expect(getCustomNode(result.tree, 'a')?.childrenIds).toEqual(['c', 'd']);
        expect(tree.nodes).toHaveLength(7);
    });

    it('deleting the root empties the tree, and clear does the same', () => {
        const result = removeCustomSubtree(sampleTree(), 'a');
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.tree).toEqual({ rootId: null, nodes: [] });
        expect(clearCustomTree()).toEqual({ rootId: null, nodes: [] });
        expect(removeCustomSubtree(sampleTree(), 'missing')).toMatchObject({ ok: false });
    });

    it('reroots by reversing the parent chain and keeping every node', () => {
        const tree = sampleTree();
        const result = rerootCustomTree(tree, 'e');
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const next = result.tree;
        expect(next.rootId).toBe('e');
        expect(next.nodes).toHaveLength(7);
        // E keeps no original children and gains B; B keeps F and gains A;
        // A keeps C and D (B was removed from its children).
        expect(getCustomNode(next, 'e')).toMatchObject({ parentId: null, childrenIds: ['b'] });
        expect(getCustomNode(next, 'b')).toMatchObject({ parentId: 'e', childrenIds: ['f', 'a'] });
        expect(getCustomNode(next, 'a')).toMatchObject({ parentId: 'b', childrenIds: ['c', 'd'] });
        expect(getCustomNode(next, 'd')?.childrenIds).toEqual(['g']);
        expect(validateCustomTree(next)).toEqual(next);
        // Input untouched.
        expect(tree.rootId).toBe('a');
        expect(getCustomNode(tree, 'e')?.parentId).toBe('b');
    });

    it('rerooting the current root is a no-op and unknown nodes fail', () => {
        const tree = sampleTree();
        const result = rerootCustomTree(tree, 'a');
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.tree).toBe(tree);
        expect(rerootCustomTree(tree, 'missing')).toMatchObject({ ok: false });
    });

    it('traverses preorder, postorder, level-order, and generalized inorder', () => {
        const tree = sampleTree();
        expect(traverseCustomTree(tree, 'preorder').values).toEqual(
            ['A', 'B', 'E', 'F', 'C', 'D', 'G'],
        );
        expect(traverseCustomTree(tree, 'postorder').values).toEqual(
            ['E', 'F', 'B', 'C', 'G', 'D', 'A'],
        );
        expect(traverseCustomTree(tree, 'levelorder').values).toEqual(
            ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
        );
        // First child subtree (B: E, B, F), then A, then C, then D's subtree (G, D).
        expect(traverseCustomTree(tree, 'inorder').values).toEqual(
            ['E', 'B', 'F', 'A', 'C', 'G', 'D'],
        );
        const steps = traverseCustomTree(tree, 'preorder').steps;
        expect(steps).toHaveLength(7);
        expect(steps[0].message).toContain('Visit A');
    });

    it('generalized inorder matches binary inorder on a binary-shaped tree', () => {
        let tree = createCustomTree();
        const add = (parentId: string | null, value: string, id: string) => {
            const result = addCustomChild(tree, parentId, value, id);
            if (!result.ok) throw new Error(result.error);
            tree = result.tree;
        };
        add(null, '2', 'n2');
        add('n2', '1', 'n1');
        add('n2', '3', 'n3');
        expect(traverseCustomTree(tree, 'inorder').values).toEqual(['1', '2', '3']);
    });

    it('searches in level order and stops at the first match', () => {
        const tree = sampleTree();
        const found = searchCustomTree(tree, 'g');
        expect(found.found).toBe(true);
        expect(found.foundNodeId).toBe('g');
        expect(found.visitedValues).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
        expect(found.comparisons).toBe(7);

        const early = searchCustomTree(tree, 'C');
        expect(early.visitedValues).toEqual(['A', 'B', 'C']);
        expect(early.steps[early.steps.length - 1]?.message).toContain('Found C');

        const missing = searchCustomTree(tree, 'Z');
        expect(missing.found).toBe(false);
        expect(missing.foundNodeId).toBeNull();
        expect(missing.comparisons).toBe(7);
    });

    it('handles empty-tree traversal and search', () => {
        const empty = createCustomTree();
        expect(traverseCustomTree(empty, 'preorder').values).toEqual([]);
        expect(searchCustomTree(empty, 'A')).toMatchObject({ found: false, comparisons: 0 });
    });

    it('reports stats, depth, and subtree ids', () => {
        const tree = sampleTree();
        expect(customTreeStats(tree)).toEqual({
            nodeCount: 7,
            treeCount: 1,
            levels: 3,
            leafCount: 4,
            maxBranching: 3,
        });
        expect(customTreeStats(createCustomTree())).toEqual({
            nodeCount: 0,
            treeCount: 0,
            levels: 0,
            leafCount: 0,
            maxBranching: 0,
        });
        expect(customNodeDepth(tree, 'a')).toBe(0);
        expect(customNodeDepth(tree, 'g')).toBe(2);
        expect(customNodeDepth(tree, 'missing')).toBeNull();
        expect(subtreeIds(tree, 'b')).toEqual(['b', 'e', 'f']);
    });

    it('validates persisted shapes and rejects broken ones', () => {
        const tree = sampleTree();
        expect(validateCustomTree(JSON.parse(JSON.stringify(tree)))).toEqual(tree);
        expect(validateCustomTree(null)).toBeNull();
        expect(validateCustomTree({ rootId: null, nodes: [] })).toEqual(createCustomTree());
        // Inconsistent link: parentId points at a node that does not list it.
        expect(validateCustomTree({
            rootId: 'a',
            nodes: [
                { id: 'a', value: 'A', parentId: null, childrenIds: [] },
                { id: 'b', value: 'B', parentId: 'a', childrenIds: [] },
            ],
        })).toBeNull();
        // Duplicate id.
        expect(validateCustomTree({
            rootId: 'a',
            nodes: [
                { id: 'a', value: 'A', parentId: null, childrenIds: [] },
                { id: 'a', value: 'A2', parentId: 'a', childrenIds: [] },
            ],
        })).toBeNull();
        // Blank value is a valid empty node (game-tree internal / unset leaf).
        expect(validateCustomTree({
            rootId: 'a',
            nodes: [{ id: 'a', value: '  ', parentId: null, childrenIds: [] }],
        })).toEqual({ rootId: 'a', nodes: [{ id: 'a', value: '', parentId: null, childrenIds: [] }] });
        // Over-long value still rejected.
        expect(validateCustomTree({
            rootId: 'a',
            nodes: [{ id: 'a', value: 'x'.repeat(25), parentId: null, childrenIds: [] }],
        })).toBeNull();
    });
});

describe('free forest: unconnected nodes, connect/disconnect, BFS/DFS', () => {
    it('addFreeNode drops an unconnected node at a position; first node becomes main root', () => {
        const empty = createCustomTree();
        const first = addFreeNode(empty, '  solo  ', 12, 34, 's');
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        expect(first.tree.rootId).toBe('s');
        expect(getCustomNode(first.tree, 's')).toEqual({
            id: 's',
            value: 'solo',
            parentId: null,
            childrenIds: [],
            x: 12,
            y: 34,
        });
        expect(empty.nodes).toHaveLength(0);

        const second = addFreeNode(first.tree, 'peer', -5, 0, 'p');
        expect(second.ok).toBe(true);
        if (!second.ok) return;
        expect(second.tree.rootId).toBe('s');
        expect(rootsOf(second.tree)).toEqual(['s', 'p']);
        expect(validateCustomTree(second.tree)).toEqual(second.tree);
    });

    it('addFreeNode applies the same value validation and rejects bad positions/ids', () => {
        const tree = forestTree();
        expect(addFreeNode(tree, '   ', 0, 0, 'blank-free')).toMatchObject({ ok: true });
        expect(addFreeNode(tree, 'x'.repeat(25), 0, 0)).toMatchObject({ ok: false });
        expect(addFreeNode(tree, 'Z', Number.NaN, 0)).toMatchObject({ ok: false });
        expect(addFreeNode(tree, 'Z', 0, Number.POSITIVE_INFINITY)).toMatchObject({ ok: false });
        expect(addFreeNode(tree, 'Z', 0, 0, 'a')).toMatchObject({ ok: false });
        expect(tree.nodes).toHaveLength(9);
    });

    it('rootsOf puts the main root first, then other roots in insertion order', () => {
        const tree = forestTree();
        expect(rootsOf(tree)).toEqual(['a', 'x']);
        const rerooted = rerootCustomTree(tree, 'x');
        expect(rerooted.ok).toBe(true);
        if (!rerooted.ok) return;
        expect(rerooted.tree.rootId).toBe('x');
        expect(rootsOf(rerooted.tree)).toEqual(['x', 'a']);
        expect(rootsOf(createCustomTree())).toEqual([]);
    });

    it('connectCustomNodes appends a root as the last child, keeping positions', () => {
        const tree = forestTree();
        const result = connectCustomNodes(tree, 'a', 'x');
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.tree.rootId).toBe('a');
        expect(getCustomNode(result.tree, 'a')?.childrenIds).toEqual(['b', 'c', 'd', 'x']);
        expect(getCustomNode(result.tree, 'x')).toMatchObject({
            parentId: 'a',
            childrenIds: ['y'],
            x: 300,
            y: 40,
        });
        expect(rootsOf(result.tree)).toEqual(['a']);
        expect(customTreeStats(result.tree).treeCount).toBe(1);
        expect(validateCustomTree(result.tree)).toEqual(result.tree);
        // Input untouched.
        expect(getCustomNode(tree, 'x')?.parentId).toBeNull();
        expect(getCustomNode(tree, 'a')?.childrenIds).toEqual(['b', 'c', 'd']);
    });

    it('connecting the main root under another tree moves the main root to that tree', () => {
        const tree = forestTree();
        const result = connectCustomNodes(tree, 'y', 'a');
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.tree.rootId).toBe('x');
        expect(getCustomNode(result.tree, 'y')?.childrenIds).toEqual(['a']);
        expect(getCustomNode(result.tree, 'a')?.parentId).toBe('y');
        expect(rootsOf(result.tree)).toEqual(['x']);
        expect(validateCustomTree(result.tree)).toEqual(result.tree);
    });

    it('connectCustomNodes rejects self, missing, already-connected, two parents, and cycles', () => {
        const tree = forestTree();
        expect(connectCustomNodes(tree, 'a', 'a')).toMatchObject({ ok: false });
        expect(connectCustomNodes(tree, 'missing', 'x')).toMatchObject({ ok: false });
        expect(connectCustomNodes(tree, 'a', 'missing')).toMatchObject({ ok: false });
        const already = connectCustomNodes(tree, 'a', 'b');
        expect(already.ok).toBe(false);
        if (!already.ok) expect(already.error).toMatch(/already connected/i);
        const twoParents = connectCustomNodes(tree, 'x', 'b');
        expect(twoParents.ok).toBe(false);
        if (!twoParents.ok) expect(twoParents.error).toMatch(/disconnect/i);
        // A is an ancestor of E: linking A under E would close a cycle.
        const cycle = connectCustomNodes(tree, 'e', 'a');
        expect(cycle.ok).toBe(false);
        if (!cycle.ok) expect(cycle.error).toMatch(/cycle/i);
        expect(connectCustomNodes(tree, 'b', 'a')).toMatchObject({ ok: false });
        expect(tree.nodes).toHaveLength(9);
        expect(validateCustomTree(tree)).toEqual(tree);
    });

    it('disconnectCustomNode frees a subtree as its own tree and errors without a parent', () => {
        const tree = forestTree();
        const result = disconnectCustomNode(tree, 'b');
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.tree.rootId).toBe('a');
        expect(getCustomNode(result.tree, 'a')?.childrenIds).toEqual(['c', 'd']);
        expect(getCustomNode(result.tree, 'b')).toMatchObject({
            parentId: null,
            childrenIds: ['e', 'f'],
        });
        expect(rootsOf(result.tree)).toEqual(['a', 'b', 'x']);
        expect(validateCustomTree(result.tree)).toEqual(result.tree);
        expect(getCustomNode(tree, 'b')?.parentId).toBe('a');

        expect(disconnectCustomNode(tree, 'a')).toMatchObject({ ok: false });
        expect(disconnectCustomNode(tree, 'x')).toMatchObject({ ok: false });
        expect(disconnectCustomNode(tree, 'missing')).toMatchObject({ ok: false });
    });

    it('a disconnected node can be reconnected elsewhere', () => {
        const cut = disconnectCustomNode(forestTree(), 'b');
        expect(cut.ok).toBe(true);
        if (!cut.ok) return;
        const joined = connectCustomNodes(cut.tree, 'y', 'b');
        expect(joined.ok).toBe(true);
        if (!joined.ok) return;
        expect(getCustomNode(joined.tree, 'b')?.parentId).toBe('y');
        expect(rootsOf(joined.tree)).toEqual(['a', 'x']);
        expect(validateCustomTree(joined.tree)).toEqual(joined.tree);
    });

    it('removeCustomNode deletes only the node; children become independent roots', () => {
        const tree = forestTree();
        const result = removeCustomNode(tree, 'b');
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.removedIds).toEqual(['b']);
        expect(result.orphanedIds).toEqual(['e', 'f']);
        expect(result.tree.rootId).toBe('a');
        expect(result.tree.nodes.map((node) => node.id)).toEqual(
            ['a', 'c', 'd', 'e', 'f', 'g', 'x', 'y'],
        );
        expect(getCustomNode(result.tree, 'a')?.childrenIds).toEqual(['c', 'd']);
        expect(getCustomNode(result.tree, 'e')?.parentId).toBeNull();
        expect(getCustomNode(result.tree, 'f')?.parentId).toBeNull();
        expect(rootsOf(result.tree)).toEqual(['a', 'e', 'f', 'x']);
        expect(validateCustomTree(result.tree)).toEqual(result.tree);
        expect(tree.nodes).toHaveLength(9);
        expect(removeCustomNode(tree, 'missing')).toMatchObject({ ok: false });
    });

    it('removing the main root promotes its first orphan; removing a lone root empties', () => {
        const result = removeCustomNode(forestTree(), 'a');
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.orphanedIds).toEqual(['b', 'c', 'd']);
        expect(result.tree.rootId).toBe('b');
        expect(rootsOf(result.tree)).toEqual(['b', 'c', 'd', 'x']);
        expect(validateCustomTree(result.tree)).toEqual(result.tree);

        const lone = addFreeNode(createCustomTree(), 'solo', 1, 2, 's');
        expect(lone.ok).toBe(true);
        if (!lone.ok) return;
        const gone = removeCustomNode(lone.tree, 's');
        expect(gone.ok).toBe(true);
        if (gone.ok) expect(gone.tree).toEqual({ rootId: null, nodes: [] });
    });

    it('removeCustomSubtree falls back to a remaining root instead of null in a forest', () => {
        const tree = forestTree();
        const mainGone = removeCustomSubtree(tree, 'a');
        expect(mainGone.ok).toBe(true);
        if (!mainGone.ok) return;
        expect(mainGone.tree.rootId).toBe('x');
        expect(mainGone.tree.nodes.map((node) => node.id)).toEqual(['x', 'y']);
        expect(validateCustomTree(mainGone.tree)).toEqual(mainGone.tree);

        const otherGone = removeCustomSubtree(tree, 'x');
        expect(otherGone.ok).toBe(true);
        if (!otherGone.ok) return;
        expect(otherGone.tree.rootId).toBe('a');
        expect(otherGone.tree.nodes).toHaveLength(7);
    });

    it('setCustomNodePositions pins existing nodes, ignores unknown ids, rejects non-finite', () => {
        const tree = forestTree();
        const result = setCustomNodePositions(tree, new Map([
            ['a', { x: 10, y: 20 }],
            ['y', { x: 320, y: 90 }],
            ['missing', { x: 0, y: 0 }],
        ]));
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(getCustomNode(result.tree, 'a')).toMatchObject({ x: 10, y: 20 });
        expect(getCustomNode(result.tree, 'y')).toMatchObject({ x: 320, y: 90 });
        expect(getCustomNode(result.tree, 'x')).toMatchObject({ x: 300, y: 40 });
        expect(result.tree.rootId).toBe('a');
        expect(validateCustomTree(result.tree)).toEqual(result.tree);
        // Input untouched.
        expect(getCustomNode(tree, 'a')?.x).toBeUndefined();

        expect(setCustomNodePositions(tree, new Map([['a', { x: Number.NaN, y: 0 }]])))
            .toMatchObject({ ok: false });
        expect(setCustomNodePositions(tree, new Map())).toMatchObject({ ok: true });
    });

    it('reroot works inside a non-main tree and makes that node the main root', () => {
        const tree = forestTree();
        const result = rerootCustomTree(tree, 'y');
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.tree.rootId).toBe('y');
        expect(getCustomNode(result.tree, 'y')).toMatchObject({
            parentId: null,
            childrenIds: ['x'],
        });
        expect(getCustomNode(result.tree, 'x')?.parentId).toBe('y');
        // The other tree is untouched and still a root.
        expect(getCustomNode(result.tree, 'a')).toMatchObject({
            parentId: null,
            childrenIds: ['b', 'c', 'd'],
        });
        expect(rootsOf(result.tree)).toEqual(['y', 'a']);
        expect(validateCustomTree(result.tree)).toEqual(result.tree);
    });

    it('labels explain BFS = level order (queue) and DFS = preorder (stack)', () => {
        expect(CUSTOM_TRAVERSAL_LABELS.bfs).toMatch(/queue/i);
        expect(CUSTOM_TRAVERSAL_LABELS.bfs).toMatch(/level order/i);
        expect(CUSTOM_TRAVERSAL_LABELS.dfs).toMatch(/stack/i);
        expect(CUSTOM_TRAVERSAL_LABELS.dfs).toMatch(/preorder/i);
        expect(Object.keys(CUSTOM_TRAVERSAL_LABELS)).toEqual(
            ['bfs', 'dfs', 'preorder', 'inorder', 'postorder', 'levelorder'],
        );
    });

    it('BFS and DFS traverse the whole forest tree by tree, matching levelorder/preorder', () => {
        const tree = forestTree();
        const bfs = traverseCustomTree(tree, 'bfs');
        expect(bfs.values).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'X', 'Y']);
        expect(traverseCustomTree(tree, 'levelorder').nodeIds).toEqual(bfs.nodeIds);

        const dfs = traverseCustomTree(tree, 'dfs');
        expect(dfs.values).toEqual(['A', 'B', 'E', 'F', 'C', 'D', 'G', 'X', 'Y']);
        expect(traverseCustomTree(tree, 'preorder').nodeIds).toEqual(dfs.nodeIds);

        expect(traverseCustomTree(tree, 'postorder').values).toEqual(
            ['E', 'F', 'B', 'C', 'G', 'D', 'A', 'Y', 'X'],
        );
        expect(traverseCustomTree(tree, 'inorder').values).toEqual(
            ['E', 'B', 'F', 'A', 'C', 'G', 'D', 'Y', 'X'],
        );
    });

    it('BFS steps carry the queue after each visit, seeding the next root', () => {
        const { steps } = traverseCustomTree(forestTree(), 'bfs');
        expect(steps.map((step) => step.frontierKind)).toEqual(
            Array.from({ length: 9 }, () => 'queue'),
        );
        expect(steps[0]).toMatchObject({ nodeId: 'a', frontier: ['b', 'c', 'd'] });
        expect(steps[1]).toMatchObject({ nodeId: 'b', frontier: ['c', 'd', 'e', 'f'] });
        // G exhausts the first tree, so X is already queued.
        expect(steps[6]).toMatchObject({ nodeId: 'g', frontier: ['x'] });
        expect(steps[7]).toMatchObject({ nodeId: 'x', frontier: ['y'] });
        expect(steps[8]).toMatchObject({ nodeId: 'y', frontier: [] });
        // Level order carries the identical queue snapshots.
        expect(traverseCustomTree(forestTree(), 'levelorder').steps).toEqual(steps);
    });

    it('DFS steps carry the stack after each visit, seeding the next root', () => {
        const { steps } = traverseCustomTree(forestTree(), 'dfs');
        expect(steps.map((step) => step.frontierKind)).toEqual(
            Array.from({ length: 9 }, () => 'stack'),
        );
        // Stack is bottom-first: the last element (b) is visited next.
        expect(steps[0]).toMatchObject({ nodeId: 'a', frontier: ['d', 'c', 'b'] });
        expect(steps[1]).toMatchObject({ nodeId: 'b', frontier: ['d', 'c', 'f', 'e'] });
        expect(steps[6]).toMatchObject({ nodeId: 'g', frontier: ['x'] });
        expect(steps[8]).toMatchObject({ nodeId: 'y', frontier: [] });
        expect(traverseCustomTree(forestTree(), 'preorder').steps).toEqual(steps);
    });

    it('inorder and postorder steps have no frontier', () => {
        for (const order of ['inorder', 'postorder'] as const) {
            const { steps } = traverseCustomTree(forestTree(), order);
            expect(steps).toHaveLength(9);
            for (const step of steps) {
                expect(step.frontier).toBeUndefined();
                expect(step.frontierKind).toBeUndefined();
            }
        }
    });

    it('search defaults to BFS and reports the method, frontier included', () => {
        const tree = forestTree();
        const found = searchCustomTree(tree, 'y');
        expect(found.method).toBe('bfs');
        expect(found.found).toBe(true);
        expect(found.foundNodeId).toBe('y');
        expect(found.visitedValues).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'X', 'Y']);
        expect(found.comparisons).toBe(9);
        expect(found.steps[0]).toMatchObject({ frontier: ['b', 'c', 'd'], frontierKind: 'queue' });
        expect(found.steps[found.steps.length - 1]?.message).toContain('Found y');
    });

    it('search follows the chosen method across the forest (dfs, inorder, levelorder)', () => {
        const tree = forestTree();
        const dfs = searchCustomTree(tree, 'F', 'dfs');
        expect(dfs.method).toBe('dfs');
        expect(dfs.visitedValues).toEqual(['A', 'B', 'E', 'F']);
        expect(dfs.steps[0]).toMatchObject({ frontier: ['d', 'c', 'b'], frontierKind: 'stack' });

        const preorder = searchCustomTree(tree, 'F', 'preorder');
        expect(preorder.visitedNodeIds).toEqual(dfs.visitedNodeIds);
        expect(preorder.steps[0]?.frontierKind).toBe('stack');

        const inorder = searchCustomTree(tree, 'A', 'inorder');
        expect(inorder.method).toBe('inorder');
        expect(inorder.visitedValues).toEqual(['E', 'B', 'F', 'A']);
        expect(inorder.steps[0]?.frontier).toBeUndefined();

        const level = searchCustomTree(tree, 'Y', 'levelorder');
        expect(level.visitedValues).toEqual(
            searchCustomTree(tree, 'Y', 'bfs').visitedValues,
        );
        expect(level.steps[0]?.frontierKind).toBe('queue');

        const postorder = searchCustomTree(tree, 'B', 'postorder');
        expect(postorder.visitedValues).toEqual(['E', 'F', 'B']);
    });

    it('search reports not-found after scanning every tree, and echoes the method', () => {
        const tree = forestTree();
        for (const method of ['bfs', 'dfs', 'inorder'] as const) {
            const missing = searchCustomTree(tree, 'Z', method);
            expect(missing).toMatchObject({
                found: false,
                foundNodeId: null,
                method,
                comparisons: 9,
            });
            expect(missing.steps).toHaveLength(9);
        }
        expect(searchCustomTree(tree, '  ', 'dfs')).toMatchObject({
            found: false,
            method: 'dfs',
            comparisons: 0,
        });
        expect(searchCustomTree(createCustomTree(), 'A', 'dfs')).toMatchObject({
            found: false,
            method: 'dfs',
            comparisons: 0,
        });
    });

    it('stats count trees and take levels across the forest', () => {
        const tree = forestTree();
        expect(customTreeStats(tree)).toEqual({
            nodeCount: 9,
            treeCount: 2,
            levels: 3,
            leafCount: 5,
            maxBranching: 3,
        });
        expect(customNodeDepth(tree, 'x')).toBe(0);
        expect(customNodeDepth(tree, 'y')).toBe(1);
    });

    it('validate accepts a forest with positions and legacy single-tree data as-is', () => {
        const tree = forestTree();
        expect(validateCustomTree(JSON.parse(JSON.stringify(tree)))).toEqual(tree);

        const legacy = {
            rootId: 'a',
            nodes: [
                { id: 'a', value: 'A', parentId: null, childrenIds: ['b'] },
                { id: 'b', value: 'B', parentId: 'a', childrenIds: [] },
            ],
        };
        expect(validateCustomTree(legacy)).toEqual(legacy);

        const positioned = {
            rootId: 'b',
            nodes: [
                { id: 'a', value: 'A', parentId: null, childrenIds: [], x: 1.5, y: -2 },
                { id: 'b', value: 'B', parentId: null, childrenIds: ['c'] },
                { id: 'c', value: 'C', parentId: 'b', childrenIds: [], x: 0 },
            ],
        };
        expect(validateCustomTree(positioned)).toEqual(positioned);
    });

    it('validate rejects cycles, two parents, a non-root rootId, and bad positions', () => {
        // Cycle reachable from the claimed root (root has a parent).
        expect(validateCustomTree({
            rootId: 'a',
            nodes: [
                { id: 'a', value: 'A', parentId: 'b', childrenIds: ['b'] },
                { id: 'b', value: 'B', parentId: 'a', childrenIds: ['a'] },
            ],
        })).toBeNull();
        // Detached cycle beside a valid tree.
        expect(validateCustomTree({
            rootId: 'a',
            nodes: [
                { id: 'a', value: 'A', parentId: null, childrenIds: [] },
                { id: 'b', value: 'B', parentId: 'c', childrenIds: ['c'] },
                { id: 'c', value: 'C', parentId: 'b', childrenIds: ['b'] },
            ],
        })).toBeNull();
        // C claimed by two parents.
        expect(validateCustomTree({
            rootId: 'a',
            nodes: [
                { id: 'a', value: 'A', parentId: null, childrenIds: ['b', 'c'] },
                { id: 'b', value: 'B', parentId: 'a', childrenIds: ['c'] },
                { id: 'c', value: 'C', parentId: 'a', childrenIds: [] },
            ],
        })).toBeNull();
        // rootId names a non-root.
        expect(validateCustomTree({
            rootId: 'b',
            nodes: [
                { id: 'a', value: 'A', parentId: null, childrenIds: ['b'] },
                { id: 'b', value: 'B', parentId: 'a', childrenIds: [] },
            ],
        })).toBeNull();
        // Non-finite / non-number positions.
        expect(validateCustomTree({
            rootId: 'a',
            nodes: [{ id: 'a', value: 'A', parentId: null, childrenIds: [], x: Number.NaN }],
        })).toBeNull();
        expect(validateCustomTree({
            rootId: 'a',
            nodes: [{ id: 'a', value: 'A', parentId: null, childrenIds: [], y: '3' }],
        })).toBeNull();
        // Nodes present but no main root.
        expect(validateCustomTree({
            rootId: null,
            nodes: [{ id: 'a', value: 'A', parentId: null, childrenIds: [] }],
        })).toBeNull();
    });
});
