import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph, setNodeLabel } from './core/model';
import { GraphModel } from './core/types';
import { copyGraphSelection, pasteGraphClipboard, uniqueGraphLabel } from './clipboard';
import { validateGraphModel } from './validation';

function buildGraph(): { model: GraphModel; ids: Record<string, string> } {
    let model = createGraph('undirected');
    const ids: Record<string, string> = {};
    for (const [label, x, y] of [['A', 100, 100], ['B', 300, 100], ['C', 300, 300]] as const) {
        const result = addNode(model, { x, y, label, heuristic: 2, gValue: 5 });
        if (!result.ok) throw new Error(result.error);
        ids[label] = result.nodeId;
        model = result.model;
    }
    const ab = addEdge(model, ids.A, ids.B, 7);
    if (!ab.ok) throw new Error(ab.error);
    model = ab.model;
    const bc = addEdge(model, ids.B, ids.C, 3);
    if (!bc.ok) throw new Error(bc.error);
    return { model: bc.model, ids };
}

describe('graph clipboard', () => {
    it('copies only internal edges, with weights and g/h', () => {
        const { model, ids } = buildGraph();
        const clipboard = copyGraphSelection(model, new Set([ids.A, ids.B]));
        expect(clipboard?.nodes.map((node) => node.label)).toEqual(['A', 'B']);
        expect(clipboard?.edges).toHaveLength(1);
        expect(clipboard?.edges[0].weight).toBe(7);
        expect(clipboard?.nodes[0]).toMatchObject({ heuristic: 2, gValue: 5 });
        expect(copyGraphSelection(model, new Set())).toBeNull();
    });

    it('paste mints fresh ids, unique labels, offset positions, rewired edges', () => {
        const { model, ids } = buildGraph();
        const clipboard = copyGraphSelection(model, new Set([ids.A, ids.B]))!;
        const { model: pasted, newNodeIds } = pasteGraphClipboard(model, clipboard);

        expect(pasted.nodes).toHaveLength(5);
        expect(pasted.edges).toHaveLength(3);
        const copies = pasted.nodes.filter((node) => newNodeIds.includes(node.id));
        expect(copies.map((node) => node.label)).toEqual(['A2', 'B2']);
        expect(copies[0]).toMatchObject({ x: 140, y: 140, heuristic: 2, gValue: 5 });
        const copiedEdge = pasted.edges.find((edge) => newNodeIds.includes(edge.source));
        expect(copiedEdge).toMatchObject({ source: newNodeIds[0], target: newNodeIds[1], weight: 7 });
        // Original graph untouched and the result still validates.
        expect(model.nodes).toHaveLength(3);
        expect(validateGraphModel(pasted).ok).toBe(true);

        // Pasting again keeps uniquifying.
        const again = pasteGraphClipboard(pasted, clipboard);
        expect(again.model.nodes.map((node) => node.label)).toContain('A3');
    });

    it('uniqueGraphLabel walks suffixes', () => {
        expect(uniqueGraphLabel('X', new Set())).toBe('X');
        expect(uniqueGraphLabel('X', new Set(['X', 'X2']))).toBe('X3');
    });

    it('rename trims, caps length, rejects duplicates, keeps ids stable', () => {
        const { model, ids } = buildGraph();
        const renamed = setNodeLabel(model, ids.A, '  Start  ');
        expect(renamed.ok).toBe(true);
        if (renamed.ok) {
            expect(renamed.model.nodes.find((node) => node.id === ids.A)?.label).toBe('Start');
            // Edges still reference the same id.
            expect(renamed.model.edges[0].source).toBe(ids.A);
        }
        expect(setNodeLabel(model, ids.A, 'B').ok).toBe(false);
        expect(setNodeLabel(model, ids.A, '   ').ok).toBe(false);
        expect(setNodeLabel(model, ids.A, 'x'.repeat(13)).ok).toBe(false);
    });
});
