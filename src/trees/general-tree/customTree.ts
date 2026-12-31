/**
 * Pure engine for the "build your own" general (n-ary) tree workspace.
 *
 * Unlike the BST/AVL workspaces there is no ordering rule here: a node may
 * hold any text or number label and may have any number of children, added
 * in the order the user creates them. Duplicate values are allowed — search
 * simply reports the first match in level order.
 *
 * Every operation returns a NEW tree and leaves the input untouched, so React
 * state updates are natural. Errors are returned as data (never thrown) so
 * the UI can surface them inline, mirroring the graph model conventions.
 */

import { v4 as uuidv4 } from 'uuid';

export type CustomTreeNodeId = string;

export interface CustomTreeNode {
    id: CustomTreeNodeId;
    /** Display value: free text or a number typed as text. Never empty. */
    value: string;
    parentId: CustomTreeNodeId | null;
    /** Child order is insertion order (left to right on the canvas). */
    childrenIds: CustomTreeNodeId[];
}

export interface CustomTreeModel {
    rootId: CustomTreeNodeId | null;
    /** Insertion-ordered node list; lookups go through `getCustomNode`. */
    nodes: CustomTreeNode[];
}

export type CustomTreeResult<T extends object = object> =
    | ({ ok: true; tree: CustomTreeModel } & T)
    | { ok: false; error: string };

export const MAX_CUSTOM_VALUE_LENGTH = 24;

export type CustomTraversalOrder = 'preorder' | 'inorder' | 'postorder' | 'levelorder';

export const CUSTOM_TRAVERSAL_LABELS: Record<CustomTraversalOrder, string> = {
    preorder: 'Preorder · node, then children left to right',
    inorder: 'Inorder (generalized) · first child, node, remaining children',
    postorder: 'Postorder · children left to right, then node',
    levelorder: 'Level order · breadth-first, level by level',
};

export interface CustomTreeStep {
    nodeId: CustomTreeNodeId;
    value: string;
    message: string;
}

export interface CustomTraversalResult {
    order: CustomTraversalOrder;
    nodeIds: CustomTreeNodeId[];
    values: string[];
    steps: CustomTreeStep[];
}

export interface CustomSearchResult {
    found: boolean;
    target: string;
    foundNodeId: CustomTreeNodeId | null;
    /** Nodes compared, in level order, stopping at the match. */
    visitedNodeIds: CustomTreeNodeId[];
    visitedValues: string[];
    comparisons: number;
    steps: CustomTreeStep[];
}

export function createCustomTree(): CustomTreeModel {
    return { rootId: null, nodes: [] };
}

/**
 * Friendly starter shape: the root has three children, so it is visibly not
 * a binary tree the moment the workspace opens.
 */
export function starterCustomTree(): CustomTreeModel {
    const node = (
        id: string,
        value: string,
        parentId: string | null,
        childrenIds: string[],
    ): CustomTreeNode => ({ id, value, parentId, childrenIds });

    return {
        rootId: 'starter-root',
        nodes: [
            node('starter-root', '10', null, ['starter-5', 'starter-20', 'starter-35']),
            node('starter-5', '5', 'starter-root', ['starter-2', 'starter-7']),
            node('starter-20', '20', 'starter-root', ['starter-15']),
            node('starter-35', '35', 'starter-root', []),
            node('starter-2', '2', 'starter-5', []),
            node('starter-7', '7', 'starter-5', []),
            node('starter-15', '15', 'starter-20', []),
        ],
    };
}

export function getCustomNode(
    tree: CustomTreeModel,
    nodeId: CustomTreeNodeId,
): CustomTreeNode | undefined {
    return tree.nodes.find((node) => node.id === nodeId);
}

function normalizeValue(raw: string): string | null {
    const value = raw.trim();
    if (!value || value.length > MAX_CUSTOM_VALUE_LENGTH) return null;
    return value;
}

function cloneNodes(tree: CustomTreeModel): Map<CustomTreeNodeId, CustomTreeNode> {
    return new Map(
        tree.nodes.map((node) => [node.id, { ...node, childrenIds: [...node.childrenIds] }]),
    );
}

function toModel(
    rootId: CustomTreeNodeId | null,
    byId: Map<CustomTreeNodeId, CustomTreeNode>,
    order: CustomTreeNodeId[],
): CustomTreeModel {
    return {
        rootId,
        nodes: order.flatMap((id) => {
            const node = byId.get(id);
            return node ? [node] : [];
        }),
    };
}

/**
 * Add a node. With `parentId: null` the node becomes the root, which is only
 * allowed while the tree is empty; otherwise the parent must exist and the
 * new node is appended as its last child (children are unlimited).
 */
export function addCustomChild(
    tree: CustomTreeModel,
    parentId: CustomTreeNodeId | null,
    rawValue: string,
    id: CustomTreeNodeId = uuidv4(),
): CustomTreeResult<{ nodeId: CustomTreeNodeId }> {
    const value = normalizeValue(rawValue);
    if (value === null) {
        return {
            ok: false,
            error: `Enter a value of 1–${MAX_CUSTOM_VALUE_LENGTH} characters.`,
        };
    }
    if (getCustomNode(tree, id)) {
        return { ok: false, error: 'That node id is already in use.' };
    }

    const byId = cloneNodes(tree);
    const order = tree.nodes.map((node) => node.id);
    const node: CustomTreeNode = { id, value, parentId, childrenIds: [] };

    if (parentId === null) {
        if (tree.rootId !== null) {
            return {
                ok: false,
                error: 'This tree already has a root. Select a node to add a child to it.',
            };
        }
        byId.set(id, node);
        return { ok: true, nodeId: id, tree: toModel(id, byId, [...order, id]) };
    }

    const parent = byId.get(parentId);
    if (!parent) return { ok: false, error: 'Select an existing node as the parent first.' };

    parent.childrenIds.push(id);
    byId.set(id, node);
    return { ok: true, nodeId: id, tree: toModel(tree.rootId, byId, [...order, id]) };
}

export function renameCustomNode(
    tree: CustomTreeModel,
    nodeId: CustomTreeNodeId,
    rawValue: string,
): CustomTreeResult {
    const value = normalizeValue(rawValue);
    if (value === null) {
        return {
            ok: false,
            error: `Enter a value of 1–${MAX_CUSTOM_VALUE_LENGTH} characters.`,
        };
    }
    if (!getCustomNode(tree, nodeId)) return { ok: false, error: 'Node not found.' };

    const byId = cloneNodes(tree);
    byId.get(nodeId)!.value = value;
    return { ok: true, tree: toModel(tree.rootId, byId, tree.nodes.map((node) => node.id)) };
}

/** Ids of the subtree rooted at `nodeId`, node first (preorder). */
export function subtreeIds(tree: CustomTreeModel, nodeId: CustomTreeNodeId): CustomTreeNodeId[] {
    const result: CustomTreeNodeId[] = [];
    const stack = [nodeId];
    const seen = new Set<CustomTreeNodeId>();
    while (stack.length > 0) {
        const current = stack.pop()!;
        if (seen.has(current)) continue;
        const node = getCustomNode(tree, current);
        if (!node) continue;
        seen.add(current);
        result.push(current);
        // Push reversed so children pop left to right.
        for (let i = node.childrenIds.length - 1; i >= 0; i -= 1) {
            stack.push(node.childrenIds[i]);
        }
    }
    return result;
}

/**
 * Delete a node together with its whole subtree. Removing the root empties
 * the tree. The UI states this behavior next to the delete button.
 */
export function removeCustomSubtree(
    tree: CustomTreeModel,
    nodeId: CustomTreeNodeId,
): CustomTreeResult<{ removedIds: CustomTreeNodeId[] }> {
    const target = getCustomNode(tree, nodeId);
    if (!target) return { ok: false, error: 'Node not found.' };

    const removedIds = subtreeIds(tree, nodeId);
    const removed = new Set(removedIds);
    const byId = cloneNodes(tree);
    for (const id of removed) byId.delete(id);
    if (target.parentId) {
        const parent = byId.get(target.parentId);
        if (parent) parent.childrenIds = parent.childrenIds.filter((id) => id !== nodeId);
    }

    const rootId = tree.rootId === nodeId ? null : tree.rootId;
    const order = tree.nodes.map((node) => node.id).filter((id) => !removed.has(id));
    return { ok: true, removedIds, tree: toModel(rootId, byId, order) };
}

/**
 * Make `nodeId` the new root by reversing every parent/child link on the
 * path from the old root down to it. Subtrees hanging off that path keep
 * their shape; each former parent becomes the last child of its former
 * child, so the flipped chain reads in a stable, documented order.
 */
export function rerootCustomTree(
    tree: CustomTreeModel,
    nodeId: CustomTreeNodeId,
): CustomTreeResult {
    const target = getCustomNode(tree, nodeId);
    if (!target) return { ok: false, error: 'Node not found.' };
    if (tree.rootId === nodeId) return { ok: true, tree };

    // Path from the target up to the old root: [target, parent, …, root].
    const path: CustomTreeNodeId[] = [];
    let current: CustomTreeNode | undefined = target;
    const seen = new Set<CustomTreeNodeId>();
    while (current && !seen.has(current.id)) {
        seen.add(current.id);
        path.push(current.id);
        current = current.parentId ? getCustomNode(tree, current.parentId) : undefined;
    }

    const byId = cloneNodes(tree);
    for (let i = 0; i < path.length - 1; i += 1) {
        const child = byId.get(path[i])!;
        const parent = byId.get(path[i + 1])!;
        parent.childrenIds = parent.childrenIds.filter((id) => id !== child.id);
        child.childrenIds.push(parent.id);
        parent.parentId = child.id;
    }
    byId.get(nodeId)!.parentId = null;

    return { ok: true, tree: toModel(nodeId, byId, tree.nodes.map((node) => node.id)) };
}

export function clearCustomTree(): CustomTreeModel {
    return createCustomTree();
}

function traversalNodeIds(tree: CustomTreeModel, order: CustomTraversalOrder): CustomTreeNodeId[] {
    if (!tree.rootId) return [];
    const result: CustomTreeNodeId[] = [];

    if (order === 'levelorder') {
        const queue = [tree.rootId];
        for (let head = 0; head < queue.length; head += 1) {
            const node = getCustomNode(tree, queue[head]);
            if (!node) continue;
            result.push(node.id);
            queue.push(...node.childrenIds);
        }
        return result;
    }

    const visit = (nodeId: CustomTreeNodeId) => {
        const node = getCustomNode(tree, nodeId);
        if (!node) return;
        if (order === 'preorder') {
            result.push(node.id);
            node.childrenIds.forEach(visit);
        } else if (order === 'postorder') {
            node.childrenIds.forEach(visit);
            result.push(node.id);
        } else {
            // Generalized inorder: first child's subtree, then the node,
            // then every remaining child's subtree left to right. For a
            // binary tree this is exactly left, node, right.
            const [first, ...rest] = node.childrenIds;
            if (first) visit(first);
            result.push(node.id);
            rest.forEach(visit);
        }
    };
    visit(tree.rootId);
    return result;
}

export function traverseCustomTree(
    tree: CustomTreeModel,
    order: CustomTraversalOrder,
): CustomTraversalResult {
    const nodeIds = traversalNodeIds(tree, order);
    const values = nodeIds.map((id) => getCustomNode(tree, id)?.value ?? '');
    const steps = nodeIds.map((nodeId, index) => ({
        nodeId,
        value: values[index],
        message: `Visit ${values[index]} (${index + 1} of ${nodeIds.length}).`,
    }));
    return { order, nodeIds, values, steps };
}

/**
 * Search by visiting nodes in level order (breadth-first) until the first
 * match. Comparison trims whitespace and ignores letter case, so text and
 * number labels behave the same way. There is no ordering rule to exploit
 * in a free tree, so every node may be compared.
 */
export function searchCustomTree(tree: CustomTreeModel, rawTarget: string): CustomSearchResult {
    const target = rawTarget.trim();
    const visitedNodeIds: CustomTreeNodeId[] = [];
    const steps: CustomTreeStep[] = [];
    let foundNodeId: CustomTreeNodeId | null = null;

    if (tree.rootId && target) {
        const queue = [tree.rootId];
        for (let head = 0; head < queue.length; head += 1) {
            const node = getCustomNode(tree, queue[head]);
            if (!node) continue;
            visitedNodeIds.push(node.id);
            const matches = node.value.toLowerCase() === target.toLowerCase();
            steps.push({
                nodeId: node.id,
                value: node.value,
                message: matches
                    ? `Found ${target} after ${visitedNodeIds.length} comparison${visitedNodeIds.length === 1 ? '' : 's'}.`
                    : `Compare ${target} with ${node.value} — no match, keep scanning level by level.`,
            });
            if (matches) {
                foundNodeId = node.id;
                break;
            }
            queue.push(...node.childrenIds);
        }
    }

    return {
        found: foundNodeId !== null,
        target,
        foundNodeId,
        visitedNodeIds,
        visitedValues: visitedNodeIds.map((id) => getCustomNode(tree, id)?.value ?? ''),
        comparisons: visitedNodeIds.length,
        steps,
    };
}

export interface CustomTreeStats {
    nodeCount: number;
    /** Number of levels; 0 for an empty tree, 1 for a lone root. */
    levels: number;
    leafCount: number;
    /** Largest number of children any node has. */
    maxBranching: number;
}

export function customTreeStats(tree: CustomTreeModel): CustomTreeStats {
    let levels = 0;
    let leafCount = 0;
    let maxBranching = 0;
    for (const node of tree.nodes) {
        if (node.childrenIds.length === 0) leafCount += 1;
        maxBranching = Math.max(maxBranching, node.childrenIds.length);
    }
    if (tree.rootId) {
        const queue: Array<{ id: CustomTreeNodeId; depth: number }> = [
            { id: tree.rootId, depth: 1 },
        ];
        for (let head = 0; head < queue.length; head += 1) {
            const { id, depth } = queue[head];
            const node = getCustomNode(tree, id);
            if (!node) continue;
            levels = Math.max(levels, depth);
            for (const childId of node.childrenIds) queue.push({ id: childId, depth: depth + 1 });
        }
    }
    return { nodeCount: tree.nodes.length, levels, leafCount, maxBranching };
}

/** Depth of a node (root = 0), or null when the node is missing. */
export function customNodeDepth(tree: CustomTreeModel, nodeId: CustomTreeNodeId): number | null {
    let node = getCustomNode(tree, nodeId);
    if (!node) return null;
    let depth = 0;
    const seen = new Set<CustomTreeNodeId>([node.id]);
    while (node.parentId) {
        const parent = getCustomNode(tree, node.parentId);
        if (!parent || seen.has(parent.id)) return null;
        seen.add(parent.id);
        depth += 1;
        node = parent;
    }
    return depth;
}

/**
 * Structural validation for persisted data: unique ids, consistent
 * parent/child links, exactly one root reachable to every node, no cycles.
 * Returns a clean model or null; never throws.
 */
export function validateCustomTree(value: unknown): CustomTreeModel | null {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    if (!Array.isArray(record.nodes)) return null;
    if (record.rootId !== null && typeof record.rootId !== 'string') return null;

    const nodes: CustomTreeNode[] = [];
    const ids = new Set<string>();
    for (const entry of record.nodes) {
        if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return null;
        const node = entry as Record<string, unknown>;
        if (
            typeof node.id !== 'string' || !node.id || ids.has(node.id) ||
            typeof node.value !== 'string' || normalizeValue(node.value) === null ||
            (node.parentId !== null && typeof node.parentId !== 'string') ||
            !Array.isArray(node.childrenIds) ||
            !node.childrenIds.every((child) => typeof child === 'string' && child.length > 0)
        ) {
            return null;
        }
        ids.add(node.id);
        nodes.push({
            id: node.id,
            value: (node.value as string).trim(),
            parentId: node.parentId as string | null,
            childrenIds: [...(node.childrenIds as string[])],
        });
    }

    const rootId = record.rootId as string | null;
    if (nodes.length === 0) return rootId === null ? createCustomTree() : null;
    if (!rootId || !ids.has(rootId)) return null;

    const tree: CustomTreeModel = { rootId, nodes };
    for (const node of nodes) {
        if (node.id === rootId) {
            if (node.parentId !== null) return null;
        } else if (!node.parentId || !ids.has(node.parentId)) {
            return null;
        }
        if (new Set(node.childrenIds).size !== node.childrenIds.length) return null;
        for (const childId of node.childrenIds) {
            if (childId === node.id) return null;
            if (getCustomNode(tree, childId)?.parentId !== node.id) return null;
        }
        if (node.parentId && !getCustomNode(tree, node.parentId)?.childrenIds.includes(node.id)) {
            return null;
        }
    }

    // Every node reachable from the root exactly once (also rejects cycles).
    const reached = subtreeIds(tree, rootId);
    if (reached.length !== nodes.length || new Set(reached).size !== nodes.length) return null;

    return tree;
}
