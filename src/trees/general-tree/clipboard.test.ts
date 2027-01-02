import { describe, expect, it } from 'vitest';
import { starterCustomTree, validateCustomTree } from './customTree';
import { copyCustomTreeSelection, pasteCustomTreeClipboard } from './clipboard';

describe('custom tree clipboard', () => {
    it('copies the selected subtree once, even with descendants selected', () => {
        const tree = starterCustomTree();
        // 20 and its child 15 both selected: 15 rides inside 20's copy.
        const clipboard = copyCustomTreeSelection(
            tree,
            new Set(['starter-20', 'starter-15']),
        );
        expect(clipboard?.nodes.map((node) => node.value)).toEqual(['20', '15']);
        expect(clipboard?.nodes[1].parentSourceId).toBe('starter-20');
        expect(copyCustomTreeSelection(tree, new Set())).toBeNull();
    });

    it('paste plants a fresh subtree in the forest with new ids', () => {
        const tree = starterCustomTree();
        const clipboard = copyCustomTreeSelection(tree, new Set(['starter-5']))!;
        const { tree: pasted, newRootIds, newNodeIds } = pasteCustomTreeClipboard(tree, clipboard);

        expect(pasted.nodes).toHaveLength(tree.nodes.length + 3); // 5, 2, 7
        expect(newRootIds).toHaveLength(1);
        expect(newNodeIds).toHaveLength(3);
        const newRoot = pasted.nodes.find((node) => node.id === newRootIds[0])!;
        expect(newRoot.value).toBe('5');
        expect(newRoot.parentId).toBeNull();
        expect(newRoot.childrenIds).toHaveLength(2);
        expect(pasted.rootId).toBe(tree.rootId);
        expect(validateCustomTree(pasted)).not.toBeNull();
        // Original untouched.
        expect(tree.nodes).toHaveLength(7);
    });

    it('paste into an empty forest becomes the main root', () => {
        const tree = starterCustomTree();
        const clipboard = copyCustomTreeSelection(tree, new Set(['starter-35']))!;
        const { tree: pasted, newRootIds } = pasteCustomTreeClipboard(
            { rootId: null, nodes: [] },
            clipboard,
        );
        expect(pasted.rootId).toBe(newRootIds[0]);
        expect(pasted.nodes).toHaveLength(1);
    });
});
