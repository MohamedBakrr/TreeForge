/**
 * Pure search + traversal traces for binary trees (BST / AVL workspaces).
 *
 * No React, no mutation: given the node map and a root, produce the same
 * TraceEvent stream the workspace playback already understands, plus a
 * structured result for the results panel.
 */

import { BinaryTreeNode, NodeId } from '../core/types';
import { TraceEvent } from '../trace/events';

export type TraversalOrder = 'inorder' | 'preorder' | 'postorder' | 'levelorder';

export const TRAVERSAL_LABELS: Record<TraversalOrder, string> = {
    inorder: 'inorder',
    preorder: 'preorder',
    postorder: 'postorder',
    levelorder: 'level-order',
};

export interface TreeSearchResult {
    found: boolean;
    target: number;
    /** Values compared, root first — the search path. */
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

/**
 * Classic BST search: compare at each node, go left when the target is
 * smaller, right when larger, stop on equality or a missing child.
 * Works unchanged on AVL trees because they keep the BST ordering rule.
 */
export function searchTreeValue(nodes: NodeMap, rootId: NodeId | null, target: number): TreeSearchResult {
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

export function traverseTree(nodes: NodeMap, rootId: NodeId | null, order: TraversalOrder): TreeTraversalResult {
    const events: TraceEvent[] = [
        { type: 'start', message: `Starting ${TRAVERSAL_LABELS[order]} traversal.` },
    ];
    const values: number[] = [];
    const visitedNodeIds: NodeId[] = [];

    const visit = (nodeId: NodeId) => {
        const node = nodes.get(nodeId);
        if (!node) return;
        values.push(node.value);
        visitedNodeIds.push(nodeId);
        events.push({ type: 'visit', nodeId, value: node.value, message: `Visiting ${node.value}.` });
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

    if (order === 'levelorder') {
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
