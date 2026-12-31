import { describe, expect, it } from 'vitest';
import { BSTEngine } from '../bst/engine';
import { TraceBuilder } from '../trace/events';
import {
    searchTreeByMethod,
    searchTreeValue,
    traverseTree,
    TRAVERSAL_LABELS,
    TREE_SEARCH_METHOD_LABELS,
    TreeSearchMethod,
} from './treeSearch';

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

describe('searchTreeByMethod', () => {
    it('defaults to bst and leaves the directed search unchanged', () => {
        const engine = seededTree();
        const byMethod = searchTreeByMethod(engine.nodes, engine.rootId, 40);
        expect(byMethod.method).toBe('bst');
        expect(byMethod.path).toEqual([50, 30, 40]);

        const classic = searchTreeValue(engine.nodes, engine.rootId, 40);
        expect(byMethod.found).toBe(classic.found);
        expect(byMethod.path).toEqual(classic.path);
        expect(byMethod.pathNodeIds).toEqual(classic.pathNodeIds);
        expect(byMethod.comparisons).toBe(classic.comparisons);
        expect(byMethod.events).toEqual(classic.events);

        const missing = searchTreeByMethod(engine.nodes, engine.rootId, 65, 'bst');
        expect(missing.found).toBe(false);
        expect(missing.path).toEqual([50, 70, 60]);
        expect(missing.events).toEqual(searchTreeValue(engine.nodes, engine.rootId, 65).events);
    });

    it('scans in the chosen order for every method', () => {
        const engine = seededTree();
        const expectedPaths: Record<TreeSearchMethod, number[]> = {
            bst: [50, 70, 60],
            bfs: [50, 30, 70, 20, 40, 60],
            dfs: [50, 30, 20, 40, 70, 60],
            inorder: [20, 30, 40, 50, 60],
            preorder: [50, 30, 20, 40, 70, 60],
            postorder: [20, 40, 30, 60],
            levelorder: [50, 30, 70, 20, 40, 60],
        };

        (Object.keys(expectedPaths) as TreeSearchMethod[]).forEach((method) => {
            const result = searchTreeByMethod(engine.nodes, engine.rootId, 60, method);
            expect(result.method).toBe(method);
            expect(result.found).toBe(true);
            expect(result.path).toEqual(expectedPaths[method]);
            expect(result.pathNodeIds).toHaveLength(expectedPaths[method].length);
            expect(result.comparisons).toBe(expectedPaths[method].length);
            expect(result.events[0]?.type).toBe('start');
            expect(result.events.filter((event) => event.type === 'visit')).toHaveLength(result.comparisons);
            expect(result.events[result.events.length - 1]?.type).toBe('found');
            expect(TREE_SEARCH_METHOD_LABELS[method]).toBeTruthy();
        });
    });

    it('reports not-found after scanning every node with a scan method', () => {
        const engine = seededTree();
        const result = searchTreeByMethod(engine.nodes, engine.rootId, 65, 'bfs');
        expect(result.found).toBe(false);
        expect(result.method).toBe('bfs');
        expect(result.path).toEqual([50, 30, 70, 20, 40, 60, 80]);
        expect(result.comparisons).toBe(7);
        expect(result.events[result.events.length - 1]?.type).toBe('not_found');

        const inorder = searchTreeByMethod(engine.nodes, engine.rootId, 65, 'inorder');
        expect(inorder.found).toBe(false);
        expect(inorder.path).toEqual([20, 30, 40, 50, 60, 70, 80]);
        expect(inorder.comparisons).toBe(7);
        expect(inorder.events[inorder.events.length - 1]?.type).toBe('not_found');
    });

    it('mentions the queue and its frontier in bfs search messages', () => {
        const engine = seededTree();
        const result = searchTreeByMethod(engine.nodes, engine.rootId, 60, 'bfs');
        const messages = result.events.map((event) => event.message).join('\n');
        expect(messages).toContain('queue');
        expect(messages).toContain('Enqueue the root');
        expect(messages).toContain('Dequeue 50 from the front of the queue');
        expect(messages).toContain('enqueue its children (30, 70)');
        expect(messages).toContain('Queue: [30, 70]');
    });

    it('mentions the stack and its frontier in dfs search messages', () => {
        const engine = seededTree();
        const result = searchTreeByMethod(engine.nodes, engine.rootId, 60, 'dfs');
        const messages = result.events.map((event) => event.message).join('\n');
        expect(messages).toContain('stack');
        expect(messages).toContain('Push the root');
        expect(messages).toContain('Pop 50 from the top of the stack');
        expect(messages).toContain('push its children onto the stack (right 70, then left 30');
        expect(messages).toContain('Stack (top last): [70, 30]');
    });

    it('handles the empty tree for scan methods', () => {
        const bfs = searchTreeByMethod(new Map(), null, 10, 'bfs');
        expect(bfs.found).toBe(false);
        expect(bfs.path).toEqual([]);
        expect(bfs.comparisons).toBe(0);
        expect(bfs.events[bfs.events.length - 1]?.type).toBe('not_found');

        const dfs = searchTreeByMethod(new Map(), null, 10, 'dfs');
        expect(dfs.found).toBe(false);
        expect(dfs.path).toEqual([]);
        expect(dfs.comparisons).toBe(0);
    });
});

describe('traverseTree', () => {
    it('produces all four classic orders', () => {
        const engine = seededTree();
        expect(traverseTree(engine.nodes, engine.rootId, 'inorder').values).toEqual([20, 30, 40, 50, 60, 70, 80]);
        expect(traverseTree(engine.nodes, engine.rootId, 'preorder').values).toEqual([50, 30, 20, 40, 70, 60, 80]);
        expect(traverseTree(engine.nodes, engine.rootId, 'postorder').values).toEqual([20, 40, 30, 60, 80, 70, 50]);
        expect(traverseTree(engine.nodes, engine.rootId, 'levelorder').values).toEqual([50, 30, 70, 20, 40, 60, 80]);
    });

    it('bfs matches level-order but talks about the queue', () => {
        const engine = seededTree();
        const bfs = traverseTree(engine.nodes, engine.rootId, 'bfs');
        const levelorder = traverseTree(engine.nodes, engine.rootId, 'levelorder');
        expect(bfs.order).toBe('bfs');
        expect(bfs.values).toEqual(levelorder.values);
        expect(bfs.visitedNodeIds).toEqual(levelorder.visitedNodeIds);
        expect(TRAVERSAL_LABELS.bfs).toBe('BFS (breadth-first)');

        const messages = bfs.events.map((event) => event.message).join('\n');
        expect(messages).toContain('queue');
        expect(messages).toContain('Enqueue the root 50 into the queue');
        expect(messages).toContain('Dequeue 50 from the front of the queue');
        expect(messages).toContain('enqueue its children (30, 70)');
        expect(messages).toContain('Queue: [30, 70]');
        expect(bfs.events.filter((event) => event.type === 'visit')).toHaveLength(7);
        expect(bfs.events[bfs.events.length - 1]?.type).toBe('end');
    });

    it('dfs matches preorder but talks about the stack', () => {
        const engine = seededTree();
        const dfs = traverseTree(engine.nodes, engine.rootId, 'dfs');
        const preorder = traverseTree(engine.nodes, engine.rootId, 'preorder');
        expect(dfs.order).toBe('dfs');
        expect(dfs.values).toEqual(preorder.values);
        expect(dfs.visitedNodeIds).toEqual(preorder.visitedNodeIds);
        expect(TRAVERSAL_LABELS.dfs).toBe('DFS (depth-first)');

        const messages = dfs.events.map((event) => event.message).join('\n');
        expect(messages).toContain('stack');
        expect(messages).toContain('Push the root 50 onto the stack');
        expect(messages).toContain('Pop 50 from the top of the stack');
        expect(messages).toContain('push its children onto the stack (right 70, then left 30');
        expect(messages).toContain('Stack (top last): [70, 30]');
        expect(dfs.events.filter((event) => event.type === 'visit')).toHaveLength(7);
        expect(dfs.events[dfs.events.length - 1]?.type).toBe('end');
    });

    it('emits a visit event per node and an end event', () => {
        const engine = seededTree();
        const result = traverseTree(engine.nodes, engine.rootId, 'inorder');
        expect(result.events.filter((event) => event.type === 'visit')).toHaveLength(7);
        expect(result.visitedNodeIds).toHaveLength(7);
        expect(result.events[result.events.length - 1]?.type).toBe('end');
    });

    it('handles the empty tree for bfs and dfs', () => {
        expect(traverseTree(new Map(), null, 'bfs').values).toEqual([]);
        expect(traverseTree(new Map(), null, 'dfs').values).toEqual([]);
    });
});
