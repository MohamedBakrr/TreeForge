/**
 * Derivation of an occurrence-based search tree from an algorithm event stream.
 *
 * Semantics (the core correctness rule of this feature):
 * - A search-tree node is a SEARCH OCCURRENCE — one time a graph vertex was
 *   discovered during the execution — not the graph vertex itself. Repeated
 *   discoveries of the same vertex produce distinct occurrences (e.g. a second
 *   "B" reached through a different parent).
 * - Parent-child links mirror the actual expansion: an occurrence discovered
 *   while node X was being expanded becomes a child of X's occurrence (the
 *   most recent occurrence of X, i.e. the one currently being expanded).
 * - Skips, stale entries, and rejections never become occurrences — they are
 *   event annotations tied to graph edges, so the tree cannot pretend that a
 *   rejected branch was evaluated.
 * - The derivation consumes ONLY the event stream. If the events change, the
 *   tree changes; there is no second source of truth to drift.
 */

import {
    AlgorithmEvent,
    GraphEdgeId,
    GraphNodeId,
} from './core/types';
import { BinaryTreeNode, NodeId } from '../trees/core/types';

export interface SearchOccurrence {
    id: string;
    graphNodeId: GraphNodeId;
    parentOccurrenceId: string | null;
    viaEdgeId: GraphEdgeId | null;
    depth: number;
    g: number;
    h: number | null;
    f: number | null;
    /** Discovery sequence — the left-to-right sibling order in the tree. */
    sequence: number;
}

export interface SearchTree {
    occurrences: SearchOccurrence[];
    rootOccurrenceId: string | null;
    byOccurrenceId: Map<string, SearchOccurrence>;
    childrenByOccurrenceId: Map<string, SearchOccurrence[]>;
    occurrenceIdsByGraphId: Map<GraphNodeId, string[]>;
}

export function deriveSearchTree(events: AlgorithmEvent[]): SearchTree {
    const occurrences: SearchOccurrence[] = [];
    const byOccurrenceId = new Map<string, SearchOccurrence>();
    const childrenByOccurrenceId = new Map<string, SearchOccurrence[]>();
    const occurrenceIdsByGraphId = new Map<GraphNodeId, string[]>();
    let rootOccurrenceId: string | null = null;
    // Occurrence of the node whose expansion is currently driving discoveries.
    let expandingOccurrenceId: string | null = null;

    for (const event of events) {
        if (event.type === 'frontier-popped') {
            expandingOccurrenceId = findLatestOccurrence(occurrences, event.nodeId);
            continue;
        }

        if (event.type !== 'node-discovered') continue;

        const isFirstOccurrence = occurrences.length === 0;
        const occurrence: SearchOccurrence = {
            id: `o${occurrences.length}`,
            graphNodeId: event.nodeId,
            parentOccurrenceId: isFirstOccurrence ? null : expandingOccurrenceId,
            viaEdgeId: event.viaEdgeId,
            depth: event.depth,
            g: event.g ?? event.depth,
            h: event.h ?? null,
            f: event.f ?? null,
            sequence: occurrences.length,
        };

        occurrences.push(occurrence);
        byOccurrenceId.set(occurrence.id, occurrence);
        occurrenceIdsByGraphId.set(event.nodeId, [
            ...(occurrenceIdsByGraphId.get(event.nodeId) ?? []),
            occurrence.id,
        ]);

        if (isFirstOccurrence) {
            rootOccurrenceId = occurrence.id;
        } else if (occurrence.parentOccurrenceId !== null) {
            const siblings = childrenByOccurrenceId.get(occurrence.parentOccurrenceId) ?? [];
            siblings.push(occurrence);
            childrenByOccurrenceId.set(occurrence.parentOccurrenceId, siblings);
        }
    }

    return { occurrences, rootOccurrenceId, byOccurrenceId, childrenByOccurrenceId, occurrenceIdsByGraphId };
}

function findLatestOccurrence(occurrences: SearchOccurrence[], nodeId: GraphNodeId): string | null {
    for (let index = occurrences.length - 1; index >= 0; index -= 1) {
        if (occurrences[index].graphNodeId === nodeId) return occurrences[index].id;
    }
    return null;
}

/**
 * Adapter into the existing binary-tree layout engine: search occurrences form
 * a real tree (one parent each), so `calculateBinaryTreeLayout` can position
 * them. Occurrence children are threaded left/right in discovery order.
 */
export function toLayoutTree(searchTree: SearchTree): {
    nodes: Map<NodeId, BinaryTreeNode<number>>;
    rootId: NodeId | null;
} {
    const nodes = new Map<NodeId, BinaryTreeNode<number>>();

    for (const occurrence of searchTree.occurrences) {
        nodes.set(occurrence.id, {
            id: occurrence.id,
            value: occurrence.sequence,
            parentId: occurrence.parentOccurrenceId,
            leftId: null,
            rightId: null,
        });
    }

    // Threading policy (binary layout of an n-ary search tree):
    // first child → left, second child → right (both render directly under the
    // parent), any further children staircase off the second child's right
    // spine. Two-child nodes — the common case — therefore render exactly as
    // the search tree reads.
    for (const occurrence of searchTree.occurrences) {
        const children = searchTree.childrenByOccurrenceId.get(occurrence.id) ?? [];
        if (children.length === 0) continue;

        for (const child of children) {
            nodes.get(child.id)!.parentId = occurrence.id;
        }

        const parentNode = nodes.get(occurrence.id)!;
        parentNode.leftId = children[0].id;
        if (children.length > 1) parentNode.rightId = children[1].id;

        let previousChildId: NodeId | null = children.length > 1 ? children[1].id : null;
        for (let index = 2; index < children.length; index += 1) {
            nodes.get(previousChildId!)!.rightId = children[index].id;
            previousChildId = children[index].id;
        }
    }

    return { nodes, rootId: searchTree.rootOccurrenceId };
}

/** Cross-highlight helper: the original graph vertex behind an occurrence. */
export function graphNodeIdForOccurrence(searchTree: SearchTree, occurrenceId: string): GraphNodeId | null {
    return searchTree.byOccurrenceId.get(occurrenceId)?.graphNodeId ?? null;
}
