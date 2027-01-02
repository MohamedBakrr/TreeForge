/**
 * Pure engine for the "build your own" general (n-ary) tree workspace.
 *
 * Unlike the BST/AVL workspaces there is no ordering rule here: a node may
 * hold any text or number label and may have any number of children, added
 * in the order the user creates them. Duplicate values are allowed — search
 * simply reports the first match in the chosen traversal order.
 *
 * The model is a FOREST: nodes may sit unconnected on the canvas (free
 * position `x`/`y`), each node has at most one parent, cycles are rejected,
 * and several roots (`parentId: null`) may coexist. `rootId` names the main
 * root; traversal, search, and stats walk every root in `rootsOf` order
 * (main root first, then the remaining roots in insertion order), finishing
 * one tree before starting the next.
 *
 * Every operation returns a NEW tree and leaves the input untouched, so React
 * state updates are natural. Errors are returned as data (never thrown) so
 * the UI can surface them inline, mirroring the graph model conventions.
 */

import { v4 as uuidv4 } from 'uuid';

export type CustomTreeNodeId = string;

export interface CustomTreeNode {
    id: CustomTreeNodeId;
    /**
     * Display value: free text or a number typed as text. May be empty:
     * game-tree nodes start blank and only leaves carry a utility, so an
     * empty value means "not set yet" (internal game node, or a leaf
     * still waiting for its number).
     */
    value: string;
    parentId: CustomTreeNodeId | null;
    /** Child order is insertion order (left to right on the canvas). */
    childrenIds: CustomTreeNodeId[];
    /** Optional free-canvas position; absent means "lay me out automatically". */
    x?: number;
    y?: number;
}

export interface CustomTreeModel {
    /**
     * The main root. Other roots (`parentId: null`) may exist beside it;
     * `null` only while the forest is empty.
     */
    rootId: CustomTreeNodeId | null;
    /** Insertion-ordered node list; lookups go through `getCustomNode`. */
    nodes: CustomTreeNode[];
}

export type CustomTreeResult<T extends object = object> =
    | ({ ok: true; tree: CustomTreeModel } & T)
    | { ok: false; error: string };

export const MAX_CUSTOM_VALUE_LENGTH = 24;

export type CustomTraversalOrder =
    | 'bfs'
    | 'dfs'
    | 'preorder'
    | 'inorder'
    | 'postorder'
    | 'levelorder';

export const CUSTOM_TRAVERSAL_LABELS: Record<CustomTraversalOrder, string> = {
    bfs: 'BFS · breadth-first search with a queue — same visit order as level order',
    dfs: 'DFS · depth-first search with a stack — same visit order as preorder',
    preorder: 'Preorder · node, then children left to right (stack; same visit order as DFS)',
    inorder: 'Inorder (generalized) · first child, node, remaining children',
    postorder: 'Postorder · children left to right, then node',
    levelorder: 'Level order · breadth-first, level by level (queue; same visit order as BFS)',
};

export interface CustomTreeStep {
    nodeId: CustomTreeNodeId;
    value: string;
    message: string;
    /**
     * Snapshot of the frontier AFTER visiting (and expanding) this node:
     * the queue for bfs/levelorder (front first, so `frontier[0]` is next)
     * or the stack for dfs/preorder (bottom first, so the LAST element is
     * next). When a tree is exhausted the next root is already seeded, so
     * the frontier shows where the walk continues. Absent for
     * inorder/postorder, which have no queue/stack frontier.
     */
    frontier?: CustomTreeNodeId[];
    frontierKind?: 'queue' | 'stack';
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
    /** Traversal order the search scanned in. */
    method: CustomTraversalOrder;
    foundNodeId: CustomTreeNodeId | null;
    /** Nodes compared, in `method` order, stopping at the match. */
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

/**
 * Every root in the forest: the main root (`rootId`) first when it is a
 * root, then the remaining roots in insertion order. Traversal, search, and
 * stats all walk the forest in this order.
 */
export function rootsOf(tree: CustomTreeModel): CustomTreeNodeId[] {
    const roots = tree.nodes.filter((node) => node.parentId === null).map((node) => node.id);
    if (tree.rootId && roots.includes(tree.rootId)) {
        return [tree.rootId, ...roots.filter((id) => id !== tree.rootId)];
    }
    return roots;
}

/** Trimmed value, empty allowed (blank node); null only when too long. */
function normalizeValue(raw: string): string | null {
    const value = raw.trim();
    if (value.length > MAX_CUSTOM_VALUE_LENGTH) return null;
    return value;
}

function valueError(): { ok: false; error: string } {
    return { ok: false, error: `Enter a value of at most ${MAX_CUSTOM_VALUE_LENGTH} characters.` };
}

/** Human-readable node name for messages; blank nodes read as “(empty)”. */
export function customNodeLabel(value: string): string {
    return value.trim() ? value : '(empty)';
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

function insertionOrder(tree: CustomTreeModel): CustomTreeNodeId[] {
    return tree.nodes.map((node) => node.id);
}

/** Root of the tree `nodeId` belongs to (itself when it is a root). */
function componentRootId(
    tree: CustomTreeModel,
    nodeId: CustomTreeNodeId,
): CustomTreeNodeId | null {
    let node = getCustomNode(tree, nodeId);
    if (!node) return null;
    const seen = new Set<CustomTreeNodeId>([node.id]);
    while (node.parentId) {
        const parent = getCustomNode(tree, node.parentId);
        if (!parent || seen.has(parent.id)) break;
        seen.add(parent.id);
        node = parent;
    }
    return node.id;
}

/** True when `ancestorId` sits on the parent chain above `nodeId`. */
function isAncestorOf(
    tree: CustomTreeModel,
    ancestorId: CustomTreeNodeId,
    nodeId: CustomTreeNodeId,
): boolean {
    let node = getCustomNode(tree, nodeId);
    const seen = new Set<CustomTreeNodeId>();
    while (node?.parentId && !seen.has(node.id)) {
        seen.add(node.id);
        if (node.parentId === ancestorId) return true;
        node = getCustomNode(tree, node.parentId);
    }
    return false;
}

/**
 * Main-root fallback after a removal: keep `rootId` while it still exists,
 * otherwise the first remaining root in insertion order, else `null`.
 */
function fallbackRootId(
    tree: CustomTreeModel,
    byId: Map<CustomTreeNodeId, CustomTreeNode>,
    order: CustomTreeNodeId[],
): CustomTreeNodeId | null {
    if (tree.rootId && byId.has(tree.rootId)) return tree.rootId;
    for (const id of order) {
        if (byId.get(id)?.parentId === null) return id;
    }
    return null;
}

/**
 * Add a node. With `parentId: null` the node becomes a new root beside any
 * existing trees (the main root stays put; on an empty forest the new node
 * becomes the main root). Otherwise the parent must exist and the new node
 * is appended as its last child (children are unlimited).
 */
export function addCustomChild(
    tree: CustomTreeModel,
    parentId: CustomTreeNodeId | null,
    rawValue: string,
    id: CustomTreeNodeId = uuidv4(),
): CustomTreeResult<{ nodeId: CustomTreeNodeId }> {
    const value = normalizeValue(rawValue);
    if (value === null) return valueError();
    if (getCustomNode(tree, id)) {
        return { ok: false, error: 'That node id is already in use.' };
    }

    const byId = cloneNodes(tree);
    const node: CustomTreeNode = { id, value, parentId, childrenIds: [] };

    if (parentId === null) {
        byId.set(id, node);
        return {
            ok: true,
            nodeId: id,
            tree: toModel(tree.rootId ?? id, byId, [...insertionOrder(tree), id]),
        };
    }

    const parent = byId.get(parentId);
    if (!parent) return { ok: false, error: 'Select an existing node as the parent first.' };

    parent.childrenIds.push(id);
    byId.set(id, node);
    return {
        ok: true,
        nodeId: id,
        tree: toModel(tree.rootId ?? componentRootId(tree, parentId), byId, [
            ...insertionOrder(tree),
            id,
        ]),
    };
}

/**
 * Drop a new unconnected node at a free-canvas position. It starts as its
 * own tree; the main root stays put, or becomes this node on an empty
 * forest. Connect it later with `connectCustomNodes`.
 */
export function addFreeNode(
    tree: CustomTreeModel,
    rawValue: string,
    x: number,
    y: number,
    id: CustomTreeNodeId = uuidv4(),
): CustomTreeResult<{ nodeId: CustomTreeNodeId }> {
    const value = normalizeValue(rawValue);
    if (value === null) return valueError();
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
        return { ok: false, error: 'Position must be finite numbers.' };
    }
    if (getCustomNode(tree, id)) {
        return { ok: false, error: 'That node id is already in use.' };
    }

    const byId = cloneNodes(tree);
    byId.set(id, { id, value, parentId: null, childrenIds: [], x, y });
    return {
        ok: true,
        nodeId: id,
        tree: toModel(tree.rootId ?? id, byId, [...insertionOrder(tree), id]),
    };
}

/**
 * Make `childId` a child of `parentId` (appended as its last child),
 * keeping both nodes' positions and subtrees. The child must currently be
 * a root: a node keeps at most one parent, and linking a root under one of
 * its own descendants would close a cycle. When the child was the main
 * root, the main root becomes the root of the parent's tree.
 */
export function connectCustomNodes(
    tree: CustomTreeModel,
    parentId: CustomTreeNodeId,
    childId: CustomTreeNodeId,
): CustomTreeResult {
    if (parentId === childId) {
        return { ok: false, error: 'A node cannot be its own parent.' };
    }
    const parent = getCustomNode(tree, parentId);
    if (!parent) return { ok: false, error: 'Parent node not found.' };
    const child = getCustomNode(tree, childId);
    if (!child) return { ok: false, error: 'Child node not found.' };
    if (child.parentId === parentId || parent.childrenIds.includes(childId)) {
        return { ok: false, error: 'Those nodes are already connected.' };
    }
    if (child.parentId !== null) {
        return {
            ok: false,
            error: 'The child already has a parent. Disconnect its current link first.',
        };
    }
    if (isAncestorOf(tree, childId, parentId)) {
        return {
            ok: false,
            error: 'That link would create a cycle: the child is an ancestor of the parent.',
        };
    }

    const byId = cloneNodes(tree);
    byId.get(parentId)!.childrenIds.push(childId);
    byId.get(childId)!.parentId = parentId;
    const rootId =
        tree.rootId === childId || tree.rootId === null
            ? componentRootId(tree, parentId)
            : tree.rootId;
    return { ok: true, tree: toModel(rootId, byId, insertionOrder(tree)) };
}

/**
 * Cut the link between a node and its parent; the node (with its subtree)
 * becomes an independent root. The main root stays put.
 */
export function disconnectCustomNode(
    tree: CustomTreeModel,
    nodeId: CustomTreeNodeId,
): CustomTreeResult {
    const target = getCustomNode(tree, nodeId);
    if (!target) return { ok: false, error: 'Node not found.' };
    if (target.parentId === null) {
        return { ok: false, error: 'That node has no parent to disconnect.' };
    }

    const byId = cloneNodes(tree);
    const parent = byId.get(target.parentId);
    if (parent) parent.childrenIds = parent.childrenIds.filter((id) => id !== nodeId);
    byId.get(nodeId)!.parentId = null;
    const rootId = tree.rootId ?? componentRootId(tree, target.parentId);
    return { ok: true, tree: toModel(rootId, byId, insertionOrder(tree)) };
}

export function renameCustomNode(
    tree: CustomTreeModel,
    nodeId: CustomTreeNodeId,
    rawValue: string,
): CustomTreeResult {
    const value = normalizeValue(rawValue);
    if (value === null) return valueError();
    if (!getCustomNode(tree, nodeId)) return { ok: false, error: 'Node not found.' };

    const byId = cloneNodes(tree);
    byId.get(nodeId)!.value = value;
    return { ok: true, tree: toModel(tree.rootId, byId, insertionOrder(tree)) };
}

/**
 * Pin free-canvas positions for the nodes that exist; ids that are not in
 * the forest are ignored. Positions must be finite numbers.
 */
export function setCustomNodePositions(
    tree: CustomTreeModel,
    positions: ReadonlyMap<string, { x: number; y: number }>,
): CustomTreeResult {
    const byId = cloneNodes(tree);
    for (const [id, position] of positions) {
        const node = byId.get(id);
        if (!node) continue;
        if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
            return { ok: false, error: 'Positions must be finite numbers.' };
        }
        node.x = position.x;
        node.y = position.y;
    }
    return { ok: true, tree: toModel(tree.rootId, byId, insertionOrder(tree)) };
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
 * Delete a single node; its children become independent roots with their
 * subtrees intact. When the deleted node was the main root, its first
 * orphaned child becomes the main root (or the next remaining root when it
 * had no children). Use `removeCustomSubtree` to delete a whole subtree.
 */
export function removeCustomNode(
    tree: CustomTreeModel,
    nodeId: CustomTreeNodeId,
): CustomTreeResult<{ removedIds: CustomTreeNodeId[]; orphanedIds: CustomTreeNodeId[] }> {
    const target = getCustomNode(tree, nodeId);
    if (!target) return { ok: false, error: 'Node not found.' };

    const orphanedIds = target.childrenIds.filter((id) => getCustomNode(tree, id));
    const byId = cloneNodes(tree);
    byId.delete(nodeId);
    if (target.parentId) {
        const parent = byId.get(target.parentId);
        if (parent) parent.childrenIds = parent.childrenIds.filter((id) => id !== nodeId);
    }
    for (const id of orphanedIds) {
        const orphan = byId.get(id);
        if (orphan) orphan.parentId = null;
    }

    const order = insertionOrder(tree).filter((id) => id !== nodeId);
    const rootId =
        tree.rootId === nodeId
            ? (orphanedIds[0] ?? fallbackRootId({ ...tree, rootId: null }, byId, order))
            : fallbackRootId(tree, byId, order);
    return {
        ok: true,
        removedIds: [nodeId],
        orphanedIds,
        tree: toModel(rootId, byId, order),
    };
}

/**
 * Delete a node together with its whole subtree. Other trees in the forest
 * stay; when the main root's subtree goes, the next remaining root becomes
 * the main root (`null` only when nothing is left).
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

    const order = insertionOrder(tree).filter((id) => !removed.has(id));
    return {
        ok: true,
        removedIds,
        tree: toModel(fallbackRootId(tree, byId, order), byId, order),
    };
}

/**
 * Make `nodeId` the main root by reversing every parent/child link on the
 * path from its own tree's root down to it; other trees are untouched.
 * Subtrees hanging off that path keep their shape; each former parent
 * becomes the last child of its former child, so the flipped chain reads in
 * a stable, documented order.
 */
export function rerootCustomTree(
    tree: CustomTreeModel,
    nodeId: CustomTreeNodeId,
): CustomTreeResult {
    const target = getCustomNode(tree, nodeId);
    if (!target) return { ok: false, error: 'Node not found.' };
    if (tree.rootId === nodeId) return { ok: true, tree };

    // Path from the target up to its tree's root: [target, parent, …, root].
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

    return { ok: true, tree: toModel(nodeId, byId, insertionOrder(tree)) };
}

export function clearCustomTree(): CustomTreeModel {
    return createCustomTree();
}

interface TraversalEntry {
    nodeId: CustomTreeNodeId;
    frontier?: CustomTreeNodeId[];
    frontierKind?: 'queue' | 'stack';
}

/**
 * Visit entries for the whole forest, one tree at a time in `rootsOf`
 * order. bfs/levelorder share the queue walk and dfs/preorder share the
 * stack walk, so each pair yields identical visit order and frontier
 * snapshots; inorder/postorder carry no frontier.
 */
function traversalEntries(tree: CustomTreeModel, order: CustomTraversalOrder): TraversalEntry[] {
    const roots = rootsOf(tree);
    const entries: TraversalEntry[] = [];
    const seen = new Set<CustomTreeNodeId>();
    const freshChildren = (node: CustomTreeNode): CustomTreeNodeId[] =>
        node.childrenIds.filter((id) => !seen.has(id) && getCustomNode(tree, id));

    if (order === 'bfs' || order === 'levelorder') {
        let nextRoot = 0;
        const queue: CustomTreeNodeId[] = [];
        const seedNextRoot = () => {
            while (nextRoot < roots.length && seen.has(roots[nextRoot])) nextRoot += 1;
            if (nextRoot < roots.length) {
                queue.push(roots[nextRoot]);
                seen.add(roots[nextRoot]);
                nextRoot += 1;
            }
        };
        seedNextRoot();
        for (let head = 0; head < queue.length; head += 1) {
            const node = getCustomNode(tree, queue[head]);
            if (!node) continue;
            const children = freshChildren(node);
            for (const id of children) seen.add(id);
            queue.push(...children);
            if (head === queue.length - 1) seedNextRoot();
            entries.push({
                nodeId: node.id,
                frontier: queue.slice(head + 1),
                frontierKind: 'queue',
            });
        }
        return entries;
    }

    if (order === 'dfs' || order === 'preorder') {
        let nextRoot = 0;
        const stack: CustomTreeNodeId[] = [];
        const seedNextRoot = () => {
            while (nextRoot < roots.length && seen.has(roots[nextRoot])) nextRoot += 1;
            if (nextRoot < roots.length) {
                stack.push(roots[nextRoot]);
                seen.add(roots[nextRoot]);
                nextRoot += 1;
            }
        };
        seedNextRoot();
        while (stack.length > 0) {
            const node = getCustomNode(tree, stack.pop()!);
            if (!node) continue;
            const children = freshChildren(node);
            for (const id of children) seen.add(id);
            // Push reversed so children pop left to right.
            for (let i = children.length - 1; i >= 0; i -= 1) stack.push(children[i]);
            if (stack.length === 0) seedNextRoot();
            entries.push({ nodeId: node.id, frontier: [...stack], frontierKind: 'stack' });
        }
        return entries;
    }

    const visit = (nodeId: CustomTreeNodeId) => {
        const node = getCustomNode(tree, nodeId);
        if (!node || seen.has(node.id)) return;
        seen.add(node.id);
        if (order === 'postorder') {
            node.childrenIds.forEach(visit);
            entries.push({ nodeId: node.id });
        } else {
            // Generalized inorder: first child's subtree, then the node,
            // then every remaining child's subtree left to right. For a
            // binary tree this is exactly left, node, right.
            const [first, ...rest] = node.childrenIds;
            if (first) visit(first);
            entries.push({ nodeId: node.id });
            rest.forEach(visit);
        }
    };
    roots.forEach(visit);
    return entries;
}

export function traverseCustomTree(
    tree: CustomTreeModel,
    order: CustomTraversalOrder,
): CustomTraversalResult {
    const entries = traversalEntries(tree, order);
    const nodeIds = entries.map((entry) => entry.nodeId);
    const values = nodeIds.map((id) => getCustomNode(tree, id)?.value ?? '');
    const steps: CustomTreeStep[] = entries.map((entry, index) => ({
        nodeId: entry.nodeId,
        value: values[index],
        message: `Visit ${customNodeLabel(values[index])} (${index + 1} of ${nodeIds.length}).`,
        ...(entry.frontier ? { frontier: entry.frontier, frontierKind: entry.frontierKind } : {}),
    }));
    return { order, nodeIds, values, steps };
}

const SEARCH_SCAN_PHRASES: Record<CustomTraversalOrder, string> = {
    bfs: 'keep scanning level by level',
    levelorder: 'keep scanning level by level',
    dfs: 'keep scanning depth-first',
    preorder: 'keep scanning depth-first',
    inorder: 'keep scanning in inorder',
    postorder: 'keep scanning in postorder',
};

/**
 * Search by visiting nodes in the chosen traversal order (default BFS, the
 * historical level-order scan) across the whole forest until the first
 * match. Steps are the traversal steps up to the match, frontier included
 * for bfs/levelorder/dfs/preorder. Comparison trims whitespace and ignores
 * letter case, so text and number labels behave the same way. There is no
 * ordering rule to exploit in a free tree, so every node may be compared.
 */
export function searchCustomTree(
    tree: CustomTreeModel,
    rawTarget: string,
    method: CustomTraversalOrder = 'bfs',
): CustomSearchResult {
    const target = rawTarget.trim();
    const visitedNodeIds: CustomTreeNodeId[] = [];
    const steps: CustomTreeStep[] = [];
    let foundNodeId: CustomTreeNodeId | null = null;

    if (target) {
        for (const entry of traversalEntries(tree, method)) {
            const node = getCustomNode(tree, entry.nodeId);
            if (!node) continue;
            visitedNodeIds.push(node.id);
            const matches = node.value.toLowerCase() === target.toLowerCase();
            steps.push({
                nodeId: node.id,
                value: node.value,
                message: matches
                    ? `Found ${target} after ${visitedNodeIds.length} comparison${visitedNodeIds.length === 1 ? '' : 's'}.`
                    : `Compare ${target} with ${customNodeLabel(node.value)} — no match, ${SEARCH_SCAN_PHRASES[method]}.`,
                ...(entry.frontier
                    ? { frontier: entry.frontier, frontierKind: entry.frontierKind }
                    : {}),
            });
            if (matches) {
                foundNodeId = node.id;
                break;
            }
        }
    }

    return {
        found: foundNodeId !== null,
        target,
        method,
        foundNodeId,
        visitedNodeIds,
        visitedValues: visitedNodeIds.map((id) => getCustomNode(tree, id)?.value ?? ''),
        comparisons: visitedNodeIds.length,
        steps,
    };
}

export interface CustomTreeStats {
    nodeCount: number;
    /** Number of trees in the forest (roots); 0 when empty. */
    treeCount: number;
    /** Deepest tree's number of levels; 0 empty, 1 for a lone root. */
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
    const roots = rootsOf(tree);
    const queue: Array<{ id: CustomTreeNodeId; depth: number }> = roots.map((id) => ({
        id,
        depth: 1,
    }));
    const seen = new Set<CustomTreeNodeId>(roots);
    for (let head = 0; head < queue.length; head += 1) {
        const { id, depth } = queue[head];
        const node = getCustomNode(tree, id);
        if (!node) continue;
        levels = Math.max(levels, depth);
        for (const childId of node.childrenIds) {
            if (seen.has(childId)) continue;
            seen.add(childId);
            queue.push({ id: childId, depth: depth + 1 });
        }
    }
    return { nodeCount: tree.nodes.length, treeCount: roots.length, levels, leafCount, maxBranching };
}

/** Depth of a node within its tree (root = 0), or null when missing. */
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
 * parent/child links (so no node has two parents), `rootId` naming an
 * actual root, every node reachable from some root exactly once (which
 * rejects cycles), and finite positions when present. A forest is valid,
 * and legacy single-tree data without positions validates as-is. Returns a
 * clean model or null; never throws.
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
            !node.childrenIds.every((child) => typeof child === 'string' && child.length > 0) ||
            (node.x !== undefined && (typeof node.x !== 'number' || !Number.isFinite(node.x))) ||
            (node.y !== undefined && (typeof node.y !== 'number' || !Number.isFinite(node.y)))
        ) {
            return null;
        }
        ids.add(node.id);
        nodes.push({
            id: node.id,
            value: (node.value as string).trim(),
            parentId: node.parentId as string | null,
            childrenIds: [...(node.childrenIds as string[])],
            ...(node.x !== undefined ? { x: node.x as number } : {}),
            ...(node.y !== undefined ? { y: node.y as number } : {}),
        });
    }

    const rootId = record.rootId as string | null;
    if (nodes.length === 0) return rootId === null ? createCustomTree() : null;
    if (!rootId || !ids.has(rootId)) return null;

    const tree: CustomTreeModel = { rootId, nodes };
    if (getCustomNode(tree, rootId)?.parentId !== null) return null;
    for (const node of nodes) {
        if (node.parentId !== null && !ids.has(node.parentId)) return null;
        if (new Set(node.childrenIds).size !== node.childrenIds.length) return null;
        for (const childId of node.childrenIds) {
            if (childId === node.id) return null;
            // Also rejects a child claimed by two parents: its single
            // parentId can only agree with one of them.
            if (getCustomNode(tree, childId)?.parentId !== node.id) return null;
        }
        if (node.parentId && !getCustomNode(tree, node.parentId)?.childrenIds.includes(node.id)) {
            return null;
        }
    }

    // Every node reachable from some root exactly once (also rejects cycles:
    // a cyclic component has no root to be reached from).
    const reached = rootsOf(tree).flatMap((id) => subtreeIds(tree, id));
    if (reached.length !== nodes.length || new Set(reached).size !== nodes.length) return null;

    return tree;
}
