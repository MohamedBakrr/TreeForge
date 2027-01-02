/**
 * Pure binary-CSP engine: variables, domains, binary constraints, and the
 * solving methods from the AI301 chapter — plain backtracking (DFS over
 * assignments, checking against past assignments), backtracking with
 * forward checking (prune future neighbours), AC-3 arc consistency as
 * preprocessing, and MAC (maintaining arc consistency after every
 * assignment). Variable ordering: input order or MRV (smallest remaining
 * domain, degree tie-break). Value ordering: as listed, or
 * least-constraining value first.
 *
 * A constraint is either `neq` (the two values must differ — graph
 * colouring, custom problems) or `pairs` (an explicit forbidden-pair list —
 * N-Queens, where same row and both diagonals are forbidden). The engine
 * only ever checks `isConsistentPair`, so both kinds share every algorithm.
 *
 * Every run returns an immutable step list; each step carries a full
 * snapshot (assignment + remaining domains) so playback can scrub freely.
 */

export interface CspVariable {
    id: string;
    label: string;
    domain: string[];
    x: number;
    y: number;
}

export interface CspConstraint {
    id: string;
    a: string;
    b: string;
    kind: 'neq' | 'pairs';
    /** Forbidden [valueOfA, valueOfB] pairs; only for kind 'pairs'. */
    forbidden?: Array<[string, string]>;
    /** Short edge label, e.g. '≠' or 'no attack'. */
    label: string;
}

export interface CspProblem {
    variables: CspVariable[];
    constraints: CspConstraint[];
}

export type CspMethod = 'backtracking' | 'forward-checking' | 'ac3' | 'mac';
export type VariableOrder = 'input' | 'mrv';
export type ValueOrder = 'listed' | 'lcv';

export interface CspOptions {
    method: CspMethod;
    variableOrder: VariableOrder;
    valueOrder: ValueOrder;
}

export const CSP_METHOD_LABELS: Record<CspMethod, string> = {
    backtracking: 'Backtracking',
    'forward-checking': 'Backtracking + forward checking',
    ac3: 'AC-3 first, then backtracking',
    mac: 'MAC · AC-3 after every assignment',
};

export type CspStepType =
    | 'start'
    | 'arc'
    | 'prune'
    | 'assign'
    | 'conflict'
    | 'backtrack'
    | 'solution'
    | 'unsat';

export interface CspStep {
    type: CspStepType;
    message: string;
    assignment: Record<string, string>;
    domains: Record<string, string[]>;
    focusVariableId?: string;
    focusArc?: [string, string];
    pruned?: Array<{ variableId: string; value: string }>;
}

export interface CspStats {
    assignments: number;
    backtracks: number;
    prunedValues: number;
    arcChecks: number;
}

export interface CspResult {
    steps: CspStep[];
    solution: Record<string, string> | null;
    stats: CspStats;
    /** True when the step cap stopped the search before it finished. */
    truncated: boolean;
}

/** Playback stays readable; huge searches stop with an honest message. */
export const MAX_CSP_STEPS = 1500;

export function constraintBetween(
    problem: CspProblem,
    a: string,
    b: string,
): CspConstraint | undefined {
    return problem.constraints.find(
        (constraint) =>
            (constraint.a === a && constraint.b === b)
            || (constraint.a === b && constraint.b === a),
    );
}

/** Are `valueA` (for constraint.a) and `valueB` (for constraint.b) compatible? */
export function isConsistentPair(
    constraint: CspConstraint,
    valueA: string,
    valueB: string,
): boolean {
    if (constraint.kind === 'neq') return valueA !== valueB;
    return !(constraint.forbidden ?? []).some(
        ([forbiddenA, forbiddenB]) => forbiddenA === valueA && forbiddenB === valueB,
    );
}

/** Compatibility of `value` for `variableId` against a neighbour's value. */
function consistentWith(
    constraint: CspConstraint,
    variableId: string,
    value: string,
    neighbourValue: string,
): boolean {
    return constraint.a === variableId
        ? isConsistentPair(constraint, value, neighbourValue)
        : isConsistentPair(constraint, neighbourValue, value);
}

export function neighboursOf(problem: CspProblem, variableId: string): string[] {
    const neighbours: string[] = [];
    for (const constraint of problem.constraints) {
        if (constraint.a === variableId) neighbours.push(constraint.b);
        else if (constraint.b === variableId) neighbours.push(constraint.a);
    }
    return neighbours;
}

function labelOf(problem: CspProblem, variableId: string): string {
    return problem.variables.find((variable) => variable.id === variableId)?.label ?? variableId;
}

function formatDomain(values: string[]): string {
    return values.length > 0 ? `{${values.join(', ')}}` : '∅';
}

type Domains = Map<string, string[]>;

function cloneDomains(domains: Domains): Record<string, string[]> {
    const snapshot: Record<string, string[]> = {};
    for (const [id, values] of domains) snapshot[id] = [...values];
    return snapshot;
}

class Solver {
    private readonly problem: CspProblem;
    private readonly options: CspOptions;
    private readonly steps: CspStep[] = [];
    private readonly stats: CspStats = {
        assignments: 0,
        backtracks: 0,
        prunedValues: 0,
        arcChecks: 0,
    };
    truncated = false;

    constructor(problem: CspProblem, options: CspOptions) {
        this.problem = problem;
        this.options = options;
    }

    private push(step: CspStep): void {
        if (this.steps.length >= MAX_CSP_STEPS) {
            this.truncated = true;
            return;
        }
        this.steps.push(step);
    }

    private snapshot(
        type: CspStepType,
        message: string,
        assignment: Map<string, string>,
        domains: Domains,
        extra?: Partial<CspStep>,
    ): void {
        this.push({
            type,
            message,
            assignment: Object.fromEntries(assignment),
            domains: cloneDomains(domains),
            ...extra,
        });
    }

    /**
     * AC-3 over the given domains (mutated in place). Assigned variables
     * keep singleton domains. Returns false when a domain empties.
     * Emits one step per arc revision that prunes, plus a summary step
     * when nothing changed, so the queue behaviour stays visible without
     * flooding the trace with no-op arcs.
     */
    private runAc3(
        assignment: Map<string, string>,
        domains: Domains,
        context: string,
    ): boolean {
        const queue: Array<[string, string]> = [];
        for (const constraint of this.problem.constraints) {
            queue.push([constraint.a, constraint.b], [constraint.b, constraint.a]);
        }
        let prunedAny = false;
        while (queue.length > 0) {
            if (this.truncated) return false;
            const [xi, xj] = queue.shift() as [string, string];
            const constraint = constraintBetween(this.problem, xi, xj);
            if (!constraint) continue;
            this.stats.arcChecks += 1;
            const domainI = domains.get(xi) ?? [];
            const domainJ = domains.get(xj) ?? [];
            const removed = domainI.filter(
                (value) => !domainJ.some((other) => consistentWith(constraint, xi, value, other)),
            );
            if (removed.length === 0) continue;
            prunedAny = true;
            domains.set(xi, domainI.filter((value) => !removed.includes(value)));
            this.stats.prunedValues += removed.length;
            const remaining = domains.get(xi) ?? [];
            this.snapshot(
                'prune',
                `Arc ${labelOf(this.problem, xi)} → ${labelOf(this.problem, xj)}: `
                + `${removed.join(', ')} in ${labelOf(this.problem, xi)} has no supporting value in `
                + `${labelOf(this.problem, xj)} ${formatDomain(domainJ)} — removed. `
                + `${labelOf(this.problem, xi)} is now ${formatDomain(remaining)}.`,
                assignment,
                domains,
                {
                    focusVariableId: xi,
                    focusArc: [xi, xj],
                    pruned: removed.map((value) => ({ variableId: xi, value })),
                },
            );
            if (remaining.length === 0) {
                this.snapshot(
                    'conflict',
                    `${labelOf(this.problem, xi)} has an empty domain — no consistent `
                    + 'assignment can come from here.',
                    assignment,
                    domains,
                    { focusVariableId: xi, focusArc: [xi, xj] },
                );
                return false;
            }
            for (const neighbour of neighboursOf(this.problem, xi)) {
                if (neighbour !== xj) queue.push([neighbour, xi]);
            }
        }
        if (!prunedAny) {
            this.snapshot(
                'arc',
                `${context}: every arc is already consistent — no value lacks support.`,
                assignment,
                domains,
            );
        }
        return true;
    }

    /** Forward checking: prune unassigned neighbours of a fresh assignment. */
    private forwardCheck(
        assignment: Map<string, string>,
        domains: Domains,
        variableId: string,
        value: string,
    ): boolean {
        for (const neighbour of neighboursOf(this.problem, variableId)) {
            if (assignment.has(neighbour)) continue;
            const constraint = constraintBetween(this.problem, variableId, neighbour);
            if (!constraint) continue;
            const before = domains.get(neighbour) ?? [];
            const removed = before.filter(
                (candidate) => !consistentWith(constraint, neighbour, candidate, value),
            );
            if (removed.length === 0) continue;
            domains.set(neighbour, before.filter((candidate) => !removed.includes(candidate)));
            this.stats.prunedValues += removed.length;
            const remaining = domains.get(neighbour) ?? [];
            this.snapshot(
                'prune',
                `Forward checking: ${labelOf(this.problem, variableId)} = ${value} removes `
                + `${removed.join(', ')} from ${labelOf(this.problem, neighbour)} → `
                + `${formatDomain(remaining)}.`,
                assignment,
                domains,
                {
                    focusVariableId: neighbour,
                    focusArc: [neighbour, variableId],
                    pruned: removed.map((entry) => ({ variableId: neighbour, value: entry })),
                },
            );
            if (remaining.length === 0) {
                this.snapshot(
                    'conflict',
                    `${labelOf(this.problem, neighbour)} is wiped out — this branch fails now, `
                    + 'without trying the remaining variables first.',
                    assignment,
                    domains,
                    { focusVariableId: neighbour, focusArc: [neighbour, variableId] },
                );
                return false;
            }
        }
        return true;
    }

    private selectVariable(
        assignment: Map<string, string>,
        domains: Domains,
    ): string | null {
        const unassigned = this.problem.variables
            .map((variable) => variable.id)
            .filter((id) => !assignment.has(id));
        if (unassigned.length === 0) return null;
        if (this.options.variableOrder === 'input') return unassigned[0];
        // MRV: fewest remaining values; ties go to the highest degree.
        return [...unassigned].sort((left, right) => {
            const byDomain = (domains.get(left)?.length ?? 0) - (domains.get(right)?.length ?? 0);
            if (byDomain !== 0) return byDomain;
            return neighboursOf(this.problem, right).length
                - neighboursOf(this.problem, left).length;
        })[0];
    }

    private orderValues(
        variableId: string,
        values: string[],
        assignment: Map<string, string>,
        domains: Domains,
    ): string[] {
        if (this.options.valueOrder === 'listed') return [...values];
        // Least-constraining value: fewest neighbour values ruled out.
        const cost = (value: string): number => {
            let ruledOut = 0;
            for (const neighbour of neighboursOf(this.problem, variableId)) {
                if (assignment.has(neighbour)) continue;
                const constraint = constraintBetween(this.problem, variableId, neighbour);
                if (!constraint) continue;
                for (const candidate of domains.get(neighbour) ?? []) {
                    if (!consistentWith(constraint, neighbour, candidate, value)) ruledOut += 1;
                }
            }
            return ruledOut;
        };
        return [...values].sort((left, right) => cost(left) - cost(right));
    }

    private search(assignment: Map<string, string>, domains: Domains): boolean {
        if (this.truncated) return false;
        if (assignment.size === this.problem.variables.length) return true;
        const variableId = this.selectVariable(assignment, domains);
        if (!variableId) return true;
        const label = labelOf(this.problem, variableId);
        const candidates = this.orderValues(
            variableId,
            domains.get(variableId) ?? [],
            assignment,
            domains,
        );
        if (this.options.variableOrder === 'mrv') {
            this.snapshot(
                'arc',
                `MRV picks ${label} — smallest remaining domain `
                + `${formatDomain(domains.get(variableId) ?? [])}.`,
                assignment,
                domains,
                { focusVariableId: variableId },
            );
        }

        for (const value of candidates) {
            if (this.truncated) return false;
            // Plain backtracking checks against past assignments only.
            const clash = neighboursOf(this.problem, variableId).find((neighbour) => {
                const assigned = assignment.get(neighbour);
                if (assigned === undefined) return false;
                const constraint = constraintBetween(this.problem, variableId, neighbour);
                return constraint
                    ? !consistentWith(constraint, variableId, value, assigned)
                    : false;
            });
            if (clash) {
                this.snapshot(
                    'conflict',
                    `${label} = ${value} clashes with ${labelOf(this.problem, clash)} = `
                    + `${assignment.get(clash)} — rejected without going deeper.`,
                    assignment,
                    domains,
                    { focusVariableId: variableId, focusArc: [variableId, clash] },
                );
                continue;
            }

            const nextAssignment = new Map(assignment);
            nextAssignment.set(variableId, value);
            const nextDomains: Domains = new Map(
                [...domains].map(([id, values]) => [id, [...values]]),
            );
            nextDomains.set(variableId, [value]);
            this.stats.assignments += 1;
            this.snapshot(
                'assign',
                `Assign ${label} = ${value}.`,
                nextAssignment,
                nextDomains,
                { focusVariableId: variableId },
            );

            let alive = true;
            if (this.options.method === 'forward-checking' || this.options.method === 'ac3') {
                alive = this.forwardCheck(nextAssignment, nextDomains, variableId, value);
            } else if (this.options.method === 'mac') {
                alive = this.runAc3(nextAssignment, nextDomains, 'MAC');
            }

            if (alive && this.search(nextAssignment, nextDomains)) {
                // Stash the winning assignment for the final step.
                assignment.clear();
                for (const [id, assigned] of nextAssignment) assignment.set(id, assigned);
                return true;
            }
            if (this.truncated) return false;
            this.stats.backtracks += 1;
            this.snapshot(
                'backtrack',
                `Backtrack: undo ${label} = ${value} and try the next value.`,
                assignment,
                domains,
                { focusVariableId: variableId },
            );
        }
        return false;
    }

    run(): CspResult {
        const assignment = new Map<string, string>();
        const domains: Domains = new Map(
            this.problem.variables.map((variable) => [variable.id, [...variable.domain]]),
        );
        const methodLabel = CSP_METHOD_LABELS[this.options.method];
        this.snapshot(
            'start',
            `${methodLabel} on ${this.problem.variables.length} variables and `
            + `${this.problem.constraints.length} constraints. `
            + (this.options.variableOrder === 'mrv'
                ? 'Variables are picked by MRV.'
                : 'Variables are picked in input order.'),
            assignment,
            domains,
        );

        let alive = true;
        if (this.options.method === 'ac3' || this.options.method === 'mac') {
            alive = this.runAc3(assignment, domains, 'AC-3 preprocessing');
            if (alive && !this.truncated) {
                const reduced = this.problem.variables
                    .map((variable) => `${variable.label} ${formatDomain(domains.get(variable.id) ?? [])}`)
                    .join(' · ');
                this.snapshot(
                    'arc',
                    `Arc consistent. Domains now: ${reduced}. Arc consistency alone does not `
                    + 'guarantee a solution — search still has to confirm one.',
                    assignment,
                    domains,
                );
            }
        }

        const solved = alive && this.search(assignment, domains);
        if (this.truncated) {
            this.steps.push({
                type: 'unsat',
                message: `Stopped after ${MAX_CSP_STEPS} steps — this search is too large to `
                    + 'trace fully. Try forward checking, MAC, or MRV to shrink it.',
                assignment: {},
                domains: cloneDomains(domains),
            });
            return { steps: this.steps, solution: null, stats: this.stats, truncated: true };
        }
        if (solved) {
            const solution = Object.fromEntries(assignment);
            const summary = this.problem.variables
                .map((variable) => `${variable.label} = ${solution[variable.id]}`)
                .join(', ');
            // Final snapshot shows singleton domains for every variable.
            const finalDomains: Domains = new Map(
                this.problem.variables.map((variable) => [variable.id, [solution[variable.id]]]),
            );
            this.snapshot(
                'solution',
                `Solution found: ${summary}. Every constraint is satisfied.`,
                assignment,
                finalDomains,
            );
            return { steps: this.steps, solution, stats: this.stats, truncated: false };
        }
        this.snapshot(
            'unsat',
            'No solution exists — every combination was ruled out by the constraints.',
            new Map(),
            domains,
        );
        return { steps: this.steps, solution: null, stats: this.stats, truncated: false };
    }
}

export function solveCsp(problem: CspProblem, options: CspOptions): CspResult {
    return new Solver(problem, options).run();
}

/** Validate a problem before solving; returns a human error or null. */
export function validateCspProblem(problem: CspProblem): string | null {
    if (problem.variables.length === 0) return 'Add at least one variable first.';
    const ids = new Set<string>();
    for (const variable of problem.variables) {
        if (ids.has(variable.id)) return `Duplicate variable ${variable.label}.`;
        ids.add(variable.id);
        if (variable.domain.length === 0) {
            return `${variable.label} has an empty domain — give it at least one value.`;
        }
    }
    for (const constraint of problem.constraints) {
        if (!ids.has(constraint.a) || !ids.has(constraint.b)) {
            return 'A constraint points at a variable that no longer exists.';
        }
        if (constraint.a === constraint.b) {
            return `${labelOf(problem, constraint.a)} cannot constrain itself.`;
        }
    }
    return null;
}
