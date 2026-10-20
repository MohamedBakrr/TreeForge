/**
 * Pure construction of game-tree models from declarative specs.
 *
 * Specs keep tests and lesson examples honest: a spec lists every node once
 * with its label, player, optional leaf utility, and left-to-right children.
 * The builder wires ids, parent links, and child order, then defers to
 * `validateGameTree` for structural rules (leaf ⇔ utility, back-pointers,
 * reachability) so there is exactly one authority for "is this tree valid".
 *
 * Determinism: node ids are `g0`, `g1`, … in spec order (not UUIDs), so
 * rebuilding the same spec yields an identical tree — assertions may compare
 * whole runs across builds.
 *
 * Game-tree edges never carry weights; utilities are leaf numbers only.
 */

import { GameNodeId, GameTreeModel, GameTreeNode, Player } from './types';
import { formatIssues, validateGameTree } from '../validation';

export interface GameTreeNodeSpec {
    label: string;
    player: Player;
    /** Required on leaves (no children); forbidden on internal nodes. */
    utility?: number;
    /** Labels of direct children, left to right — array order is the tie-break policy. */
    children: string[];
}

export type GameTreeBuildResult =
    | { ok: true; tree: GameTreeModel; idByLabel: Record<string, GameNodeId> }
    | { ok: false; error: string };

/** Builds a tree from specs; the first spec is the root. Errors are data, never throws. */
export function buildGameTree(specs: GameTreeNodeSpec[]): GameTreeBuildResult {
    if (specs.length === 0) {
        return { ok: false, error: 'A game tree needs at least a root node.' };
    }

    const idByLabel: Record<string, GameNodeId> = {};
    for (const [index, spec] of specs.entries()) {
        if (!spec.label.trim()) {
            return { ok: false, error: `Node ${index} has an empty label.` };
        }
        if (spec.label in idByLabel) {
            return { ok: false, error: `Duplicate node label ${spec.label}.` };
        }
        idByLabel[spec.label] = `g${index}`;
    }

    const nodes: GameTreeNode[] = specs.map((spec) => ({
        id: idByLabel[spec.label],
        label: spec.label,
        player: spec.player,
        ...(spec.utility !== undefined ? { utility: spec.utility } : {}),
        childrenIds: [],
        parentId: null,
    }));
    const byId = new Map(nodes.map((node) => [node.id, node]));

    for (const [index, spec] of specs.entries()) {
        const parent = nodes[index];
        for (const childLabel of spec.children) {
            const childId = idByLabel[childLabel];
            if (!childId) {
                return { ok: false, error: `${spec.label} references an unknown child (${childLabel}).` };
            }
            parent.childrenIds.push(childId);
            byId.get(childId)!.parentId = parent.id;
        }
    }

    const tree: GameTreeModel = { nodes, rootId: nodes[0].id };
    const validation = validateGameTree(tree);
    if (!validation.ok) {
        return { ok: false, error: formatIssues(validation.issues) };
    }
    return { ok: true, tree, idByLabel };
}
