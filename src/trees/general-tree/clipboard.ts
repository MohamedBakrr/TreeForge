import { v4 as uuidv4 } from 'uuid';
import {
    CustomTreeModel,
    CustomTreeNode,
    CustomTreeNodeId,
    getCustomNode,
    subtreeIds,
} from './customTree';

/**
 * Copy / paste / duplicate for the free-form tree workspace.
 *
 * Copying takes the selected SUBTREES: when a node and its descendant are
 * both selected, the descendant already rides inside the ancestor's copy,
 * so only topmost selected nodes become clipboard roots. Pasting plants
 * each copied subtree as a new tree in the forest (fresh ids, values kept
 * as-is — duplicate values are legal here), offset from the original when
 * positions are stored.
 */

export interface CustomTreeClipboard {
    /** Copied nodes in parent-before-child order. */
    nodes: Array<{
        sourceId: CustomTreeNodeId;
        value: string;
        /** Source id of the copied parent, null for a copied root. */
        parentSourceId: CustomTreeNodeId | null;
        x?: number;
        y?: number;
    }>;
}

export function copyCustomTreeSelection(
    tree: CustomTreeModel,
    selectedIds: ReadonlySet<CustomTreeNodeId>,
): CustomTreeClipboard | null {
    const hasSelectedAncestor = (nodeId: CustomTreeNodeId): boolean => {
        let parentId = getCustomNode(tree, nodeId)?.parentId ?? null;
        const seen = new Set<CustomTreeNodeId>();
        while (parentId && !seen.has(parentId)) {
            if (selectedIds.has(parentId)) return true;
            seen.add(parentId);
            parentId = getCustomNode(tree, parentId)?.parentId ?? null;
        }
        return false;
    };

    const topmost = tree.nodes
        .filter((node) => selectedIds.has(node.id) && !hasSelectedAncestor(node.id))
        .map((node) => node.id);
    if (topmost.length === 0) return null;

    const nodes: CustomTreeClipboard['nodes'] = [];
    const visit = (nodeId: CustomTreeNodeId, parentSourceId: CustomTreeNodeId | null) => {
        const node = getCustomNode(tree, nodeId);
        if (!node) return;
        nodes.push({
            sourceId: node.id,
            value: node.value,
            parentSourceId,
            ...(node.x !== undefined ? { x: node.x } : {}),
            ...(node.y !== undefined ? { y: node.y } : {}),
        });
        for (const childId of node.childrenIds) visit(childId, node.id);
    };
    for (const rootId of topmost) visit(rootId, null);

    // subtreeIds sanity: every copied node appears exactly once.
    const expected = topmost.reduce((sum, id) => sum + subtreeIds(tree, id).length, 0);
    if (nodes.length !== expected) return null;
    return { nodes };
}

export interface PasteCustomTreeResult {
    tree: CustomTreeModel;
    /** Ids of the pasted subtree roots, in clipboard order. */
    newRootIds: CustomTreeNodeId[];
    /** Every pasted node id (for selecting the whole paste). */
    newNodeIds: CustomTreeNodeId[];
}

export function pasteCustomTreeClipboard(
    tree: CustomTreeModel,
    clipboard: CustomTreeClipboard,
    offset: { x: number; y: number } = { x: 48, y: 48 },
): PasteCustomTreeResult {
    const idMap = new Map<CustomTreeNodeId, CustomTreeNodeId>();
    for (const entry of clipboard.nodes) idMap.set(entry.sourceId, uuidv4());

    const childrenOf = new Map<CustomTreeNodeId, CustomTreeNodeId[]>();
    for (const entry of clipboard.nodes) {
        if (entry.parentSourceId) {
            const siblings = childrenOf.get(entry.parentSourceId) ?? [];
            siblings.push(entry.sourceId);
            childrenOf.set(entry.parentSourceId, siblings);
        }
    }

    const newNodes: CustomTreeNode[] = clipboard.nodes.map((entry) => ({
        id: idMap.get(entry.sourceId)!,
        value: entry.value,
        parentId: entry.parentSourceId ? idMap.get(entry.parentSourceId)! : null,
        childrenIds: (childrenOf.get(entry.sourceId) ?? []).map((childId) => idMap.get(childId)!),
        ...(entry.x !== undefined ? { x: Math.round(entry.x + offset.x) } : {}),
        ...(entry.y !== undefined ? { y: Math.round(entry.y + offset.y) } : {}),
    }));

    const newRootIds = clipboard.nodes
        .filter((entry) => entry.parentSourceId === null)
        .map((entry) => idMap.get(entry.sourceId)!);

    return {
        tree: {
            rootId: tree.rootId ?? newRootIds[0] ?? null,
            nodes: [...tree.nodes, ...newNodes],
        },
        newRootIds,
        newNodeIds: newNodes.map((node) => node.id),
    };
}
