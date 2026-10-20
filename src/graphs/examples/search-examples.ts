/**
 * Built-in example graphs with documented expected results.
 *
 * Each example states its learning objective and carries machine-checkable
 * expectations that double as regression fixtures (`examples.fixtures.test.ts`).
 * Expected outcomes never depend on undocumented tie-breaking: all neighbor
 * orders follow the creation-order policy, and the fixture assertions pin the
 * exact traversal orders that policy produces.
 */

import { addEdge, addNode, createGraph } from '../core/model';
import {
    GraphDirection,
    GraphModel,
    GraphNodeId,
    SearchAlgorithmId,
    SearchConfig,
} from '../core/types';

export interface ExampleNodeSpec {
    label: string;
    x: number;
    y: number;
    heuristic?: number;
}

export interface ExampleEdgeSpec {
    from: string;
    to: string;
    weight?: number;
}

export interface ExampleExpectation {
    algorithm: SearchAlgorithmId;
    startLabel: string;
    goalLabel?: string;
    /** Expected traversal/visit order as labels (DFS/BFS without a goal). */
    expectedOrderLabels?: string[];
    /** Expected result path as labels (goal-based runs). */
    expectedPathLabels?: string[];
    expectedCost?: number;
    /** Expected final distances as label → distance (Dijkstra; Infinity allowed). */
    expectedDistances?: Record<string, number>;
}

export interface SearchExample {
    id: string;
    title: string;
    /** One sentence: what this graph teaches. */
    summary: string;
    direction: GraphDirection;
    nodes: ExampleNodeSpec[];
    edges: ExampleEdgeSpec[];
    /** Suggested algorithm + start/goal when the example is opened. */
    defaultConfig: { algorithm: SearchAlgorithmId; startLabel: string; goalLabel?: string };
    notes: string[];
    expectations: ExampleExpectation[];
}

export function buildExampleGraph(spec: Pick<SearchExample, 'direction' | 'nodes' | 'edges'>): {
    model: GraphModel;
    idByLabel: Record<string, GraphNodeId>;
} {
    let model = createGraph(spec.direction);
    const idByLabel: Record<string, GraphNodeId> = {};

    for (const node of spec.nodes) {
        const result = addNode(model, {
            x: node.x,
            y: node.y,
            label: node.label,
            ...(node.heuristic !== undefined ? { heuristic: node.heuristic } : {}),
        });
        if (!result.ok) throw new Error(`Example node invalid: ${result.error}`);
        idByLabel[node.label] = result.nodeId;
        model = result.model;
    }

    for (const edge of spec.edges) {
        const result = addEdge(model, idByLabel[edge.from], idByLabel[edge.to], edge.weight ?? 1);
        if (!result.ok) throw new Error(`Example edge invalid: ${result.error}`);
        model = result.model;
    }

    return { model, idByLabel };
}

export function resolveExampleConfig(
    example: SearchExample,
    idByLabel: Record<string, GraphNodeId>
): SearchConfig {
    return {
        algorithm: example.defaultConfig.algorithm,
        startId: idByLabel[example.defaultConfig.startLabel] ?? null,
        goalId: example.defaultConfig.goalLabel ? idByLabel[example.defaultConfig.goalLabel] ?? null : null,
    };
}

/**
 * Five vertices, one diamond, and a tail — the DFS-vs-BFS workhorse.
 *
 *   A — B       Adjacency (creation order):
 *   │ ╲ │         A: B, C   B: A, D   C: A, D
 *   C — D        D: B, C, E          E: D
 *     │
 *     E
 */
export const dfsVsBfsExample: SearchExample = {
    id: 'dfs-vs-bfs',
    title: 'Diamond and tail',
    summary: 'One graph, two exploration orders: DFS dives down one branch, BFS floods level by level.',
    direction: 'undirected',
    nodes: [
        { label: 'A', x: 90, y: 70 },
        { label: 'B', x: 250, y: 70 },
        { label: 'C', x: 90, y: 210 },
        { label: 'D', x: 250, y: 210 },
        { label: 'E', x: 170, y: 330 },
    ],
    edges: [
        { from: 'A', to: 'B' },
        { from: 'A', to: 'C' },
        { from: 'B', to: 'D' },
        { from: 'C', to: 'D' },
        { from: 'D', to: 'E' },
    ],
    defaultConfig: { algorithm: 'bfs', startLabel: 'A', goalLabel: 'E' },
    notes: [
        'D is discovered twice in spirit but enqueued once: BFS skips the second sighting via C.',
        'DFS visits C before B because it expands the most recent push (stack, LIFO).',
        'Both graphs views show that the search tree contains only discovery events.',
    ],
    expectations: [
        { algorithm: 'bfs', startLabel: 'A', expectedOrderLabels: ['A', 'B', 'C', 'D', 'E'] },
        { algorithm: 'bfs', startLabel: 'A', goalLabel: 'E', expectedPathLabels: ['A', 'B', 'D', 'E'], expectedCost: 3 },
        // DFS pushes C before B so that B (smaller order) pops first; it then dives B → D → E
        // before ever expanding C — the depth-first behavior this example exists to show.
        { algorithm: 'dfs', startLabel: 'A', expectedOrderLabels: ['A', 'B', 'D', 'E', 'C'] },
        { algorithm: 'dfs', startLabel: 'A', goalLabel: 'E', expectedPathLabels: ['A', 'B', 'D', 'E'], expectedCost: 3 },
    ],
};

/** A triangle cycle: the smallest graph where termination needs a visited rule. */
export const cyclicTriangleExample: SearchExample = {
    id: 'cyclic-triangle',
    title: 'Cycle guard',
    summary: 'Three nodes, three edges: every node is reachable from every other, so a naive walk would never stop.',
    direction: 'undirected',
    nodes: [
        { label: 'A', x: 170, y: 70 },
        { label: 'B', x: 80, y: 220 },
        { label: 'C', x: 260, y: 220 },
    ],
    edges: [
        { from: 'A', to: 'B' },
        { from: 'B', to: 'C' },
        { from: 'C', to: 'A' },
    ],
    defaultConfig: { algorithm: 'dfs', startLabel: 'A', goalLabel: 'C' },
    notes: [
        'Without the closed set, DFS would bounce between A and C forever.',
        'The back edge to an already-expanded node appears as a skip, not as a tree branch.',
    ],
    expectations: [
        { algorithm: 'dfs', startLabel: 'A', expectedOrderLabels: ['A', 'B', 'C'] },
        { algorithm: 'bfs', startLabel: 'A', expectedOrderLabels: ['A', 'B', 'C'] },
        // DFS discovers C directly from A, so its goal path is the one-edge back
        // edge — a compact demonstration that DFS paths are not shortest paths
        // in general (here it happens to be shortest; the point is that it was
        // not *chosen* for being short).
        { algorithm: 'dfs', startLabel: 'A', goalLabel: 'C', expectedPathLabels: ['A', 'C'], expectedCost: 1 },
        { algorithm: 'bfs', startLabel: 'A', goalLabel: 'C', expectedPathLabels: ['A', 'C'], expectedCost: 1 },
    ],
};

/** Two components: proves both algorithms report failure honestly instead of guessing. */
export const disconnectedExample: SearchExample = {
    id: 'disconnected-components',
    title: 'Two islands',
    summary: 'A and B form one component; C and D another. No algorithm can bridge them.',
    direction: 'undirected',
    nodes: [
        { label: 'A', x: 80, y: 120 },
        { label: 'B', x: 200, y: 120 },
        { label: 'C', x: 340, y: 220 },
        { label: 'D', x: 460, y: 220 },
    ],
    edges: [
        { from: 'A', to: 'B' },
        { from: 'C', to: 'D' },
    ],
    defaultConfig: { algorithm: 'bfs', startLabel: 'A', goalLabel: 'D' },
    notes: [
        'The frontier empties without touching the goal — that is a proof of unreachability, not an error.',
        'Dijkstra later shows the same graph with infinite distances for the unreachable component.',
    ],
    expectations: [
        { algorithm: 'bfs', startLabel: 'A', expectedOrderLabels: ['A', 'B'] },
        { algorithm: 'dfs', startLabel: 'A', expectedOrderLabels: ['A', 'B'] },
        { algorithm: 'bfs', startLabel: 'A', goalLabel: 'D' },
        { algorithm: 'dfs', startLabel: 'A', goalLabel: 'D' },
    ],
};

/**
 * Weighted edges where "fewest hops" and "cheapest route" disagree — the
 * workhorse for UCS, Dijkstra, and A*.
 *
 *   A --10-- B --4-- D
 *    |1      |1
 *    |       |
 *    C ------+        edges: C --1-- B, C --9-- D
 *
 *   BFS:           A → B → D          (2 edges, total weight 14)
 *   UCS/A*:        A → C → B → D      (total weight 6)
 *   Heuristics:    h(A)=5, h(B)=4, h(C)=5, h(D)=0 — admissible and consistent.
 */
export const weightedShortcutsExample: SearchExample = {
    id: 'weighted-shortcuts',
    title: 'Fewest hops ≠ cheapest route',
    summary: 'BFS takes the direct 2-edge path weighing 14; UCS, Dijkstra, and A* take a 3-edge path weighing 6.',
    direction: 'undirected',
    nodes: [
        { label: 'A', x: 90, y: 70, heuristic: 5 },
        { label: 'B', x: 250, y: 70, heuristic: 4 },
        { label: 'C', x: 90, y: 210, heuristic: 5 },
        { label: 'D', x: 250, y: 210, heuristic: 0 },
    ],
    edges: [
        { from: 'A', to: 'B', weight: 10 },
        { from: 'A', to: 'C', weight: 1 },
        { from: 'C', to: 'B', weight: 1 },
        { from: 'B', to: 'D', weight: 4 },
        { from: 'C', to: 'D', weight: 9 },
    ],
    defaultConfig: { algorithm: 'ucs', startLabel: 'A', goalLabel: 'D' },
    notes: [
        'BFS minimizes the NUMBER OF EDGES (A → B → D, 2 hops, total weight 14); UCS and A* minimize TOTAL WEIGHT (A → C → B → D, weight 6).',
        'UCS and Dijkstra run the identical expansion loop — UCS stops when the goal is finalized, Dijkstra keeps going to prove every distance.',
        'A* uses the admissible, consistent heuristic h(A)=5, h(B)=4, h(C)=5, h(D)=0 and reaches the same optimum as UCS while steering toward D.',
        'Dijkstra reports B = 2 via C even though the direct A → B edge weighs 10: settled distances only ever go down.',
    ],
    expectations: [
        { algorithm: 'bfs', startLabel: 'A', goalLabel: 'D', expectedPathLabels: ['A', 'B', 'D'], expectedCost: 2 },
        { algorithm: 'ucs', startLabel: 'A', goalLabel: 'D', expectedPathLabels: ['A', 'C', 'B', 'D'], expectedCost: 6 },
        { algorithm: 'astar', startLabel: 'A', goalLabel: 'D', expectedPathLabels: ['A', 'C', 'B', 'D'], expectedCost: 6 },
        { algorithm: 'dijkstra', startLabel: 'A', expectedDistances: { A: 0, B: 2, C: 1, D: 6 } },
    ],
};

export const searchExamples: SearchExample[] = [
    dfsVsBfsExample,
    cyclicTriangleExample,
    disconnectedExample,
    weightedShortcutsExample,
];

export function getSearchExample(id: string): SearchExample | undefined {
    return searchExamples.find((example) => example.id === id);
}
