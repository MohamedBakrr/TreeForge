import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from '../core/model';
import { AlgorithmEvent, GraphModel, GraphNodeId } from '../core/types';
import { runBfs } from '../algorithms/bfs';
import { runMinimax } from '../algorithms/minimax';
import { runAlphaBeta } from '../algorithms/alpha-beta';
import { deriveSearchTree } from '../search-tree';
import {
    buildGameExample,
    minimaxWorkhorseExample,
    pruningShowcaseExample,
} from '../examples/game-examples';
import {
    applyPlaybackEvent,
    createInitialPlaybackState,
    PlaybackState,
    PlaybackTimeline,
} from './playback';

/**
 * Playback is a pure, memoized fold over the immutable event list. These tests
 * pin the three contract pillars:
 *  1. correctness — the folded state matches the algorithm's own result,
 *  2. equivalence — incremental stepping equals a fresh re-derive at every index,
 *  3. memoization — repeat queries return the identical state object.
 */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

class GraphBuilder {
    private model: GraphModel = createGraph('directed');
    readonly ids: Record<string, GraphNodeId> = {};

    node(label: string, options: { heuristic?: number } = {}): this {
        const result = addNode(this.model, {
            x: 0,
            y: 0,
            label,
            ...(options.heuristic !== undefined ? { heuristic: options.heuristic } : {}),
        });
        if (!result.ok) throw new Error(result.error);
        this.model = result.model;
        this.ids[label] = result.nodeId;
        return this;
    }

    edge(from: string, to: string, weight = 1): this {
        const result = addEdge(this.model, this.ids[from], this.ids[to], weight);
        if (!result.ok) throw new Error(result.error);
        this.model = result.model;
        return this;
    }

    build(): { model: GraphModel; ids: Record<string, GraphNodeId> } {
        return { model: this.model, ids: this.ids };
    }
}

/** Synthetic event factories for precise fold-level tests. */
const started = (): AlgorithmEvent => ({ type: 'run-started', algorithm: 'bfs', message: 'start' });
const discovered = (nodeId: string, depth = 0): AlgorithmEvent => ({
    type: 'node-discovered',
    nodeId,
    viaEdgeId: null,
    depth,
    message: '',
});
const pushed = (nodeId: string, size: number): AlgorithmEvent => ({
    type: 'frontier-pushed',
    nodeId,
    g: 0,
    h: null,
    f: null,
    frontierSize: size,
    message: '',
});
const popped = (nodeId: string, size: number): AlgorithmEvent => ({
    type: 'frontier-popped',
    nodeId,
    g: 0,
    h: null,
    f: null,
    frontierSize: size,
    message: '',
});
const skipped = (nodeId: string, reason: 'closed' | 'already-pending'): AlgorithmEvent => ({
    type: 'node-skipped',
    nodeId,
    viaEdgeId: null,
    reason,
    message: '',
});

/** Full re-derive: fold the whole prefix from the initial state, no memoization. */
function rederive(events: AlgorithmEvent[], upTo: number): PlaybackState {
    let state = createInitialPlaybackState();
    for (let i = 0; i <= upTo && i < events.length; i += 1) {
        state = applyPlaybackEvent(state, events[i], i);
    }
    return state;
}

// ---------------------------------------------------------------------------
// Fold-level behavior (synthetic events)
// ---------------------------------------------------------------------------

describe('applyPlaybackEvent', () => {
    it('keeps the frontier in push order and removes pops first-occurrence FIFO', () => {
        const events: AlgorithmEvent[] = [
            started(),
            pushed('A', 1),
            pushed('B', 2),
            pushed('A', 3), // duplicate entry (lazy deletion scenario)
            popped('A', 2),
            popped('B', 1),
            popped('A', 0),
        ];

        const timeline = new PlaybackTimeline(events);
        expect(timeline.at(1).frontier).toEqual(['A']);
        expect(timeline.at(2).frontier).toEqual(['A', 'B']);
        expect(timeline.at(3).frontier).toEqual(['A', 'B', 'A']);
        expect(timeline.at(4).frontier).toEqual(['B', 'A']);
        expect(timeline.at(5).frontier).toEqual(['A']);
        expect(timeline.at(6).frontier).toEqual([]);
    });

    it('closes the previous current node when the next node is popped', () => {
        const events: AlgorithmEvent[] = [started(), popped('A', 0), popped('B', 0)];

        const timeline = new PlaybackTimeline(events);
        expect(timeline.at(1).nodeStatus.get('A')).toBe('current');
        expect(timeline.at(2).nodeStatus.get('A')).toBe('closed');
        expect(timeline.at(2).nodeStatus.get('B')).toBe('current');
    });

    it('closes a still-current node when the run completes', () => {
        const events: AlgorithmEvent[] = [
            started(),
            popped('A', 0),
            { type: 'run-completed', outcome: 'exhausted', message: 'done' },
        ];

        const timeline = new PlaybackTimeline(events);
        const final = timeline.at(2);
        expect(final.phase).toBe('done');
        expect(final.outcome).toBe('exhausted');
        expect(final.nodeStatus.get('A')).toBe('closed');
    });

    it('never lets a skip change a durable node status', () => {
        const events: AlgorithmEvent[] = [
            started(),
            discovered('A'),
            pushed('A', 1),
            popped('A', 0),
            skipped('A', 'closed'),
            skipped('A', 'already-pending'),
        ];

        const timeline = new PlaybackTimeline(events);
        expect(timeline.at(5).nodeStatus.get('A')).toBe('current');
    });

    it('never downgrades a relaxed edge back to examined', () => {
        const events: AlgorithmEvent[] = [
            started(),
            { type: 'edge-examined', edgeId: 'e1', fromId: 'A', toId: 'B', weight: 1, message: '' },
            { type: 'edge-relaxed', edgeId: 'e1', fromId: 'A', toId: 'B', weight: 1, previousG: null, newG: 1, message: '' },
            { type: 'edge-examined', edgeId: 'e1', fromId: 'A', toId: 'B', weight: 1, message: '' },
        ];

        const timeline = new PlaybackTimeline(events);
        expect(timeline.at(1).edgeStatus.get('e1')).toBe('examined');
        expect(timeline.at(2).edgeStatus.get('e1')).toBe('relaxed');
        expect(timeline.at(3).edgeStatus.get('e1')).toBe('relaxed');
    });

    it('walks a reopened node through closed → reopened → frontier', () => {
        const events: AlgorithmEvent[] = [
            started(),
            { type: 'node-finalized', nodeId: 'A', distance: 5, message: '' },
            { type: 'node-reopened', nodeId: 'A', g: 2, message: '' },
            pushed('A', 1),
        ];

        const timeline = new PlaybackTimeline(events);
        expect(timeline.at(1).nodeStatus.get('A')).toBe('closed');
        expect(timeline.at(1).nodeMetrics.get('A')?.distance).toBe(5);
        expect(timeline.at(2).nodeStatus.get('A')).toBe('reopened');
        expect(timeline.at(3).nodeStatus.get('A')).toBe('frontier');
    });

    it('records goal status, cost, and the reconstructed path', () => {
        const events: AlgorithmEvent[] = [
            started(),
            { type: 'goal-reached', nodeId: 'C', cost: 2, message: '' },
            { type: 'path-reconstructed', path: ['A', 'B', 'C'], cost: 2, message: '' },
        ];

        const timeline = new PlaybackTimeline(events);
        const final = timeline.at(2);
        expect(final.nodeStatus.get('C')).toBe('goal');
        expect(final.goalNodeId).toBe('C');
        expect(final.goalCost).toBe(2);
        expect(final.finalPath).toEqual(['A', 'B', 'C']);
        expect(final.finalPathCost).toBe(2);
    });
});

// ---------------------------------------------------------------------------
// Timeline contract: clamping, memoization, equivalence
// ---------------------------------------------------------------------------

describe('PlaybackTimeline', () => {
    const { model, ids } = new GraphBuilder()
        .node('A')
        .node('B')
        .node('C')
        .edge('A', 'B')
        .edge('B', 'C')
        .build();
    const bfsRun = runBfs(model, ids.A, ids.C);

    it('clamps out-of-range indices', () => {
        const timeline = new PlaybackTimeline(bfsRun.events);

        expect(timeline.at(-5).index).toBe(-1);
        expect(timeline.at(-5).phase).toBe('ready');
        expect(timeline.at(999).index).toBe(bfsRun.events.length - 1);
        expect(timeline.at(999)).toBe(timeline.at(bfsRun.events.length - 1));
    });

    it('returns the same state object on repeat queries (memoized)', () => {
        const timeline = new PlaybackTimeline(bfsRun.events);

        const first = timeline.at(3);
        expect(timeline.at(3)).toBe(first);
        expect(timeline.at(99)).toBe(timeline.at(bfsRun.events.length - 1));
        // Jumping backward must hit the cache, not re-fold.
        expect(timeline.at(1)).toBe(timeline.at(1));
    });

    it('folds incrementally to exactly what a full re-derive produces', () => {
        const stepped = new PlaybackTimeline(bfsRun.events);
        for (let i = 0; i < bfsRun.events.length; i += 1) stepped.at(i);

        const fresh = new PlaybackTimeline(bfsRun.events);
        for (let i = -1; i < bfsRun.events.length; i += 1) {
            expect(stepped.at(i)).toEqual(fresh.at(i));
            expect(stepped.at(i)).toEqual(rederive(bfsRun.events, i));
        }
    });

    it('handles an empty event list without throwing', () => {
        const timeline = new PlaybackTimeline([]);
        expect(timeline.length).toBe(0);
        expect(timeline.at(0).phase).toBe('ready');
        expect(timeline.at(0).current).toBeNull();
        expect(timeline.treeAt(0).occurrences).toEqual([]);
    });

    it('derives the search tree as of each index, memoized per index', () => {
        const timeline = new PlaybackTimeline(bfsRun.events);
        const last = bfsRun.events.length - 1;

        expect(timeline.treeAt(last)).toEqual(deriveSearchTree(bfsRun.events));
        expect(timeline.treeAt(3)).toEqual(deriveSearchTree(bfsRun.events.slice(0, 4)));
        expect(timeline.treeAt(3)).toBe(timeline.treeAt(3));
        expect(timeline.treeAt(-1).occurrences).toEqual([]);
    });
});

// ---------------------------------------------------------------------------
// End-to-end: folded state matches the algorithm's own result
// ---------------------------------------------------------------------------

describe('playback of a real BFS run', () => {
    const { model, ids } = new GraphBuilder()
        .node('A')
        .node('B')
        .node('C')
        .edge('A', 'B')
        .edge('B', 'C')
        .build();
    const run = runBfs(model, ids.A, ids.C);
    const timeline = new PlaybackTimeline(run.events);
    const final = timeline.at(run.events.length - 1);

    it('ends done with the algorithm outcome and an empty frontier', () => {
        expect(final.phase).toBe('done');
        expect(final.outcome).toBe('goal-found');
        expect(final.frontier).toEqual([]);
    });

    it('closes every expanded vertex and marks the goal', () => {
        expect(final.nodeStatus.get(ids.A)).toBe('closed');
        expect(final.nodeStatus.get(ids.B)).toBe('closed');
        expect(final.nodeStatus.get(ids.C)).toBe('goal');
    });

    it('reproduces the exact path and cost from the run result', () => {
        if (run.result.kind !== 'path') throw new Error('expected a path result');
        expect(final.finalPath).toEqual(run.result.path);
        expect(final.finalPathCost).toBe(run.result.cost);
        expect(final.goalCost).toBe(run.result.cost);
    });

    it('reports the algorithm it is playing back', () => {
        expect(final.algorithm).toBe('bfs');
        expect(final.current).toEqual(run.events[run.events.length - 1]);
    });
});

// ---------------------------------------------------------------------------
// Game-side fold
// ---------------------------------------------------------------------------

describe('playback of game-tree runs', () => {
    it('folds a minimax run to values, statuses, and the selected line', () => {
        const { tree } = buildGameExample(minimaxWorkhorseExample);
        const run = runMinimax(tree);
        const timeline = new PlaybackTimeline(run.events);
        const final = timeline.at(run.events.length - 1);

        expect(final.phase).toBe('done');
        expect(final.outcome).toBe('decision-made');
        expect(final.gameValues.get(tree.rootId)).toBe(2);
        expect(final.selectedPath).toEqual(run.result.bestPath);
        expect(final.selectedValue).toBe(2);

        const leafA1 = tree.nodes.find((node) => node.label === 'A1')!.id;
        const nodeA = tree.nodes.find((node) => node.label === 'A')!.id;
        expect(final.gameStatus.get(leafA1)).toBe('evaluated');
        expect(final.gameStatus.get(nodeA)).toBe('propagated');
    });

    it('folds an alpha-beta run to pruned statuses and bound maps', () => {
        const { tree, idByLabel } = buildGameExample(pruningShowcaseExample);
        const run = runAlphaBeta(tree);
        const timeline = new PlaybackTimeline(run.events);
        const final = timeline.at(run.events.length - 1);

        expect(final.gameStatus.get(idByLabel.D2)).toBe('pruned');
        expect(final.gameStatus.get(idByLabel.F)).toBe('pruned');
        expect(final.gameAlpha.get(idByLabel.R)).toBe(5);
        expect(final.gameBeta.get(idByLabel.B)).toBe(2);
        expect(final.gameValues.get(idByLabel.R)).toBe(5);
        expect(final.selectedPath).toEqual(run.result.bestPath);
        // Search-side maps stay untouched by game runs.
        expect(final.nodeStatus.size).toBe(0);
        expect(final.frontier).toEqual([]);
    });
});
