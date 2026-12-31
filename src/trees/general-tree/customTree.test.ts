import { describe, expect, it } from 'vitest';
import {
    addCustomChild,
    clearCustomTree,
    createCustomTree,
    customNodeDepth,
    customTreeStats,
    getCustomNode,
    removeCustomSubtree,
    renameCustomNode,
    rerootCustomTree,
    searchCustomTree,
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

    it('rejects empty values, a second root, and unknown parents as data', () => {
        const tree = sampleTree();
        expect(addCustomChild(tree, 'a', '   ')).toMatchObject({ ok: false });
        expect(addCustomChild(tree, null, 'X')).toMatchObject({ ok: false });
        expect(addCustomChild(tree, 'missing', 'X')).toMatchObject({ ok: false });
        expect(addCustomChild(createCustomTree(), 'missing', 'X')).toMatchObject({ ok: false });
    });

    it('allows duplicate values', () => {
        const result = addCustomChild(sampleTree(), 'c', 'B', 'b2');
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.tree.nodes.filter((node) => node.value === 'B')).toHaveLength(2);
        }
    });

    it('renames a node and rejects blank values', () => {
        const tree = sampleTree();
        const renamed = renameCustomNode(tree, 'c', '  hello ');
        expect(renamed.ok).toBe(true);
        if (renamed.ok) expect(getCustomNode(renamed.tree, 'c')?.value).toBe('hello');
        expect(getCustomNode(tree, 'c')?.value).toBe('C');
        expect(renameCustomNode(tree, 'c', '')).toMatchObject({ ok: false });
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
            levels: 3,
            leafCount: 4,
            maxBranching: 3,
        });
        expect(customTreeStats(createCustomTree()).levels).toBe(0);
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
        // Orphan: node unreachable from the root.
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
        // Blank value.
        expect(validateCustomTree({
            rootId: 'a',
            nodes: [{ id: 'a', value: '  ', parentId: null, childrenIds: [] }],
        })).toBeNull();
    });
});
