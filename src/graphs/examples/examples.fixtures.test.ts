/**
 * Regression fixtures: every documented expectation in the example library must
 * match what the real algorithms produce. If an algorithm change alters a
 * documented outcome, this suite fails before any UI can present the change as
 * fact.
 */

import { describe, expect, it } from 'vitest';
import { runBfs } from '../algorithms/bfs';
import { runDijkstra } from '../algorithms/dijkstra';
import { runDfs } from '../algorithms/dfs';
import { runAstar } from '../algorithms/astar';
import { runUcs } from '../algorithms/ucs';
import {
    AlgorithmEvent,
    DistancesResult,
    FailureResult,
    PathResult,
    SearchResult,
    TraversalResult,
} from '../core/types';
import {
    buildExampleGraph,
    ExampleExpectation,
    SearchExample,
    searchExamples,
} from './search-examples';

function labelOfGraphId(exampleModelLabels: Map<string, string>, id: string): string {
    return exampleModelLabels.get(id) ?? id;
}

function runExpectation(example: SearchExample, expectation: ExampleExpectation) {
    const { model, idByLabel } = buildExampleGraph(example);
    const labelById = new Map(model.nodes.map((node) => [node.id, node.label]));
    const startId = idByLabel[expectation.startLabel];
    const goalId = expectation.goalLabel ? idByLabel[expectation.goalLabel] : undefined;

    if (!startId) throw new Error(`Example ${example.id} has no start node ${expectation.startLabel}`);

    let run: { events: AlgorithmEvent[]; result: SearchResult };
    switch (expectation.algorithm) {
        case 'dfs':
            run = runDfs(model, startId, goalId ?? null);
            break;
        case 'bfs':
            run = runBfs(model, startId, goalId ?? null);
            break;
        case 'ucs':
            if (!goalId) throw new Error(`UCS expectation in ${example.id} requires a goal`);
            run = runUcs(model, startId, goalId);
            break;
        case 'astar':
            if (!goalId) throw new Error(`A* expectation in ${example.id} requires a goal`);
            run = runAstar(model, startId, goalId);
            break;
        case 'dijkstra':
            run = runDijkstra(model, startId, goalId ?? null);
            break;
    }

    return { run, labelById, model };
}

describe('built-in example fixtures', () => {
    it('every example is structurally valid and has expectations', () => {
        expect(searchExamples.length).toBeGreaterThan(0);
        for (const example of searchExamples) {
            expect(example.expectations.length).toBeGreaterThan(0);
            const { model, idByLabel } = buildExampleGraph(example);
            expect(model.nodes.length).toBe(example.nodes.length);
            expect(model.edges.length).toBe(example.edges.length);
            expect(idByLabel[example.defaultConfig.startLabel]).toBeDefined();
            if (example.defaultConfig.goalLabel) {
                expect(idByLabel[example.defaultConfig.goalLabel]).toBeDefined();
            }
        }
    });

    for (const example of searchExamples) {
        for (const expectation of example.expectations) {
            const scenario = `${example.id}: ${expectation.algorithm} ${expectation.startLabel}${expectation.goalLabel ? ` → ${expectation.goalLabel}` : ''}`;

            it(scenario, () => {
                const { run, labelById, model } = runExpectation(example, expectation);

                if (expectation.expectedOrderLabels) {
                    expect(run.result.kind).toBe('traversal');
                    const order = (run.result as TraversalResult).order.map((id) => labelOfGraphId(labelById, id));
                    expect(order).toEqual(expectation.expectedOrderLabels);
                }

                if (expectation.expectedPathLabels) {
                    expect(run.result.kind).toBe('path');
                    const result = run.result as PathResult;
                    expect(result.path.map((id) => labelOfGraphId(labelById, id))).toEqual(expectation.expectedPathLabels);
                    expect(result.cost).toBe(expectation.expectedCost);
                } else if (expectation.goalLabel) {
                    // A goal expectation without a path documents a FAILURE outcome.
                    expect(run.result.kind).toBe('failure');
                    expect((run.result as FailureResult).reason).toBe('no-path');
                }

                if (expectation.expectedDistances) {
                    expect(run.result.kind).toBe('distances');
                    const distances = (run.result as DistancesResult).distances;
                    for (const [label, expected] of Object.entries(expectation.expectedDistances)) {
                        const nodeId = model.nodes.find((node) => node.label === label)?.id;
                        expect(nodeId).toBeDefined();
                        expect(distances.get(nodeId!)).toBe(expected);
                    }
                }

                // The traversal recorded in events must match the returned result.
                const eventOrder = run.events
                    .filter((event): event is Extract<AlgorithmEvent, { type: 'frontier-popped' }> => event.type === 'frontier-popped')
                    .map((event) => labelOfGraphId(labelById, event.nodeId));
                if (expectation.expectedOrderLabels) {
                    expect(eventOrder).toEqual(expectation.expectedOrderLabels);
                } else if (expectation.expectedPathLabels) {
                    // With a goal, pops stop at the goal; every popped node must be on the explored branch.
                    expect(eventOrder[eventOrder.length - 1]).toBe(expectation.goalLabel);
                }
            });
        }
    }
});
