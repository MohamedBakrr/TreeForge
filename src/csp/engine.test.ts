import { describe, expect, it } from 'vitest';
import { solveCsp, validateCspProblem, type CspMethod } from './engine';
import { getCspExample, queensProblem, starterCustomCsp } from './examples';

const METHODS: CspMethod[] = ['backtracking', 'forward-checking', 'ac3', 'mac'];

describe('CSP engine — book examples', () => {
    it('AC-3 preprocessing forces the unique book solution V1=B, V2=R, V3=G', () => {
        const example = getCspExample('book-arc-consistency');
        const result = solveCsp(example.problem, {
            method: 'ac3',
            variableOrder: 'input',
            valueOrder: 'listed',
        });
        expect(result.solution).toEqual({ v1: 'B', v2: 'R', v3: 'G' });
        // The book removes G from V1, G from V2, then R from V1.
        const pruned = result.steps.flatMap((step) => step.pruned ?? []);
        expect(pruned).toContainEqual({ variableId: 'v1', value: 'G' });
        expect(pruned).toContainEqual({ variableId: 'v2', value: 'G' });
        expect(pruned).toContainEqual({ variableId: 'v1', value: 'R' });
        expect(result.stats.backtracks).toBe(0);
    });

    it('every method solves the book forward-checking example with V1=B', () => {
        const example = getCspExample('book-forward-checking');
        for (const method of METHODS) {
            const result = solveCsp(example.problem, {
                method,
                variableOrder: 'input',
                valueOrder: 'listed',
            });
            expect(result.solution, method).toEqual({ v1: 'B', v2: 'R', v3: 'G' });
        }
    });

    it('forward checking fails earlier than plain backtracking on the book example', () => {
        const example = getCspExample('book-forward-checking');
        const plain = solveCsp(example.problem, {
            method: 'backtracking',
            variableOrder: 'input',
            valueOrder: 'listed',
        });
        const forward = solveCsp(example.problem, {
            method: 'forward-checking',
            variableOrder: 'input',
            valueOrder: 'listed',
        });
        const conflicts = (result: typeof plain) =>
            result.steps.filter((step) => step.type === 'conflict').length;
        expect(conflicts(forward)).toBeLessThan(conflicts(plain));
        expect(forward.stats.prunedValues).toBeGreaterThan(0);
    });

    it('reports no solution for the arc-consistent two-colour triangle', () => {
        const example = getCspExample('book-unsat-triangle');
        for (const method of METHODS) {
            const result = solveCsp(example.problem, {
                method,
                variableOrder: 'input',
                valueOrder: 'listed',
            });
            expect(result.solution, method).toBeNull();
            expect(result.steps[result.steps.length - 1]?.type).toBe('unsat');
        }
        // AC-3 preprocessing prunes nothing here — that is exactly the
        // book's point. (Forward checking during the search still prunes.)
        const ac3 = solveCsp(example.problem, {
            method: 'ac3',
            variableOrder: 'input',
            valueOrder: 'listed',
        });
        const firstAssign = ac3.steps.findIndex((step) => step.type === 'assign');
        const preprocessingPrunes = ac3.steps
            .slice(0, firstAssign)
            .flatMap((step) => step.pruned ?? []);
        expect(preprocessingPrunes).toHaveLength(0);
    });
});

describe('CSP engine — queens and map colouring', () => {
    it('solves 4-queens with a valid placement under every method', () => {
        for (const method of METHODS) {
            const result = solveCsp(queensProblem(4), {
                method,
                variableOrder: 'input',
                valueOrder: 'listed',
            });
            expect(result.solution, method).not.toBeNull();
            const rows = [1, 2, 3, 4].map((column) => Number(result.solution?.[`q${column}`]));
            expect(new Set(rows).size).toBe(4);
            for (let left = 0; left < 4; left += 1) {
                for (let right = left + 1; right < 4; right += 1) {
                    expect(Math.abs(rows[left] - rows[right])).not.toBe(right - left);
                }
            }
        }
    });

    it('MAC + MRV solves 8-queens in far fewer assignments than plain backtracking', () => {
        const plain = solveCsp(queensProblem(8), {
            method: 'backtracking',
            variableOrder: 'input',
            valueOrder: 'listed',
        });
        const smart = solveCsp(queensProblem(8), {
            method: 'mac',
            variableOrder: 'mrv',
            valueOrder: 'lcv',
        });
        expect(smart.solution).not.toBeNull();
        expect(smart.stats.assignments).toBeLessThan(plain.stats.assignments);
    });

    it('colours the Australia map so neighbours differ', () => {
        const example = getCspExample('map-colouring');
        const result = solveCsp(example.problem, {
            method: 'forward-checking',
            variableOrder: 'mrv',
            valueOrder: 'listed',
        });
        expect(result.solution).not.toBeNull();
        for (const constraint of example.problem.constraints) {
            expect(result.solution?.[constraint.a]).not.toBe(result.solution?.[constraint.b]);
        }
        expect(result.steps.some((step) => step.message.startsWith('MRV picks'))).toBe(true);
    });

    it('steps carry full snapshots that end in singleton domains', () => {
        const result = solveCsp(starterCustomCsp(), {
            method: 'forward-checking',
            variableOrder: 'input',
            valueOrder: 'listed',
        });
        const last = result.steps[result.steps.length - 1];
        expect(last?.type).toBe('solution');
        for (const values of Object.values(last?.domains ?? {})) {
            expect(values).toHaveLength(1);
        }
    });
});

describe('validateCspProblem', () => {
    it('rejects empty problems and empty domains', () => {
        expect(validateCspProblem({ variables: [], constraints: [] })).toMatch(/at least one/);
        expect(validateCspProblem({
            variables: [{ id: 'a', label: 'A', domain: [], x: 0, y: 0 }],
            constraints: [],
        })).toMatch(/empty domain/);
        expect(validateCspProblem(starterCustomCsp())).toBeNull();
    });
});
