/**
 * Pure search + traversal traces for binary trees (BST / AVL workspaces).
 *
 * No React, no mutation: given the node map and a root, produce the same
 * TraceEvent stream the workspace playback already understands, plus a
 * structured result for the results panel.
 */

import { BinaryTreeNode, NodeId } from '../core/types';
import { TraceEvent } from '../trace/events';

export type TraversalOrder = 'bfs' | 'dfs' | 'inorder' | 'preorder' | 'postorder' | 'levelorder';

export const TRAVERSAL_LABELS: Record<TraversalOrder, string> = {
    bfs: 'BFS (breadth-first)',
    dfs: 'DFS (depth-first)',
    inorder: 'inorder',
    preorder: 'preorder',
    postorder: 'postorder',
    levelorder: 'level-order',
};

export type TreeSearchMethod = 'bst' | 'bfs' | 'dfs' | 'inorder' | 'preorder' | 'postorder' | 'levelorder';

export const TREE_SEARCH_METHOD_LABELS: Record<TreeSearchMethod, string> = {
    bst: 'BST search · smaller left, larger right',
    bfs: 'BFS search · queue (breadth-first)',
    dfs: 'DFS search · stack (depth-first)',
    inorder: 'Inorder scan · left, node, right',
    preorder: 'Preorder scan · node, left, right',
    postorder: 'Postorder scan · left, right, node',
    levelorder: 'Level-order scan · top to bottom, left to right',
};

export interface TreeSearchResult {
    found: boolean;
    target: number;
    /** Values compared, in the order they were compared — the search path. */
    path: number[];
    pathNodeIds: NodeId[];
    comparisons: number;
    events: TraceEvent[];
}

export interface TreeTraversalResult {
    order: TraversalOrder;
    values: number[];
    visitedNodeIds: NodeId[];
    events: TraceEvent[];
}

type NodeMap = ReadonlyMap<NodeId, BinaryTreeNode<number>>;

function formatFrontier(nodes: NodeMap, ids: NodeId[]): string {
    const values = ids
        .map((id) => nodes.get(id)?.value)
        .filter((value): value is number => value !== undefined);
    return `[${values.join(', ')}]`;
}

function childIds(node: BinaryTreeNode<number>): NodeId[] {
    return [node.leftId, node.rightId].filter((id): id is NodeId => id !== null);
}

/**
 * Classic BST search: compare at each node, go left when the target is
 * smaller, right when larger, stop on equality or a missing child.
 * Works unchanged on AVL trees because they keep the BST ordering rule.
 */
function searchBst(nodes: NodeMap, rootId: NodeId | null, target: number): TreeSearchResult {
    const events: TraceEvent[] = [
        { type: 'start', value: target, message: `Searching for ${target}. Start at the root.` },
    ];
    const path: number[] = [];
    const pathNodeIds: NodeId[] = [];
    let currentId = rootId;

    while (currentId) {
        const node = nodes.get(currentId);
        if (!node) break;
        path.push(node.value);
        pathNodeIds.push(node.id);
        events.push({
            type: 'visit',
            nodeId: node.id,
            value: node.value,
            comparedValue: target,
            message: `Compare ${target} with ${node.value}.`,
        });

        if (target === node.value) {
            events.push({
                type: 'found',
                nodeId: node.id,
                value: node.value,
                message: `Found ${target} after ${path.length} comparison${path.length === 1 ? '' : 's'}.`,
            });
            return { found: true, target, path, pathNodeIds, comparisons: path.length, events };
        }

        const goLeft = target < node.value;
        events.push({
            type: 'compare',
            nodeId: node.id,
            value: node.value,
            comparedValue: target,
            message: goLeft
                ? `${target} is smaller than ${node.value} — go left.`
                : `${target} is larger than ${node.value} — go right.`,
        });
        currentId = goLeft ? node.leftId : node.rightId;
    }

    events.push({
        type: 'not_found',
        value: target,
        message: path.length === 0
            ? `The tree is empty, so ${target} cannot be found.`
            : `${target} is not in the tree. The search fell off a leaf after ${path.length} comparison${path.length === 1 ? '' : 's'}.`,
    });
    return { found: false, target, path, pathNodeIds, comparisons: path.length, events };
}

/**
 * Scan search for the non-BST methods: compare nodes one by one in the
 * method's visit order until a match or the order is exhausted. BFS keeps
 * its frontier in a queue and DFS in a stack, and their step messages show
 * that frontier as it changes; the classic orders simply walk their order.
 */
function searchByScan(
    nodes: NodeMap,
    rootId: NodeId | null,
    target: number,
    method: Exclude<TreeSearchMethod, 'bst'>,
): TreeSearchResult {
    const path: number[] = [];
    const pathNodeIds: NodeId[] = [];

    const notFound = (events: TraceEvent[]): TreeSearchResult => {
        events.push({
            type: 'not_found',
            value: target,
            message: path.length === 0
                ? `The tree is empty, so ${target} cannot be found.`
                : `${target} is not in the tree. Scanned all ${path.length} node${path.length === 1 ? '' : 's'} in ${method} order without a match.`,
        });
        return { found: false, target, path, pathNodeIds, comparisons: path.length, events };
    };

    if (method === 'bfs') {
        const queue: NodeId[] = rootId && nodes.has(rootId) ? [rootId] : [];
        const events: TraceEvent[] = [{
            type: 'start',
            value: target,
            message: queue.length > 0
                ? `Searching for ${target} with BFS. Enqueue the root into the queue. Queue: ${formatFrontier(nodes, queue)}.`
                : `Searching for ${target} with BFS. The queue starts empty because the tree is empty. Queue: [].`,
        }];

        while (queue.length > 0) {
            const nodeId = queue.shift() as NodeId;
            const node = nodes.get(nodeId);
            if (!node) continue;
            path.push(node.value);
            pathNodeIds.push(node.id);
            events.push({
                type: 'visit',
                nodeId: node.id,
                value: node.value,
                comparedValue: target,
                message: `Dequeue ${node.value} from the front of the queue and compare ${target} with ${node.value}. Queue: ${formatFrontier(nodes, queue)}.`,
            });

            if (target === node.value) {
                events.push({
                    type: 'found',
                    nodeId: node.id,
                    value: node.value,
                    message: `Found ${target} after ${path.length} comparison${path.length === 1 ? '' : 's'}. Queue: ${formatFrontier(nodes, queue)}.`,
                });
                return { found: true, target, path, pathNodeIds, comparisons: path.length, events };
            }

            const children = childIds(node).filter((id) => nodes.has(id));
            queue.push(...children);
            const childValues = children.map((id) => nodes.get(id)?.value).join(', ');
            events.push({
                type: 'compare',
                nodeId: node.id,
                value: node.value,
                comparedValue: target,
                message: children.length > 0
                    ? `${target} is not ${node.value} — enqueue its children (${childValues}) at the back of the queue. Queue: ${formatFrontier(nodes, queue)}.`
                    : `${target} is not ${node.value} — no children to enqueue. Queue: ${formatFrontier(nodes, queue)}.`,
            });
        }

        return notFound(events);
    }

    if (method === 'dfs') {
        const stack: NodeId[] = rootId && nodes.has(rootId) ? [rootId] : [];
        const events: TraceEvent[] = [{
            type: 'start',
            value: target,
            message: stack.length > 0
                ? `Searching for ${target} with DFS. Push the root onto the stack. Stack (top last): ${formatFrontier(nodes, stack)}.`
                : `Searching for ${target} with DFS. The stack starts empty because the tree is empty. Stack (top last): [].`,
        }];

        while (stack.length > 0) {
            const nodeId = stack.pop() as NodeId;
            const node = nodes.get(nodeId);
            if (!node) continue;
            path.push(node.value);
            pathNodeIds.push(node.id);
            events.push({
                type: 'visit',
                nodeId: node.id,
                value: node.value,
                comparedValue: target,
                message: `Pop ${node.value} from the top of the stack and compare ${target} with ${node.value}. Stack (top last): ${formatFrontier(nodes, stack)}.`,
            });

            if (target === node.value) {
                events.push({
                    type: 'found',
                    nodeId: node.id,
                    value: node.value,
                    message: `Found ${target} after ${path.length} comparison${path.length === 1 ? '' : 's'}. Stack (top last): ${formatFrontier(nodes, stack)}.`,
                });
                return { found: true, target, path, pathNodeIds, comparisons: path.length, events };
            }

            // Push right before left so the left child is on top and popped
            // next — that is what makes the visit order match preorder.
            const right = node.rightId && nodes.has(node.rightId) ? node.rightId : null;
            const left = node.leftId && nodes.has(node.leftId) ? node.leftId : null;
            if (right) stack.push(right);
            if (left) stack.push(left);
            const pushed: string[] = [];
            if (right) pushed.push(`right ${nodes.get(right)?.value}`);
            if (left) pushed.push(`left ${nodes.get(left)?.value}`);
            events.push({
                type: 'compare',
                nodeId: node.id,
                value: node.value,
                comparedValue: target,
                message: pushed.length > 0
                    ? `${target} is not ${node.value} — push its children onto the stack (${pushed.join(', then ')}${left && right ? `, so ${nodes.get(left)?.value} is on top` : ''}). Stack (top last): ${formatFrontier(nodes, stack)}.`
                    : `${target} is not ${node.value} — no children to push onto the stack. Stack (top last): ${formatFrontier(nodes, stack)}.`,
            });
        }

        return notFound(events);
    }

    const events: TraceEvent[] = [{
        type: 'start',
        value: target,
        message: `Searching for ${target}. Scan the nodes in ${TRAVERSAL_LABELS[method]} order, comparing each one.`,
    }];
    const orderedIds = traverseTree(nodes, rootId, method).visitedNodeIds;

    for (const nodeId of orderedIds) {
        const node = nodes.get(nodeId);
        if (!node) continue;
        path.push(node.value);
        pathNodeIds.push(node.id);
        events.push({
            type: 'visit',
            nodeId: node.id,
            value: node.value,
            comparedValue: target,
            message: `Compare ${target} with ${node.value}.`,
        });

        if (target === node.value) {
            events.push({
                type: 'found',
                nodeId: node.id,
                value: node.value,
                message: `Found ${target} after ${path.length} comparison${path.length === 1 ? '' : 's'}.`,
            });
            return { found: true, target, path, pathNodeIds, comparisons: path.length, events };
        }

        events.push({
            type: 'compare',
            nodeId: node.id,
            value: node.value,
            comparedValue: target,
            message: `${target} is not ${node.value} — continue to the next node in ${TRAVERSAL_LABELS[method]} order.`,
        });
    }

    return notFound(events);
}

/**
 * Search by the chosen method. 'bst' is the classic directed search;
 * every other method scans nodes in that traversal's visit order
 * (BFS = level-order via a queue, DFS = preorder via a stack).
 */
export function searchTreeByMethod(
    nodes: NodeMap,
    rootId: NodeId | null,
    target: number,
    method: TreeSearchMethod = 'bst',
): TreeSearchResult & { method: TreeSearchMethod } {
    const result = method === 'bst'
        ? searchBst(nodes, rootId, target)
        : searchByScan(nodes, rootId, target, method);
    return { ...result, method };
}

export function searchTreeValue(nodes: NodeMap, rootId: NodeId | null, target: number): TreeSearchResult {
    const { found, target: searchedTarget, path, pathNodeIds, comparisons, events } =
        searchTreeByMethod(nodes, rootId, target, 'bst');
    return { found, target: searchedTarget, path, pathNodeIds, comparisons, events };
}

export function traverseTree(nodes: NodeMap, rootId: NodeId | null, order: TraversalOrder): TreeTraversalResult {
    const events: TraceEvent[] = [
        { type: 'start', message: `Starting ${TRAVERSAL_LABELS[order]} traversal.` },
    ];
    const values: number[] = [];
    const visitedNodeIds: NodeId[] = [];

    const visit = (nodeId: NodeId, message?: string) => {
        const node = nodes.get(nodeId);
        if (!node) return;
        values.push(node.value);
        visitedNodeIds.push(nodeId);
        events.push({ type: 'visit', nodeId, value: node.value, message: message ?? `Visiting ${node.value}.` });
    };

    const walk = (nodeId: NodeId | null) => {
        if (!nodeId) return;
        const node = nodes.get(nodeId);
        if (!node) return;
        events.push({
            type: 'compare',
            nodeId,
            value: node.value,
            message: order === 'inorder'
                ? `Inspect ${node.value}; visit it after its left subtree.`
                : order === 'preorder'
                    ? `Inspect ${node.value}; visit it before its subtrees.`
                    : `Inspect ${node.value}; visit it after both subtrees.`,
        });
        if (order === 'preorder') visit(nodeId);
        walk(node.leftId);
        if (order === 'inorder') visit(nodeId);
        walk(node.rightId);
        if (order === 'postorder') visit(nodeId);
    };

    if (order === 'bfs') {
        // Same visit order as level-order, told as an explicit queue:
        // dequeue from the front, visit, enqueue children at the back.
        const queue: NodeId[] = rootId && nodes.has(rootId) ? [rootId] : [];
        if (queue.length > 0) {
            const root = nodes.get(queue[0]) as BinaryTreeNode<number>;
            events.push({
                type: 'compare',
                nodeId: root.id,
                value: root.value,
                message: `Enqueue the root ${root.value} into the queue. Queue: ${formatFrontier(nodes, queue)}.`,
            });
        }
        while (queue.length > 0) {
            const nodeId = queue.shift() as NodeId;
            const node = nodes.get(nodeId);
            if (!node) continue;
            events.push({
                type: 'compare',
                nodeId,
                value: node.value,
                message: `Dequeue ${node.value} from the front of the queue. Queue: ${formatFrontier(nodes, queue)}.`,
            });
            const children = childIds(node).filter((id) => nodes.has(id));
            queue.push(...children);
            const childValues = children.map((id) => nodes.get(id)?.value).join(', ');
            visit(nodeId, children.length > 0
                ? `Visiting ${node.value}; enqueue its children (${childValues}) at the back of the queue. Queue: ${formatFrontier(nodes, queue)}.`
                : `Visiting ${node.value}; no children to enqueue. Queue: ${formatFrontier(nodes, queue)}.`);
        }
    } else if (order === 'dfs') {
        // Same visit order as preorder, told as an explicit stack:
        // pop from the top, visit, push right then left so left pops next.
        const stack: NodeId[] = rootId && nodes.has(rootId) ? [rootId] : [];
        if (stack.length > 0) {
            const root = nodes.get(stack[0]) as BinaryTreeNode<number>;
            events.push({
                type: 'compare',
                nodeId: root.id,
                value: root.value,
                message: `Push the root ${root.value} onto the stack. Stack (top last): ${formatFrontier(nodes, stack)}.`,
            });
        }
        while (stack.length > 0) {
            const nodeId = stack.pop() as NodeId;
            const node = nodes.get(nodeId);
            if (!node) continue;
            events.push({
                type: 'compare',
                nodeId,
                value: node.value,
                message: `Pop ${node.value} from the top of the stack. Stack (top last): ${formatFrontier(nodes, stack)}.`,
            });
            const right = node.rightId && nodes.has(node.rightId) ? node.rightId : null;
            const left = node.leftId && nodes.has(node.leftId) ? node.leftId : null;
            if (right) stack.push(right);
            if (left) stack.push(left);
            const pushed: string[] = [];
            if (right) pushed.push(`right ${nodes.get(right)?.value}`);
            if (left) pushed.push(`left ${nodes.get(left)?.value}`);
            visit(nodeId, pushed.length > 0
                ? `Visiting ${node.value}; push its children onto the stack (${pushed.join(', then ')}${left && right ? `, so ${nodes.get(left)?.value} is on top` : ''}). Stack (top last): ${formatFrontier(nodes, stack)}.`
                : `Visiting ${node.value}; no children to push onto the stack. Stack (top last): ${formatFrontier(nodes, stack)}.`);
        }
    } else if (order === 'levelorder') {
        const queue = rootId ? [rootId] : [];
        for (let index = 0; index < queue.length; index += 1) {
            const nodeId = queue[index];
            const node = nodes.get(nodeId);
            if (!node) continue;
            events.push({
                type: 'compare',
                nodeId,
                value: node.value,
                message: `Remove ${node.value} from the queue and visit it; enqueue its children.`,
            });
            visit(nodeId);
            if (node.leftId) queue.push(node.leftId);
            if (node.rightId) queue.push(node.rightId);
        }
    } else {
        walk(rootId);
    }

    events.push({
        type: 'end',
        message: `${TRAVERSAL_LABELS[order]} traversal complete: [${values.join(', ')}].`,
    });
    return { order, values, visitedNodeIds, events };
}
