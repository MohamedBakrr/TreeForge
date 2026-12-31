import { describe, expect, it } from 'vitest';
import { BSTEngine } from '../bst/engine';
import { TraceBuilder } from '../trace/events';
import { searchTreeValue, traverseTree } from './treeSearch';

function seededTree() {
    const engine = new BSTEngine();
    [50, 30, 70, 20, 40, 60, 80].forEach((value) => engine.insert(value, new TraceBuilder()));
    return engine;
}

describe('searchTreeValue', () => {
    it('finds a value and reports the comparison path', () => {
        const engine = seededTree();
        const result = searchTreeValue(engine.nodes, engine.rootId, 40);
        expect(result.found).toBe(true);
        expect(result.path).toEqual([50, 30, 40]);
        expect(result.comparisons).toBe(3);
        expect(result.events[result.events.length - 1]?.type).toBe('found');
    });

    it('reports not-found with the path it fell off', () => {
        const engine = seededTree();
        const result = searchTreeValue(engine.nodes, engine.rootId, 65);
        expect(result.found).toBe(false);
        expect(result.path).toEqual([50, 70, 60]);
        expect(result.events[result.events.length - 1]?.type).toBe('not_found');
    });

    it('handles the root and the empty tree', () => {
        const engine = seededTree();
        expect(searchTreeValue(engine.nodes, engine.rootId, 50).path).toEqual([50]);
        const empty = searchTreeValue(new Map(), null, 10);
        expect(empty.found).toBe(false);
        expect(empty.path).toEqual([]);
        expect(empty.comparisons).toBe(0);
    });
});

describe('traverseTree', () => {
    it('produces all four orders', () => {
        const engine = seededTree();
        expect(traverseTree(engine.nodes, engine.rootId, 'inorder').values).toEqual([20, 30, 40, 50, 60, 70, 80]);
        expect(traverseTree(engine.nodes, engine.rootId, 'preorder').values).toEqual([50, 30, 20, 40, 70, 60, 80]);
        expect(traverseTree(engine.nodes, engine.rootId, 'postorder').values).toEqual([20, 40, 30, 60, 80, 70, 50]);
        expect(traverseTree(engine.nodes, engine.rootId, 'levelorder').values).toEqual([50, 30, 70, 20, 40, 60, 80]);
    });

    it('emits a visit event per node and an end event', () => {
        const engine = seededTree();
        const result = traverseTree(engine.nodes, engine.rootId, 'inorder');
        expect(result.events.filter((event) => event.type === 'visit')).toHaveLength(7);
        expect(result.visitedNodeIds).toHaveLength(7);
        expect(result.events[result.events.length - 1]?.type).toBe('end');
    });
});
