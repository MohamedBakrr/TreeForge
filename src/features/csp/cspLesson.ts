/**
 * Learn-section content for the CSP chapter, following the AI301 book
 * chapter on constraint satisfaction: binary CSPs, the constraint graph,
 * N-Queens / Waltz labelling / scheduling / graph colouring / SAT /
 * model-based vision as examples, arc consistency, backtracking, forward
 * checking, and variable/value ordering. The worked example is the book's
 * own three-variable colouring simulation.
 */

export const cspLesson = {
    id: 'csp',
    title: 'Constraint satisfaction',
    subtitle: 'Variables, domains, and constraints — assign every variable a value '
        + 'so no constraint is broken, and let propagation kill dead values early.',
    concept:
        'A binary CSP is described by variables Vi, a domain Di of values for each '
        + 'variable, and constraints on pairs of variables. Draw it as a constraint '
        + 'graph: one node per variable, one edge per constraint. A solution assigns '
        + 'every variable a value from its domain so all constraints hold. The same '
        + 'frame covers N-Queens (one variable per column, values are rows), Waltz '
        + 'line labelling, scheduling with shared resources, graph/map colouring, '
        + 'boolean satisfiability (SAT), and model-based vision — which is why CSP '
        + 'matters, and also why it is hard: SAT is NP-complete, so no method is '
        + 'efficient on every instance.',
    rule: 'A value survives only if every constraint arc gives it a supporting '
        + 'value on the other side — prune the unsupported, then search what remains.',
    guarantee:
        'Backtracking is complete: it finds a solution if one exists and proves '
        + 'none exists otherwise. Arc consistency is necessary but not sufficient — '
        + 'an arc-consistent problem can still have zero solutions (three mutually '
        + 'different variables, two colours) or several. Forward checking and MAC '
        + 'keep completeness while failing earlier.',
    exampleNote:
        'The book’s colouring example: V1 {R, G, B}, V2 {R, G}, V3 {G}, every pair '
        + 'constrained to differ. Watch arc consistency shrink the domains until '
        + 'only one assignment can possibly work.',
    walkthrough: [
        {
            step: '01',
            title: 'Check arc V1–V2',
            detail: 'Every value in V1 has a different partner in V2 (R→G, G→R, B→R or G), '
                + 'and the other way round too. The arc is consistent; nothing changes.',
        },
        {
            step: '02',
            title: 'Arc V1–V3 removes G from V1',
            detail: 'V3 can only be G, so G in V1 has no supporting value across the arc. '
                + 'Delete it: V1 becomes {R, B}.',
        },
        {
            step: '03',
            title: 'Arc V2–V3 removes G from V2',
            detail: 'Same reasoning: V2 becomes {R}. Domains changed, so arcs into V1 and '
                + 'V2 must be rechecked — propagation is a queue, not one pass.',
        },
        {
            step: '04',
            title: 'Rechecking V1–V2 removes R from V1',
            detail: 'V2 is now only {R}, so R in V1 lost its support. V1 becomes {B} and '
                + 'the problem is arc consistent with a forced solution: V1=B, V2=R, V3=G.',
        },
        {
            step: '05',
            title: 'Search confirms what propagation suggested',
            detail: 'With V2 and V3 domains {R, G} instead, plain backtracking tries '
                + 'V1=R, V2=G and only discovers at V3 that both values clash. Forward '
                + 'checking prunes V3 the moment V1 and V2 are assigned, so the same '
                + 'failure is found one level earlier — that is the whole point of FC.',
        },
    ],
    complexity: [
        { operation: 'Backtracking search', typical: 'pruned by constraints', worst: 'O(d^n)' },
        { operation: 'AC-3 propagation', typical: 'O(e·d²) arc revisions', worst: 'O(e·d³)' },
        { operation: 'Forward checking per assignment', typical: 'neighbours only', worst: 'O(degree·d)' },
        { operation: 'Domains + assignment space', typical: 'O(n·d)', worst: 'O(n·d)' },
    ],
    misconception:
        'Arc consistent does not mean solved. The book’s triangle with two colours is '
        + 'fully arc consistent yet has no solution, and another arc-consistent graph '
        + 'has two solutions (BRG and BGR). Propagation narrows the search; only '
        + 'search itself can prove a solution exists — or that none does.',
    practice:
        'V1 {R, G, B}, V2 {R, G}, V3 {R, G}, all pairs different. Run forward checking '
        + 'by hand with V1 = R first: what happens to V2 and V3, and where does the '
        + 'branch fail?',
    practiceAnswer:
        'V1 = R removes R from both neighbours, leaving V2 {G} and V3 {G}. Assigning '
        + 'V2 = G then removes G from V3, wiping it out — the branch fails at V2, '
        + 'before V3 is ever assigned. Plain backtracking would only discover the '
        + 'clash while trying V3’s values.',
    tryIt: {
        workspaceLabel: 'Open interactive workspace: solve the book example',
        setup: 'In the CSP workspace choose Example = “Book example · arc consistency” '
            + 'and Method = “AC-3 first, then backtracking”, then Run solver.',
        steps: [
            'Step through the AC-3 trace and predict each removal before it happens: G from V1, G from V2, then R from V1.',
            'Switch the example to “Book example · backtracking + FC” and run plain Backtracking — count the conflicts at V3.',
            'Run the same example with Forward checking and compare: the failure now shows up as a wiped-out domain, one level earlier.',
            'Open “Book example · arc-consistent, no solution” and confirm AC-3 prunes nothing, yet the solver proves no solution.',
            'Finish on 8-Queens: compare plain backtracking against MAC with MRV and least-constraining value.',
        ],
    },
    takeaways: [
        'Model first: variables, domains, binary constraints, drawn as a constraint graph. Formulation choices (N variables for queens, not N²) change the cost.',
        'Arc consistency deletes values with no support across an arc; recheck arcs whose neighbour changed until nothing moves. An empty domain means no solution.',
        'Backtracking is DFS over assignments, checking against past assignments; forward checking prunes future neighbours so failures surface earlier.',
        'MAC runs AC-3 after every assignment — more propagation per node, far fewer nodes. MRV picks the smallest remaining domain; LCV tries the least-constraining value first.',
        'Exam point: arc consistency is necessary, never sufficient — always be ready to name the two-colour triangle as the counterexample.',
    ],
} as const;
