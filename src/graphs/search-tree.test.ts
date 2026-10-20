import { describe, expect, it } from 'vitest';
import { runBfs } from './algorithms/bfs';
import { runDfs } from './algorithms/dfs';
import {
    buildExampleGraph,
    dfsVsBfsExample,
} from './examples/search-examples';
import {
    deriveSearchTree,
    graphNodeIdForOccurrence,
    SearchOccurrence,
    toLayoutTree,
} from './search-tree';
import { calculateBinaryTreeLayout } from '../visualization/layout/tree-layout';

const { model, idByLabel } = buildExampleGraph(dfsVsBfsExample);
const nodeA = idByLabel.A;
const nodeD = idByLabel.D;

function graphNodeOf(occurrence: SearchOccurrence): string {
    return model.nodes.find((node) => node.id === occurrence.graphNodeId)?.label ?? '?';
}

describe('search-tree derivation', () => {
    it('builds a root occurrence for the start node', () => {
        const tree = deriveSearchTree([]);
        expect(tree.occurrences).toHaveLength(0);
        expect(tree.rootOccurrenceId).toBeNull();

        const bfs = deriveSearchTree(runBfs(model, nodeA, null).events);
        expect(bfs.rootOccurrenceId).toBe('o0');
        expect(graphNodeOf(bfs.byOccurrenceId.get('o0')!)).toBe('A');
        expect(bfs.byOccurrenceId.get('o0')!.parentOccurrenceId).toBeNull();
    });

    it('parents BFS discoveries under the node whose expansion discovered them', () => {
        const tree = deriveSearchTree(runBfs(model, nodeA, null).events);
        const byLabel = (label: string) =>
            tree.occurrences.find((occurrence) => graphNodeOf(occurrence) === label)!;

        // A discovers B and C; B discovers D; D discovers E. C's sighting of D
        // is a skip and must not create a second D occurrence.
        expect(tree.occurrences).toHaveLength(5);
        expect(graphNodeOf(byLabel('B'))).toBe('B');
        expect(tree.childrenByOccurrenceId.get(byLabel('A').id)!.map(graphNodeOf)).toEqual(['B', 'C']);
        expect(tree.childrenByOccurrenceId.get(byLabel('B').id)!.map(graphNodeOf)).toEqual(['D']);
        expect(tree.childrenByOccurrenceId.get(byLabel('D').id)!.map(graphNodeOf)).toEqual(['E']);
        expect(tree.childrenByOccurrenceId.get(byLabel('C').id)).toBeUndefined();
        expect(byLabel('D').parentOccurrenceId).toBe(byLabel('B').id);
        expect(byLabel('E').depth).toBe(3);
        expect(tree.occurrenceIdsByGraphId.get(nodeD)).toHaveLength(1);
    });

    it('parents DFS discoveries under the expanding node even when pop order differs', () => {
        const tree = deriveSearchTree(runDfs(model, nodeA, null).events);
        const occurrencesOf = (label: string) =>
            tree.occurrences.filter((occurrence) => graphNodeOf(occurrence) === label);

        // DFS discovers C first (neighbors examined in reverse so that B pops
        // first), so occurrence order under A is [C, B] — discovery order,
        // which differs from pop order [B, C's later pop]. Both become A's
        // children; then DFS dives B → D → E before C is ever popped.
        const a = occurrencesOf('A')[0];
        expect(tree.childrenByOccurrenceId.get(a.id)!.map(graphNodeOf)).toEqual(['C', 'B']);
        const b = occurrencesOf('B')[0];
        const d = occurrencesOf('D')[0];
        expect(tree.childrenByOccurrenceId.get(b.id)!.map(graphNodeOf)).toEqual(['D']);
        expect(tree.childrenByOccurrenceId.get(d.id)!.map(graphNodeOf)).toEqual(['E']);
        // C has no children: by the time it pops, everything is closed.
        const c = occurrencesOf('C')[0];
        expect(tree.childrenByOccurrenceId.has(c.id)).toBe(false);
    });

    it('never creates occurrences for skipped discoveries', () => {
        for (const run of [runBfs(model, nodeA, null), runDfs(model, nodeA, null)]) {
            const tree = deriveSearchTree(run.events);
            const discoveryCount = run.events.filter((event) => event.type === 'node-discovered').length;
            expect(tree.occurrences).toHaveLength(discoveryCount);
        }
    });

    it('records g, depth, and via-edge on every occurrence', () => {
        const tree = deriveSearchTree(runBfs(model, nodeA, null).events);
        for (const occurrence of tree.occurrences) {
            expect(occurrence.g).toBe(occurrence.depth);
            if (occurrence.parentOccurrenceId !== null) {
                expect(occurrence.viaEdgeId).not.toBeNull();
            }
        }
        const root = tree.byOccurrenceId.get(tree.rootOccurrenceId!)!;
        expect(root.viaEdgeId).toBeNull();
        expect(root.g).toBe(0);
    });

    it('maps occurrences back to their original graph vertices', () => {
        const tree = deriveSearchTree(runBfs(model, nodeA, 'E').events);
        expect(graphNodeIdForOccurrence(tree, 'o0')).toBe(nodeA);
        expect(graphNodeIdForOccurrence(tree, 'does-not-exist')).toBeNull();
    });
});

describe('layout adapter (toLayoutTree)', () => {
    it('threads occurrence children left-to-right in discovery order', () => {
        const tree = deriveSearchTree(runBfs(model, nodeA, null).events);
        const { nodes, rootId } = toLayoutTree(tree);

        expect(rootId).toBe('o0');
        expect(nodes.size).toBe(tree.occurrences.length);

        const a = nodes.get('o0')!;
        expect(a.leftId).toBe('o1'); // B (first discovered)
        expect(a.rightId).toBe('o2'); // C (second discovered)
        expect(nodes.get('o1')!.leftId).toBe('o3'); // D under B
        expect(nodes.get('o3')!.leftId).toBe('o4'); // E under D
        expect(nodes.get('o4')!.leftId).toBeNull();
    });

    it('produces parent pointers consistent with the occurrence tree', () => {
        const tree = deriveSearchTree(runDfs(model, nodeA, null).events);
        const { nodes } = toLayoutTree(tree);

        for (const occurrence of tree.occurrences) {
            expect(nodes.get(occurrence.id)!.parentId).toBe(occurrence.parentOccurrenceId);
        }
    });

    it('positions through the existing binary-tree layout engine', () => {
        const tree = deriveSearchTree(runBfs(model, nodeA, null).events);
        const { nodes, rootId } = toLayoutTree(tree);
        const layout = calculateBinaryTreeLayout(nodes, rootId, 600, 40, 70, 400);

        expect(layout.size).toBe(tree.occurrences.length);
        // Discovery order must not collide: siblings get distinct x positions.
        const positions = tree.occurrences.map((occurrence) => layout.get(occurrence.id)!);
        const xs = new Set(positions.map((position) => position.x));
        expect(xs.size).toBe(tree.occurrences.length);
    });
});
