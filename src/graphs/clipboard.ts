import { v4 as uuidv4 } from 'uuid';
import { GraphEdge, GraphModel, GraphNode, GraphNodeId } from './core/types';

/**
 * Copy / paste / duplicate for the graph editor.
 *
 * A clipboard payload is plain data (labels, positions, g/h, and the edges
 * whose BOTH ends were selected). Pasting mints fresh ids and fresh
 * creation order, offsets positions, and makes labels unique again
 * (A → A2 → A3 …) because labels are the names explanations quote.
 * Edge weights and node g(n)/h(n) ride along.
 */

export interface GraphClipboard {
    nodes: Array<{
        /** Original id, only used to rewire internal edges on paste. */
        sourceId: GraphNodeId;
        label: string;
        x: number;
        y: number;
        heuristic?: number;
        gValue?: number;
    }>;
    edges: Array<{ sourceId: GraphNodeId; targetId: GraphNodeId; weight: number }>;
}

export function copyGraphSelection(
    model: GraphModel,
    selectedIds: ReadonlySet<GraphNodeId>,
): GraphClipboard | null {
    const nodes = model.nodes.filter((node) => selectedIds.has(node.id));
    if (nodes.length === 0) return null;
    const ids = new Set(nodes.map((node) => node.id));
    return {
        nodes: nodes.map((node) => ({
            sourceId: node.id,
            label: node.label,
            x: node.x,
            y: node.y,
            ...(node.heuristic !== undefined ? { heuristic: node.heuristic } : {}),
            ...(node.gValue !== undefined ? { gValue: node.gValue } : {}),
        })),
        edges: model.edges
            .filter((edge) => ids.has(edge.source) && ids.has(edge.target))
            .map((edge) => ({ sourceId: edge.source, targetId: edge.target, weight: edge.weight })),
    };
}

/** First free variant of `label`: itself, then label2, label3, … */
export function uniqueGraphLabel(label: string, taken: ReadonlySet<string>): string {
    if (!taken.has(label)) return label;
    let suffix = 2;
    while (taken.has(`${label}${suffix}`)) suffix += 1;
    return `${label}${suffix}`;
}

export interface PasteGraphResult {
    model: GraphModel;
    /** Ids of the pasted nodes, in clipboard order. */
    newNodeIds: GraphNodeId[];
}

export function pasteGraphClipboard(
    model: GraphModel,
    clipboard: GraphClipboard,
    offset: { x: number; y: number } = { x: 40, y: 40 },
    bounds?: { width: number; height: number; margin: number },
): PasteGraphResult {
    const takenLabels = new Set(model.nodes.map((node) => node.label));
    const idMap = new Map<GraphNodeId, GraphNodeId>();
    const newNodes: GraphNode[] = [];
    let nextOrder = model.nextOrder;

    for (const entry of clipboard.nodes) {
        const label = uniqueGraphLabel(entry.label, takenLabels);
        takenLabels.add(label);
        const id = uuidv4();
        idMap.set(entry.sourceId, id);
        let x = entry.x + offset.x;
        let y = entry.y + offset.y;
        if (bounds) {
            x = Math.min(bounds.width - bounds.margin, Math.max(bounds.margin, x));
            y = Math.min(bounds.height - bounds.margin, Math.max(bounds.margin, y));
        }
        newNodes.push({
            id,
            label,
            order: nextOrder,
            x: Math.round(x),
            y: Math.round(y),
            ...(entry.heuristic !== undefined ? { heuristic: entry.heuristic } : {}),
            ...(entry.gValue !== undefined ? { gValue: entry.gValue } : {}),
        });
        nextOrder += 1;
    }

    const newEdges: GraphEdge[] = clipboard.edges.flatMap((edge) => {
        const source = idMap.get(edge.sourceId);
        const target = idMap.get(edge.targetId);
        if (!source || !target) return [];
        return [{ id: uuidv4(), source, target, weight: edge.weight }];
    });

    return {
        model: {
            ...model,
            nodes: [...model.nodes, ...newNodes],
            edges: [...model.edges, ...newEdges],
            nextOrder,
        },
        newNodeIds: newNodes.map((node) => node.id),
    };
}
