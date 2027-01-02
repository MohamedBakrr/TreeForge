import { GameAlgorithmId, SearchAlgorithmId } from '../../../graphs/core/types';

/**
 * Learn-section content for the seven graph/game-tree algorithms.
 *
 * Every claim here is anchored to the shipped behavior: example ids resolve to
 * the built-in fixtures in `graphs/examples`, traversal orders match the
 * creation-order tie policy, and the fixture numbers (root values, evaluated
 * leaves, pruned branches) are the same ones the example tests assert.
 *
 * Content only — no React. The page component derives diagrams from the same
 * example fixtures, so the drawn graph is always the graph the lesson describes.
 *
 * Each chapter follows the guide’s flow: the idea (`concept` + `rule` +
 * `guarantee`), the example (`exampleNote` + `walkthrough`), a hands-on run
 * (`tryIt`), then `takeaways`. The graph workspace reads no query params, so
 * `tryIt.setup` names the algorithm and example to select once inside —
 * labels copied from the workspace’s own dropdowns.
 */

export type GraphLessonId = SearchAlgorithmId | GameAlgorithmId;

export type GraphLessonFamily = 'search' | 'game';

export interface GraphLessonWalkthroughStep {
    step: string;
    title: string;
    detail: string;
}

export interface GraphLessonCostRow {
    operation: string;
    typical: string;
    worst: string;
}

export interface GraphLessonTryIt {
    /** Button label naming the algorithm and example to run. */
    workspaceLabel: string;
    /** One line: what to select after opening the graph workspace. */
    setup: string;
    /** Ordered hands-on steps, rendered as an interactive checklist. */
    steps: string[];
}

export interface GraphLesson {
    id: GraphLessonId;
    family: GraphLessonFamily;
    title: string;
    subtitle: string;
    /** The mental model in one paragraph. */
    concept: string;
    /** The one rule to remember, rendered as an accent callout. */
    rule: string;
    /** What the algorithm promises — and implicitly, what it does not. */
    guarantee: string;
    /** id of a built-in search or game example the diagram and demo reuse. */
    exampleId: string;
    /** How to read that example: the numbers the lesson just argued about. */
    exampleNote: string;
    walkthrough: GraphLessonWalkthroughStep[];
    complexity: GraphLessonCostRow[];
    misconception: string;
    practice: string;
    /** Hands-on run of this lesson’s example in the graph workspace. */
    tryIt: GraphLessonTryIt;
    /** Step-4 summary bullets, distilled from the fields above. */
    takeaways: string[];
}

export const graphLessons: Record<GraphLessonId, GraphLesson> = {
    dfs: {
        id: 'dfs',
        family: 'search',
        title: 'Depth-first search',
        subtitle: 'Dive down one branch until the stack says stop, then backtrack and try the next.',
        concept:
            'Depth-first search keeps a LIFO stack of frontier vertices. A vertex is discovered when it is pushed, the goal is tested when a vertex is popped, and each vertex enters the stack at most once — which is what ends the walk on cyclic graphs. Neighbors are pushed in creation order reversed, so the first-created neighbor pops first: ties always resolve to creation order, never to luck.',
        rule: 'Expand the most recently discovered vertex (LIFO): discover at push, test the goal at pop.',
        guarantee:
            'Complete on any finite graph — it always terminates, cycles included. Not optimal: the path it returns depends on the order it happened to dive, so it can be much longer than the shortest path.',
        exampleId: 'dfs-vs-bfs',
        exampleNote:
            'When A pops, its neighbors are pushed C then B — so B sits on top and pops next. DFS dives A → B → D → E, and C stays buried until the deep path runs dry. In a no-goal run the pop order reads A, B, D, E, C.',
        walkthrough: [
            {
                step: '01',
                title: 'Seed the stack',
                detail: 'A is discovered and pushed with depth 0. The stack holds exactly one vertex: [A].',
            },
            {
                step: '02',
                title: 'Pop, then push reversed',
                detail: 'Pop A and test it against the goal. Its neighbors arrive in creation order (B, C) but are pushed in reverse: C lands first, B lands on top — so B pops next.',
            },
            {
                step: '03',
                title: 'Dive before backtracking',
                detail: 'B leads to D, D to E. At every pop the new neighbors go on top, so the frontier only ever grows deeper — C keeps waiting underneath.',
            },
            {
                step: '04',
                title: 'The goal wins at pop',
                detail: 'E ends the run the moment it pops, even though C was discovered much earlier. Discovery order and completion order are different things.',
            },
        ],
        complexity: [
            { operation: 'Traverse the whole graph', typical: 'O(V + E)', worst: 'O(V + E)' },
            { operation: 'Reach a goal', typical: 'O(V + E)', worst: 'O(V + E)' },
            { operation: 'Stack + visited space', typical: 'O(V)', worst: 'O(V)' },
        ],
        misconception:
            'Depth-first does not mean "the deepest vertex first" — it means the most recently discovered vertex first. Because the dive follows neighbor order, DFS can return a path arbitrarily longer than the shortest one, and reordering neighbors changes which path it finds.',
        practice:
            'Run DFS by hand on the diamond: push neighbors reversed and write the pop sequence. It must read A, B, D, E, C — if you get A, C, … you pushed forward instead of in reverse.',
        tryIt: {
            workspaceLabel: 'Open interactive workspace: run DFS on “Diamond and tail”',
            setup: 'In the graph workspace choose Algorithm = DFS and Example = “Diamond and tail”, with Start = A and Goal = E.',
            steps: [
                'Before running, predict the pop order on paper: A, B, D, E — with C still buried in the stack.',
                'Press Run algorithm, then step forward one event at a time and watch B pop before C.',
                'Notice when E ends the run: at pop, not when it was first discovered.',
                'Clear the Goal (—) and rerun to see the full order A, B, D, E, C.',
                'Switch Algorithm to BFS on the same example and compare which vertex expands second.',
            ],
        },
        takeaways: [
            'LIFO stack: expand the most recently discovered vertex; discover at push, test the goal at pop.',
            'Neighbors are pushed in reverse creation order, so the first-created neighbor dives first.',
            'Complete on any finite graph, cycles included — but the path found is not guaranteed shortest.',
            'Each vertex enters the stack at most once, giving O(V + E) time and O(V) space.',
        ],
    },
    bfs: {
        id: 'bfs',
        family: 'search',
        title: 'Breadth-first search',
        subtitle: 'Flood the frontier level by level; the first sighting of the goal is the shallowest.',
        concept:
            'Breadth-first search keeps a FIFO queue. A vertex is discovered exactly when it is enqueued — never enqueued twice — so each vertex leaves the queue once. Because the queue drains in discovery order, every vertex at depth d is dequeued before any vertex at depth d + 1. The goal is tested at dequeue, so the moment it leaves the queue, nothing closer to the start can still be waiting.',
        rule: 'Expand the oldest discovery (FIFO): discover at enqueue, test the goal at dequeue.',
        guarantee:
            'Complete on any finite graph, and optimal in EDGE COUNT: the dequeued goal sits on a path with the fewest edges. Edge weights are ignored entirely, so "fewest edges" is not "cheapest route".',
        exampleId: 'dfs-vs-bfs',
        exampleNote:
            'BFS dequeues A, then B and C (both discovered from A), then D — the queue never lets it dive. C\'s second sighting of D is a skip, not a second entry, and E arrives from D at depth 3: the path A → B → D → E with cost 3.',
        walkthrough: [
            {
                step: '01',
                title: 'Enqueue the start',
                detail: 'A is discovered at enqueue and joins the empty queue. Discovery and enqueue are the same act, so a second sighting can never queue it again.',
            },
            {
                step: '02',
                title: 'Drain one level at a time',
                detail: 'Popping A enqueues B and C behind each other. Nothing deeper than level 1 is in the queue, so level 1 must finish before level 2 begins.',
            },
            {
                step: '03',
                title: 'Never enqueue twice',
                detail: 'When C also sees D, D is already waiting in the queue. The second sighting is recorded as a skip — the queue holds each vertex exactly once.',
            },
            {
                step: '04',
                title: 'First dequeue of the goal wins',
                detail: 'E dequeues at depth 3. Every vertex that could offer a shorter route is already drained, so that depth is the fewest-edge distance from A.',
            },
        ],
        complexity: [
            { operation: 'Traverse the whole graph', typical: 'O(V + E)', worst: 'O(V + E)' },
            { operation: 'Reach a goal', typical: 'O(V + E)', worst: 'O(V + E)' },
            { operation: 'Queue + visited space', typical: 'O(V)', worst: 'O(V)' },
        ],
        misconception:
            '"Optimal" for BFS means fewest edges, never cheapest route. On the weighted example BFS takes A → B → D — 2 edges weighing 14 — while UCS and A* take 3 edges weighing 6. Same graph, opposite answer.',
        practice:
            'Level-label the diamond from A (B and C share level 1). Then switch to the weighted example and explain in one sentence why BFS\'s 2-edge answer weighs 14 while UCS\'s 3-edge answer weighs 6.',
        tryIt: {
            workspaceLabel: 'Open interactive workspace: run BFS on “Diamond and tail”',
            setup: 'In the graph workspace choose Algorithm = BFS and Example = “Diamond and tail”, with Start = A and Goal = E.',
            steps: [
                'Predict the dequeue order first: A, then B and C, then D, then E — level by level.',
                'Press Run algorithm and step through; watch C’s second sighting of D become a skip, not a queue entry.',
                'Check the returned path A → B → D → E and its depth of 3.',
                'Switch Example to “Fewest hops ≠ cheapest route”, keep BFS, and run: the 2-edge answer weighs 14.',
                'On that same example switch Algorithm to UCS and see the 3-edge, weight-6 answer win instead.',
            ],
        },
        takeaways: [
            'FIFO queue: expand the oldest discovery; discover at enqueue, test the goal at dequeue.',
            'Vertices leave the queue level by level, so the goal’s first dequeue is its fewest-edge distance.',
            'Optimal in edge count only — weights are ignored, so fewest hops need not be cheapest.',
            'Each vertex is enqueued at most once: O(V + E) time, O(V) space.',
        ],
    },
    ucs: {
        id: 'ucs',
        family: 'search',
        title: 'Uniform-cost search',
        subtitle: 'Grow the cheapest known route outward, and only trust the goal once it expands.',
        concept:
            'Uniform-cost search orders the frontier by g — the summed weight from the start — and always expands the cheapest entry. The goal is tested when it is EXPANDED, not when it is first seen: a cheaper route would have to run through a cheaper vertex, and every cheaper vertex expands first. Ties in cost resolve to the earlier-pushed entry, so the FIFO rule keeps even equal-cost walks deterministic.',
        rule: 'Expand the minimum-g frontier entry; the goal counts only when it is expanded.',
        guarantee:
            'Optimal and complete for non-negative edge weights: the expanded goal\'s g is the cheapest possible cost. It has no heuristic at all — it is A* with h = 0.',
        exampleId: 'weighted-shortcuts',
        exampleNote:
            'Costs expand in order g = 0, 1, 2, 6 → A, C, B, D. D finally expands at g = 6 via A → C → B, never at g = 10 via the direct edge — the expensive edge is seen, considered, and beaten.',
        walkthrough: [
            {
                step: '01',
                title: 'Seed with the start',
                detail: 'A expands at g = 0, pushing B at g = 10 and C at g = 1. The heap now prefers C even though B was pushed first.',
            },
            {
                step: '02',
                title: 'Cheapest entry pops',
                detail: 'C expands at g = 1 before B\'s 10 — cost, not age, orders the frontier. From C, B improves 10 → 2 and D enters at 10.',
            },
            {
                step: '03',
                title: 'Frontier costs only fall',
                detail: 'B expands at g = 2 and improves D from 10 to 6. A better path to an already-seen vertex rewrites it instead of duplicating it.',
            },
            {
                step: '04',
                title: 'Trust the goal at expansion',
                detail: 'D expands at g = 6 with nothing cheaper left waiting. That is the proof of optimality: every candidate cheaper than 6 was already popped and failed to reach D.',
            },
        ],
        complexity: [
            { operation: 'Full run (binary heap)', typical: 'O((V + E) log V)', worst: 'O((V + E) log V)' },
            { operation: 'Vertices expanded', typical: 'O(V)', worst: 'O(V)' },
            { operation: 'Distances + frontier space', typical: 'O(V)', worst: 'O(V)' },
        ],
        misconception:
            'Because the goal ends the run, it looks goal-directed — it is not. With h = 0 the search radiates equally in all directions, expanding vertices behind the start just as eagerly as vertices near the goal until the goal happens to surface.',
        practice:
            'Pop the weighted example by hand and record the frontier as (vertex, g) pairs after each expansion: (A, 0) → (C, 1) → (B, 2) → (D, 6). Which single edge tempted BFS but fooled nobody here? (A — B, weight 10.)',
        tryIt: {
            workspaceLabel: 'Open interactive workspace: run UCS on “Fewest hops ≠ cheapest route”',
            setup: 'In the graph workspace choose Algorithm = UCS and Example = “Fewest hops ≠ cheapest route”, with Start = A and Goal = D.',
            steps: [
                'Predict the expansion order by cost: A (g 0), C (g 1), B (g 2), D (g 6).',
                'Press Run algorithm and step through; watch C expand before B even though B was pushed first.',
                'Find the moment B’s cost improves from 10 to 2, and D’s from 10 to 6.',
                'Confirm the run ends only when D expands at g = 6 via A → C → B, never via the direct edge.',
                'Switch Algorithm to BFS on the same example and compare: 2 edges, weight 14.',
            ],
        },
        takeaways: [
            'Expand the minimum-g frontier entry; cost, not age, orders the frontier.',
            'The goal counts only when expanded — that is what makes its g provably cheapest.',
            'Optimal and complete for non-negative weights; it is A* with h = 0, so it radiates in all directions.',
            'A cheaper route to a seen vertex rewrites its entry instead of duplicating it.',
        ],
    },
    dijkstra: {
        id: 'dijkstra',
        family: 'search',
        title: 'Dijkstra\'s algorithm',
        subtitle: 'Settle every reachable distance once and report the whole table — no goal, no shortcuts.',
        concept:
            'Dijkstra runs the same minimum-g expansion loop as uniform-cost search but never stops early. It expands until the frontier is empty, finalizing one distance per expansion, then reports the exact cost from the start to every vertex — ∞ for the unreachable ones, with a predecessor map so any route can be reconstructed afterwards. Relaxation before finalization is what lets a cheap detour beat an expensive direct edge.',
        rule: 'Expand the minimum tentative distance; once a distance is finalized it never changes again.',
        guarantee:
            'Exact shortest distances from the start to every reachable vertex under non-negative weights, and honest ∞ for the unreachable. It does not "find a goal" — it proves all of them at once.',
        exampleId: 'weighted-shortcuts',
        exampleNote:
            'Final distances: A 0, C 1, B 2, D 6. B settles at 2 through C even though the direct A — B edge weighs 10 — the tentative value rewritten by relaxation is the one that gets finalized.',
        walkthrough: [
            {
                step: '01',
                title: 'Expand, finalize, record',
                detail: 'Each expansion finalizes one distance: A at 0, then C at 1. Finalized means final — nothing later can lower it under non-negative weights.',
            },
            {
                step: '02',
                title: 'Tentative beats direct',
                detail: 'Relaxing through C rewrites B from 10 down to 2. Without that rewrite Dijkstra would report 14 for D; with it, the real optimum survives.',
            },
            {
                step: '03',
                title: 'No goal, no early exit',
                detail: 'D finalizes at 6, and the run keeps expanding until the frontier is empty. The work is identical whether or not you ever asked about D.',
            },
            {
                step: '04',
                title: 'Unreachable stays ∞',
                detail: 'Vertices in other components keep their initial ∞ with no predecessor. The absence of a path is an answer, not a failure.',
            },
        ],
        complexity: [
            { operation: 'Full run (binary heap)', typical: 'O((V + E) log V)', worst: 'O((V + E) log V)' },
            { operation: 'Vertices expanded', typical: 'O(V)', worst: 'O(V)' },
            { operation: 'Distances + frontier space', typical: 'O(V)', worst: 'O(V)' },
        ],
        misconception:
            'Dijkstra is not "A* without a heuristic" — the goal plays no role at all: the run and its settled distances are identical whether or not you asked about a destination. And the moment one edge weight goes negative, the "finalized can never improve" argument quietly collapses.',
        practice:
            'Run Dijkstra to completion on the weighted example: A 0, C 1, B 2, D 6. Which single edge deletion makes B settle at 10 again? (Delete C — B; the direct edge stops being beaten.)',
        tryIt: {
            workspaceLabel: 'Open interactive workspace: run Dijkstra on “Fewest hops ≠ cheapest route”',
            setup: 'In the graph workspace choose Algorithm = Dijkstra and Example = “Fewest hops ≠ cheapest route”, with Start = A.',
            steps: [
                'Predict the settled table before running: A 0, C 1, B 2, D 6.',
                'Press Run algorithm and step through each finalization; B settles at 2 through C, not 10 direct.',
                'Notice the run does not stop at D — it expands until the frontier is empty.',
                'Switch Example to “Two islands”, keep Dijkstra, and run: the unreachable component reports ∞.',
                'Switch Algorithm to UCS on the weighted example and compare where that run stops.',
            ],
        },
        takeaways: [
            'Same minimum-g loop as UCS, but no goal and no early exit: every distance gets settled.',
            'Once a distance is finalized it never changes — valid only under non-negative weights.',
            'Relaxation lets a cheap detour (B via C at 2) beat an expensive direct edge (10).',
            'Unreachable vertices honestly report ∞ with no predecessor.',
        ],
    },
    astar: {
        id: 'astar',
        family: 'search',
        title: 'A* search',
        subtitle: 'Rank the frontier by promise — g so far plus an honest estimate of what remains.',
        concept:
            'A* expands the frontier entry with the smallest f = g + h, where g is the cost paid and h estimates the cost left. When h never overestimates the true remaining cost (admissible), expanding the goal proves its g is optimal. This implementation also REOPENS any finalized vertex that a cheaper path reaches, so even an inconsistent-but-admissible heuristic still gets the optimal answer — the reopening is visible as node-reopened events in the trace.',
        rule: 'Expand the minimum f = g + h; test the goal at expansion; reopen any vertex reached by a cheaper path.',
        guarantee:
            'Optimal and complete when h is admissible (never above the true cost). The run reports the heuristic problems it can actually detect — missing or negative h, h(goal) ≠ 0, and per-edge consistency violations — as warnings.',
        exampleId: 'weighted-shortcuts',
        exampleNote:
            'With h(A)=5, h(B)=4, h(C)=5, h(D)=0 — admissible and consistent — A* expands A (f 5), C (f 6), B (f 6), D (f 6) and returns UCS\'s cost-6 route A → C → B → D.',
        walkthrough: [
            {
                step: '01',
                title: 'Rank by promise, not cost',
                detail: 'A alone seeds the frontier at f = g 0 + h 5 = 5. Everything after this is a comparison against that promise.',
            },
            {
                step: '02',
                title: 'A good h steers without lying',
                detail: 'After A expands, the cheap detour C enters at f = 6 while the direct edge waits at f = 14 — the estimate points the right way and never exceeds any true cost.',
            },
            {
                step: '03',
                title: 'Improvement rewrites f',
                detail: 'C improves B to g = 2 (f drops 14 → 6) and reaches D at g = 10 (f = 10). Better knowledge re-sorts the frontier instead of fighting old entries.',
            },
            {
                step: '04',
                title: 'Expand the goal to trust it',
                detail: 'B pops at f 6 and improves D to g 6; D pops at f = 6 + 0. Because h was admissible, that g is the true optimum — and reopening guarantees the same even if h had been inconsistent.',
            },
        ],
        complexity: [
            { operation: 'Full run (binary heap)', typical: 'O((V + E) log V)', worst: 'O((V + E) log V)' },
            { operation: 'Expansions saved by h', typical: 'h-dependent', worst: 'none (h = 0)' },
            { operation: 'Distances + frontier space', typical: 'O(V)', worst: 'O(V)' },
        ],
        misconception:
            'A heuristic may be wildly optimistic and still be legal (h ≤ true cost is all that matters), but one single overestimate anywhere can silently produce a more expensive path. Inconsistency alone is forgiven here — reopening fixes it — inadmissibility is not.',
        practice:
            'Set h(C) = 100 on the weighted example (its true cost is 5) and rerun the pop order: A → B → D now returns 14 instead of 6. One overestimate is enough to lose the guarantee.',
        tryIt: {
            workspaceLabel: 'Open interactive workspace: run A* on “Fewest hops ≠ cheapest route”',
            setup: 'In the graph workspace choose Algorithm = A* and Example = “Fewest hops ≠ cheapest route”, with Start = A and Goal = D.',
            steps: [
                'Read the h values on the diagram (h(A)=5, h(B)=4, h(C)=5, h(D)=0) and predict each f = g + h.',
                'Press Run algorithm and step through: A (f 5), then C and B (f 6), then D (f 6).',
                'Watch B’s f drop from 14 to 6 when C improves its g — better knowledge re-sorts the frontier.',
                'Confirm the answer matches UCS: A → C → B → D at cost 6, reached with the goal tested at expansion.',
                'Switch Algorithm to UCS on the same example and compare how the frontier order changes without h.',
            ],
        },
        takeaways: [
            'Expand the minimum f = g + h: cost paid plus an estimate of cost remaining.',
            'Admissible h (never above the true remaining cost) is what keeps the answer optimal.',
            'One overestimate anywhere can silently return a more expensive path; inconsistency is forgiven by reopening.',
            'With h = 0, A* collapses to UCS — the heuristic only steers, it never changes the guarantee’s terms.',
        ],
    },
    minimax: {
        id: 'minimax',
        family: 'game',
        title: 'Minimax',
        subtitle: 'Value every position by the best move both players can force under perfect play.',
        concept:
            'Minimax reads a game tree bottom-up. Leaves carry utilities; a MAX node takes the maximum of its children and a MIN node the minimum, so every internal node ends up holding the value its own mover can guarantee against flawless opposition. Child order is the tie-break authority: equal values select the leftmost child. Game-tree edges never carry weights — utility flows upward, not along edges.',
        rule: 'A position\'s value is the best its mover can guarantee against perfect play; value ties resolve leftmost.',
        guarantee:
            'The exact minimax value of the root plus one root-to-leaf line that realizes it. Every leaf is evaluated — plain minimax never skips a branch (0 pruned on every fixture).',
        exampleId: 'minimax-workhorse',
        exampleNote:
            'A = min(3, 5, 2) = 2, B = min(9, 1, 4) = 1, C = min(7, 2) = 2. R = max(2, 1, 2) = 2, and because A ties with C, child order sends the chosen line R → A → A3. All 8 leaves are read.',
        walkthrough: [
            {
                step: '01',
                title: 'Leaves are facts',
                detail: 'The eight utilities (A1 = 3 … C2 = 2) are read as given. Nothing is chosen yet — they are only the evidence every level above will argue from.',
            },
            {
                step: '02',
                title: 'Each level picks for its player',
                detail: 'A = min(3, 5, 2) = 2: MIN answers MAX\'s opening with the reply that hurts MAX most. B answers 1, C answers 2.',
            },
            {
                step: '03',
                title: 'Climb to the root',
                detail: 'R = max(2, 1, 2) = 2. That number is not a guess about play — it is what MAX can guarantee even when MIN answers perfectly.',
            },
            {
                step: '04',
                title: 'Ties resolve leftmost',
                detail: 'A and C both offer 2, but A comes first in child order, so the chosen line is R → A → A3. The tie policy is part of the algorithm, not an accident of iteration.',
            },
        ],
        complexity: [
            { operation: 'Evaluate one move (b children, depth d)', typical: 'O(b^d)', worst: 'O(b^d)' },
            { operation: 'Leaf utilities read', typical: 'O(b^d)', worst: 'O(b^d)' },
            { operation: 'Recursion depth (game length)', typical: 'O(d)', worst: 'O(d)' },
        ],
        misconception:
            'A leaf utility is not a cost — bigger is always better for MAX, and no game-tree edge has a weight to minimize. Minimax also assumes a flawless opponent: its value is a guarantee under perfect play, not a prediction of how a game will go.',
        practice:
            'Compute the showcase tree by hand: C = max(3, 5) = 5, D = max(6, 9) = 9, A = min(5, 9) = 5, then finish the right branch. What does R choose, and how many leaves did you read?',
        tryIt: {
            workspaceLabel: 'Open interactive workspace: run Minimax on “Three-way MIN reply”',
            setup: 'In the graph workspace choose Algorithm = Minimax and Tree = “Three-way MIN reply”.',
            steps: [
                'Compute bottom-up on paper first: A = 2, B = 1, C = 2, so R = max(2, 1, 2) = 2.',
                'Press Run algorithm and step through; every one of the 8 leaves gets evaluated.',
                'Watch the tie between A and C resolve leftmost: the chosen line is R → A → A3.',
                'Switch Tree to “Early strength prunes whole subtrees”, keep Minimax, and note the root value 5.',
                'Remember that value — the next lesson reaches it while reading only 5 of 8 leaves.',
                'Have an exam tree of your own? Build it in Build your own tree (/workspace/custom): nodes start empty and only leaf values are the utilities, set each level to MAX or MIN in the Game tree section (alternating from the root by default), then run Minimax.',
            ],
        },
        takeaways: [
            'Leaves carry utilities; MAX nodes take the maximum of their children, MIN nodes the minimum.',
            'The root value is what MAX can guarantee against perfect play, not a prediction.',
            'Value ties resolve to the leftmost child — child order is part of the algorithm.',
            'Plain minimax reads every leaf: O(b^d) for branching factor b and depth d.',
        ],
    },
    'alpha-beta': {
        id: 'alpha-beta',
        family: 'game',
        title: 'Alpha-beta pruning',
        subtitle: 'Prove the rest of a branch cannot change any decision above it, then skip it unread.',
        concept:
            'Alpha-beta walks the same tree as minimax while carrying two bounds: α, the best value MAX has secured so far on this path, and β, the best MIN can still be held to. When α meets or passes β the window closes — every remaining sibling sits in a region that cannot move any value above it. The subtree is pruned: it produces no events at all, as if the branch had never existed. What survives is exactly what minimax would have decided.',
        rule: 'Prune a subtree the moment α ≥ β: its result cannot change the value at any ancestor.',
        guarantee:
            'The root value AND the chosen line are identical to minimax — enforced by the example fixtures and 200 seeded random trees. Pruned branches emit zero evaluation events, and α/β move only when the bound genuinely improves.',
        exampleId: 'pruning-showcase',
        exampleNote:
            'Alpha-beta evaluates 5 of 8 leaves: D2 is cut (D already returns 6, above A\'s ceiling of 5) and F\'s whole subtree is cut (E caps B at 2, below MAX\'s floor of 5). The answer is still 5 via R → A → C → C2 — minimax\'s answer, with three leaves never read.',
        walkthrough: [
            {
                step: '01',
                title: 'Bounds travel with the window',
                detail: 'R starts with α = −∞, β = +∞. Every level narrows the window its parent already accepted, so deeper searches inherit a floor they must beat.',
            },
            {
                step: '02',
                title: 'A strong reply closes it early',
                detail: 'C returns 5, so A can always hold the line at 5 — β for A\'s remaining children becomes 5. Anything that cannot go below 5 no longer matters.',
            },
            {
                step: '03',
                title: 'Cut what cannot beat the ceiling',
                detail: 'D reads D1 = 6, so D can only return 6 or higher — worse than C for MIN. D2 (utility 9) is never read, and D reports its partial 6 upward.',
            },
            {
                step: '04',
                title: 'Cut whole subtrees',
                detail: 'R\'s floor is now 5. E returns 2, so B can only reach 2 or lower — already below the floor — and F\'s entire subtree (F1, F2) is abandoned without a single event.',
            },
        ],
        complexity: [
            { operation: 'Evaluate one move (b children, depth d)', typical: 'O(b^(d/2))', worst: 'O(b^d)' },
            { operation: 'Leaf utilities read', typical: '≈ √(minimax leaves)', worst: 'O(b^d)' },
            { operation: 'Memory for α and β', typical: 'O(d)', worst: 'O(d)' },
        ],
        misconception:
            'Pruning never changes the answer — it only changes how much is read; the move chosen is byte-for-byte the minimax move. The famous "half the tree" saving assumes perfect move ordering — with poor ordering alpha-beta degrades all the way back to reading everything minimax reads.',
        practice:
            'On the showcase tree, mark every node alpha-beta never reads (D2 plus F\'s subtree), count the leaves it does read — the fixture says 5 of 8 — and verify both algorithms return 5 via R → A → C → C2.',
        tryIt: {
            workspaceLabel: 'Open interactive workspace: run Alpha-beta on “Early strength prunes whole subtrees”',
            setup: 'In the graph workspace choose Algorithm = Alpha-beta and Tree = “Early strength prunes whole subtrees”.',
            steps: [
                'Mark the nodes you expect to be pruned before running: D2, plus F’s whole subtree.',
                'Press Run algorithm and step through; pruned branches produce no events at all.',
                'Count the evaluated leaves: 5 of 8, with the answer still 5 via R → A → C → C2.',
                'Switch Algorithm to Minimax on the same tree and confirm the identical value and chosen line.',
                'Compare the two runs’ lengths — same decision, three leaves never read.',
                'For exam questions, open Build your own tree (/workspace/custom), load “Exam example (α-β)” in the Game tree section, and run Alpha-beta: α/β sit beside every explored node and pruned branches turn red, exactly as you would annotate them on paper. Then build your own tree and solve it the same way.',
            ],
        },
        takeaways: [
            'Carry α (MAX’s secured floor) and β (MIN’s ceiling); prune the moment α ≥ β.',
            'Pruning never changes the answer — root value and chosen line match minimax exactly.',
            'Pruned subtrees emit zero evaluation events, as if the branch never existed.',
            'The “half the tree” saving needs good move ordering; poor ordering degrades to minimax’s O(b^d).',
        ],
    },
};

export const graphLessonList: GraphLesson[] = Object.values(graphLessons);

/** Lookup by route param; unknown ids resolve to undefined for the page to redirect. */
export function getGraphLesson(id: string | undefined): GraphLesson | undefined {
    if (!id) return undefined;
    if (!Object.prototype.hasOwnProperty.call(graphLessons, id)) return undefined;
    return graphLessons[id as GraphLessonId];
}
