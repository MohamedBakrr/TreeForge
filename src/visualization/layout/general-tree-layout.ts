import { GameTreeModel } from '../../graphs/core/types';

export interface TreeLayoutPosition {
    x: number;
    y: number;
    /** 0 for the root; increments once per edge on the path from the root. */
    depth: number;
}

export interface TreeLayoutOptions {
    /** Horizontal distance between sibling leaves. */
    horizontalGap?: number;
    /** Vertical distance between depth rows. */
    rowHeight?: number;
    /** Margin on every side of the bounding box. */
    padding?: number;
}

export interface TreeLayout {
    positions: Map<string, TreeLayoutPosition>;
    /** Bounding box width covering all nodes plus padding. */
    width: number;
    /** Bounding box height covering all nodes plus padding. */
    height: number;
}

/**
 * Deterministic tidy layout for general (n-ary) trees: leaves are serialised
 * left-to-right on a fixed pitch and every internal node is centred over the
 * span of its children. Child order is array order, so the layout matches the
 * documented left-to-right semantics of both game trees (leftmost-child tie
 * policy) and search occurrence trees (discovery order).
 *
 * Pure and framework-free so lessons, canvases, and tests share one
 * coordinate source. Missing child entries are treated as leaves.
 */
export function calculateGeneralTreeLayout(
    rootId: string,
    childrenById: ReadonlyMap<string, readonly string[]>,
    options: TreeLayoutOptions = {},
): TreeLayout {
    const { horizontalGap = 96, rowHeight = 110, padding = 48 } = options;
    const positions = new Map<string, TreeLayoutPosition>();

    let leafCursor = 0;
    let maxDepth = 0;

    const place = (id: string, depth: number): number => {
        maxDepth = Math.max(maxDepth, depth);
        const y = padding + depth * rowHeight;
        const children = childrenById.get(id) ?? [];

        if (children.length === 0) {
            const x = padding + leafCursor * horizontalGap;
            leafCursor += 1;
            positions.set(id, { x, y, depth });
            return x;
        }

        const first = place(children[0], depth + 1);
        let last = first;
        for (let i = 1; i < children.length; i += 1) {
            last = place(children[i], depth + 1);
        }
        const x = (first + last) / 2;
        positions.set(id, { x, y, depth });
        return x;
    };

    place(rootId, 0);

    const leafCount = Math.max(leafCursor, 1);
    return {
        positions,
        width: padding * 2 + (leafCount - 1) * horizontalGap,
        height: padding * 2 + maxDepth * rowHeight,
    };
}

/**
 * Layout wrapper for game trees. Also usable for search occurrence trees by
 * passing `tree.childrenByOccurrenceId` mapped to child ids.
 */
export function calculateGameTreeLayout(
    tree: GameTreeModel,
    options: TreeLayoutOptions = {},
): TreeLayout {
    const childrenById = new Map<string, readonly string[]>(
        tree.nodes.map((node) => [node.id, node.childrenIds] as const),
    );
    return calculateGeneralTreeLayout(tree.rootId, childrenById, options);
}
