import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from '../core/model';
import { AlgorithmEvent, GraphModel, GraphNodeId } from '../core/types';
import { EventLog } from '../trace/events';
import {
    createRunContext,
    ExpandInput,
    expandNeighbors,
    FrontierItem,
    MinHeap,
    popFrontier,
    reconstructPath,
    relax,
    RelaxInput,
    RunContext,
} from './shared';

function eventsOfType<T extends AlgorithmEvent['type']>(
    events: AlgorithmEvent[],
    type: T
): Extract<AlgorithmEvent, { type: T }>[] {
    return events.filter((event): event is Extract<AlgorithmEvent, { type: T }> => event.type === type);
}

function buildDirectedGraph(
    labels: string[],
    edges: Array<[string, string, number]>
): { model: GraphModel; idByLabel: Record<string, GraphNodeId> } {
    let model = createGraph('directed');
    const idByLabel: Record<string, GraphNodeId> = {};
    for (const label of labels) {
        const result = addNode(model, { x: 0, y: 0, label });
        if (!result.ok) throw new Error(result.error);
        idByLabel[label] = result.nodeId;
        model = result.model;
    }
    for (const [from, to, weight] of edges) {
        const result = addEdge(model, idByLabel[from], idByLabel[to], weight);
        if (!result.ok) throw new Error(result.error);
        model = result.model;
    }
    return { model, idByLabel };
}

interface RelaxScenario {
    idByLabel: Record<string, GraphNodeId>;
    context: RunContext;
    log: EventLog;
    g: Map<GraphNodeId, number>;
    predecessors: Map<GraphNodeId, GraphNodeId | null>;
    depths: Map<GraphNodeId, number>;
    closed: Set<GraphNodeId>;
    call: () => ReturnType<typeof relax>;
}

function relaxScenario(): RelaxScenario {
    const { model, idByLabel } = buildDirectedGraph(['A', 'B'], [['A', 'B', 2]]);
    const context = createRunContext(model);
    const log = new EventLog();
    const g = new Map<GraphNodeId, number>([[idByLabel.A, 0]]);
    const predecessors = new Map<GraphNodeId, GraphNodeId | null>([[idByLabel.A, null]]);
    const depths = new Map<GraphNodeId, number>([[idByLabel.A, 0]]);
    const closed = new Set<GraphNodeId>();
    const call = (): ReturnType<typeof relax> => relax({
        log,
        context,
        edgeId: `${idByLabel.A}->${idByLabel.B}`,
        fromId: idByLabel.A,
        toId: idByLabel.B,
        weight: 2,
        g,
        predecessors,
        depths,
        closed,
        h: null,
        f: null,
    } satisfies RelaxInput);
    return { idByLabel, context, log, g, predecessors, depths, closed, call };
}

describe('MinHeap', () => {
    it('pops entries in ascending priority order', () => {
        const heap = new MinHeap<string>();
        expect(heap.isEmpty()).toBe(true);
        heap.push('c', 3);
        heap.push('a', 1);
        heap.push('b', 2);
        expect(heap.size).toBe(3);
        expect(heap.pop()!.value).toBe('a');
        expect(heap.pop()!.value).toBe('b');
        expect(heap.pop()!.value).toBe('c');
        expect(heap.pop()).toBeUndefined();
        expect(heap.isEmpty()).toBe(true);
    });

    it('breaks priority ties by insertion order (FIFO)', () => {
        const heap = new MinHeap<string>();
        heap.push('x', 5);
        heap.push('y', 5);
        heap.push('z', 5);
        // A genuinely lower priority jumps the queue; ties keep insertion order.
        heap.push('early', 4);
        expect(heap.pop()!.value).toBe('early');
        expect(heap.pop()!.value).toBe('x');
        expect(heap.pop()!.value).toBe('y');
        expect(heap.pop()!.value).toBe('z');
    });

    it('handles interleaved pushes and pops', () => {
        const heap = new MinHeap<number>();
        heap.push(10, 4);
        heap.push(20, 1);
        expect(heap.pop()!.value).toBe(20);
        heap.push(30, 2);
        heap.push(40, 0);
        expect(heap.pop()!.value).toBe(40);
        expect(heap.pop()!.value).toBe(30);
        expect(heap.pop()!.value).toBe(10);
        expect(heap.isEmpty()).toBe(true);
    });

    it('matches a reference ordering on deterministic pseudo-random priorities', () => {
        let seed = 42;
        // Park–Miller generator: stays inside exact integer range (< 2^53).
        const nextPriority = (): number => {
            seed = (seed * 16807) % 2147483647;
            return seed % 50;
        };
        const priorities = Array.from({ length: 200 }, () => nextPriority());

        const heap = new MinHeap<number>();
        priorities.forEach((priority, index) => heap.push(index, priority));

        const popped: number[] = [];
        while (!heap.isEmpty()) popped.push(heap.pop()!.value);

        const reference = priorities
            .map((priority, index) => ({ priority, index }))
            .sort((a, b) => a.priority - b.priority || a.index - b.index)
            .map((entry) => entry.index);

        expect(popped).toEqual(reference);
    });
});

describe('relax', () => {
    it('records a first discovery', () => {
        const scenario = relaxScenario();
        expect(scenario.call()).toBe('improved');
        expect(scenario.g.get(scenario.idByLabel.B)).toBe(2);
        expect(scenario.predecessors.get(scenario.idByLabel.B)).toBe(scenario.idByLabel.A);
        expect(scenario.depths.get(scenario.idByLabel.B)).toBe(1);

        const types = scenario.log.all().map((event) => event.type);
        expect(types).toContain('edge-relaxed');
        expect(types).toContain('node-discovered');
        const relaxed = eventsOfType(scenario.log.all(), 'edge-relaxed');
        expect(relaxed[0].previousG).toBeNull();
        expect(relaxed[0].newG).toBe(2);
    });

    it('improves an existing worse route', () => {
        const scenario = relaxScenario();
        scenario.g.set(scenario.idByLabel.B, 5);
        expect(scenario.call()).toBe('improved');
        expect(scenario.g.get(scenario.idByLabel.B)).toBe(2);
        const relaxed = eventsOfType(scenario.log.all(), 'edge-relaxed');
        expect(relaxed[0].previousG).toBe(5);
        const discovered = eventsOfType(scenario.log.all(), 'node-discovered');
        expect(discovered[0].message).toContain('improved g');
    });

    it('keeps the existing entry when the new route is not better', () => {
        const scenario = relaxScenario();
        scenario.g.set(scenario.idByLabel.B, 1);
        expect(scenario.call()).toBe('no-improvement');
        expect(scenario.g.get(scenario.idByLabel.B)).toBe(1);
        const skips = eventsOfType(scenario.log.all(), 'node-skipped');
        expect(skips[0].reason).toBe('better-in-frontier');
        expect(eventsOfType(scenario.log.all(), 'edge-relaxed')).toHaveLength(0);
    });

    it('treats an equal cost as no improvement (strict decrease only)', () => {
        const scenario = relaxScenario();
        scenario.g.set(scenario.idByLabel.B, 2);
        expect(scenario.call()).toBe('no-improvement');
        expect(scenario.g.get(scenario.idByLabel.B)).toBe(2);
    });

    it('reports an already-finalized node that cannot improve', () => {
        const scenario = relaxScenario();
        scenario.g.set(scenario.idByLabel.B, 1);
        scenario.closed.add(scenario.idByLabel.B);
        expect(scenario.call()).toBe('already-finalized');
        const skips = eventsOfType(scenario.log.all(), 'node-skipped');
        expect(skips[0].reason).toBe('closed');
    });

    it('reopens a finalized node when a cheaper route appears', () => {
        const scenario = relaxScenario();
        scenario.g.set(scenario.idByLabel.B, 5);
        scenario.closed.add(scenario.idByLabel.B);

        expect(scenario.call()).toBe('reopened');
        expect(scenario.g.get(scenario.idByLabel.B)).toBe(2);
        expect(scenario.closed.has(scenario.idByLabel.B)).toBe(false);
        expect(scenario.predecessors.get(scenario.idByLabel.B)).toBe(scenario.idByLabel.A);

        const types = scenario.log.all().map((event) => event.type);
        expect(types).toContain('node-reopened');
        expect(types).toContain('node-discovered');
        const reopened = eventsOfType(scenario.log.all(), 'node-reopened');
        expect(reopened[0].g).toBe(2);
    });
});

describe('popFrontier', () => {
    function frontierScenario() {
        const { model, idByLabel } = buildDirectedGraph(['A', 'B', 'C'], []);
        return { idByLabel, context: createRunContext(model), log: new EventLog() };
    }

    it('returns null on an empty heap without emitting events', () => {
        const { context, log } = frontierScenario();
        const heap = new MinHeap<FrontierItem>();
        expect(popFrontier(heap, { log, context, g: new Map(), closed: new Set() })).toBeNull();
        expect(log.all()).toHaveLength(0);
    });

    it('discards a stale entry before returning a valid one', () => {
        const { idByLabel, context, log } = frontierScenario();
        const heap = new MinHeap<FrontierItem>();
        heap.push({ nodeId: idByLabel.B, g: 5, h: null, f: null }, 5); // stale: best is 2
        heap.push({ nodeId: idByLabel.C, g: 7, h: null, f: null }, 7);
        const g = new Map<GraphNodeId, number>([[idByLabel.B, 2]]);
        const closed = new Set<GraphNodeId>();

        const item = popFrontier(heap, { log, context, g, closed });
        expect(item?.nodeId).toBe(idByLabel.C);
        const skips = eventsOfType(log.all(), 'node-skipped');
        expect(skips).toHaveLength(1);
        expect(skips[0].reason).toBe('stale-entry');
        expect(skips[0].nodeId).toBe(idByLabel.B);
    });

    it('discards a duplicate entry for an already-finalized node', () => {
        const { idByLabel, context, log } = frontierScenario();
        const heap = new MinHeap<FrontierItem>();
        heap.push({ nodeId: idByLabel.B, g: 2, h: null, f: null }, 2);
        const g = new Map<GraphNodeId, number>([[idByLabel.B, 2]]);
        const closed = new Set<GraphNodeId>([idByLabel.B]);

        expect(popFrontier(heap, { log, context, g, closed })).toBeNull();
        const skips = eventsOfType(log.all(), 'node-skipped');
        expect(skips[0].reason).toBe('closed');
    });
});

describe('expandNeighbors', () => {
    function expandScenario(hOfLabel: (label: string) => number | null) {
        const { model, idByLabel } = buildDirectedGraph(
            ['A', 'B', 'C'],
            [['A', 'B', 2], ['A', 'C', 1]]
        );
        const context = createRunContext(model);
        const log = new EventLog();
        const g = new Map<GraphNodeId, number>([[idByLabel.A, 0]]);
        const predecessors = new Map<GraphNodeId, GraphNodeId | null>([[idByLabel.A, null]]);
        const depths = new Map<GraphNodeId, number>([[idByLabel.A, 0]]);
        const closed = new Set<GraphNodeId>();
        const heap = new MinHeap<FrontierItem>();
        const labelById = new Map(model.nodes.map((node) => [node.id, node.label]));
        const hOf = (nodeId: GraphNodeId) => hOfLabel(labelById.get(nodeId) ?? '');
        const input: ExpandInput = { context, log, g, predecessors, depths, closed, heap, hOf };
        return { idByLabel, log, g, heap, input, expand: () => expandNeighbors(idByLabel.A, input) };
    }

    it('pushes improvements with f = g + h when a heuristic is present', () => {
        const scenario = expandScenario((label) => (label === 'B' ? 1 : 5));
        scenario.expand();
        expect(scenario.heap.size).toBe(2);

        // B: g 2 + h 1 = 3 pops before C: g 1 + h 5 = 6.
        const first = scenario.heap.pop()!;
        expect(first.value.nodeId).toBe(scenario.idByLabel.B);
        expect(first.value.f).toBe(3);
        expect(first.value.h).toBe(1);

        const second = scenario.heap.pop()!;
        expect(second.value.nodeId).toBe(scenario.idByLabel.C);
        expect(second.value.f).toBe(6);

        const pushes = eventsOfType(scenario.log.all(), 'frontier-pushed');
        expect(pushes).toHaveLength(2);
        expect(pushes[0].f).toBe(3);
        expect(pushes[0].message).toContain('f = 3');
    });

    it('pushes improvements with plain g when no heuristic is present', () => {
        const scenario = expandScenario(() => null);
        scenario.expand();
        expect(scenario.heap.size).toBe(2);
        const priorities: number[] = [];
        while (!scenario.heap.isEmpty()) priorities.push(scenario.heap.pop()!.priority);
        expect(priorities).toEqual([1, 2]); // C (g1) before B (g2)
    });

    it('does not push entries that fail to improve g', () => {
        const { model, idByLabel } = buildDirectedGraph(['A', 'B'], [['A', 'B', 2]]);
        const context = createRunContext(model);
        const log = new EventLog();
        const g = new Map<GraphNodeId, number>([[idByLabel.A, 0], [idByLabel.B, 1]]);
        const predecessors = new Map<GraphNodeId, GraphNodeId | null>([[idByLabel.A, null]]);
        const depths = new Map<GraphNodeId, number>([[idByLabel.A, 0]]);
        const closed = new Set<GraphNodeId>();
        const heap = new MinHeap<FrontierItem>();

        expandNeighbors(idByLabel.A, { context, log, g, predecessors, depths, closed, heap, hOf: () => null });

        expect(heap.size).toBe(0);
        const skips = eventsOfType(log.all(), 'node-skipped');
        expect(skips[0].reason).toBe('better-in-frontier');
    });
});

describe('reconstructPath', () => {
    it('walks predecessors from goal back to the start', () => {
        const predecessors = new Map<GraphNodeId, GraphNodeId | null>([
            ['a', null],
            ['b', 'a'],
            ['c', 'b'],
        ]);
        expect(reconstructPath(predecessors, 'c')).toEqual(['a', 'b', 'c']);
        expect(reconstructPath(predecessors, 'a')).toEqual(['a']);
    });

    it('terminates instead of looping on a malformed cyclic chain', () => {
        const cyclic = new Map<GraphNodeId, GraphNodeId | null>([['a', 'b'], ['b', 'a']]);
        expect(reconstructPath(cyclic, 'b')).toEqual(['a', 'b']);
    });
});
