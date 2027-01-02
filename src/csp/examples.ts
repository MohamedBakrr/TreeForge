import type { CspConstraint, CspProblem, CspVariable } from './engine';

/**
 * Built-in CSP examples. The first three adapt the worked examples from the
 * AI301 book chapter on constraint satisfaction (graph colouring with
 * variables V1–V3): the arc-consistency simulation, the backtracking /
 * forward-checking simulation, and the arc-consistent-but-unsatisfiable
 * triangle the book uses to show AC alone is not enough. Domains are the
 * ones the book's step-by-step text implies (the figures themselves are
 * images). N-Queens uses the book's better formulation: one variable per
 * column, values are rows. Map colouring is the book's regions example,
 * drawn as Australia with three colours.
 */

export interface CspExample {
    id: string;
    title: string;
    /** One line: what this example teaches. */
    note: string;
    problem: CspProblem;
    /** Queens board size when this example is N-Queens. */
    boardSize?: number;
}

function variable(
    id: string,
    label: string,
    domain: string[],
    x: number,
    y: number,
): CspVariable {
    return { id, label, domain, x, y };
}

function neq(a: string, b: string): CspConstraint {
    return { id: `${a}-${b}`, a, b, kind: 'neq', label: '≠' };
}

function triangle(
    domains: [string[], string[], string[]],
): CspProblem {
    return {
        variables: [
            variable('v1', 'V1', domains[0], 300, 110),
            variable('v2', 'V2', domains[1], 150, 330),
            variable('v3', 'V3', domains[2], 450, 330),
        ],
        constraints: [neq('v1', 'v2'), neq('v1', 'v3'), neq('v2', 'v3')],
    };
}

/** N-Queens: variable per column, value = row, forbidden = same row/diagonal. */
export function queensProblem(size: number): CspProblem {
    const rows = Array.from({ length: size }, (_, index) => String(index + 1));
    const variables = Array.from({ length: size }, (_, column) =>
        variable(
            `q${column + 1}`,
            `Q${column + 1}`,
            rows,
            90 + column * (420 / Math.max(size - 1, 1)),
            column % 2 === 0 ? 120 : 320,
        ));
    const constraints: CspConstraint[] = [];
    for (let left = 0; left < size; left += 1) {
        for (let right = left + 1; right < size; right += 1) {
            const forbidden: Array<[string, string]> = [];
            for (const rowA of rows) {
                for (const rowB of rows) {
                    const a = Number(rowA);
                    const b = Number(rowB);
                    if (a === b || Math.abs(a - b) === right - left) {
                        forbidden.push([rowA, rowB]);
                    }
                }
            }
            constraints.push({
                id: `q${left + 1}-q${right + 1}`,
                a: `q${left + 1}`,
                b: `q${right + 1}`,
                kind: 'pairs',
                forbidden,
                label: 'no attack',
            });
        }
    }
    return { variables, constraints };
}

const COLOURS = ['R', 'G', 'B'];

export const cspExamples: CspExample[] = [
    {
        id: 'book-arc-consistency',
        title: 'Book example · arc consistency',
        note: 'The chapter’s AC simulation: V1 {R,G,B}, V2 {R,G}, V3 {G}, all different. '
            + 'AC-3 alone forces the unique solution V1=B, V2=R, V3=G.',
        problem: triangle([['R', 'G', 'B'], ['R', 'G'], ['G']]),
    },
    {
        id: 'book-forward-checking',
        title: 'Book example · backtracking + FC',
        note: 'The chapter’s search simulation: V1 {R,G,B}, V2 {R,G}, V3 {R,G}. Plain '
            + 'backtracking discovers failures late; forward checking fails earlier.',
        problem: triangle([['R', 'G', 'B'], ['R', 'G'], ['R', 'G']]),
    },
    {
        id: 'book-unsat-triangle',
        title: 'Book example · arc-consistent, no solution',
        note: 'Three mutually different variables but only two colours: every arc is '
            + 'consistent, yet no solution exists — AC is necessary, not sufficient.',
        problem: triangle([['R', 'G'], ['R', 'G'], ['R', 'G']]),
    },
    {
        id: 'map-colouring',
        title: 'Map colouring · Australia, 3 colours',
        note: 'Regions are variables, colours are values, neighbours must differ. '
            + 'Try MRV and watch the most constrained region go first.',
        problem: {
            variables: [
                variable('wa', 'WA', COLOURS, 110, 190),
                variable('nt', 'NT', COLOURS, 265, 130),
                variable('sa', 'SA', COLOURS, 285, 300),
                variable('q', 'Q', COLOURS, 450, 170),
                variable('nsw', 'NSW', COLOURS, 470, 320),
                variable('v', 'V', COLOURS, 430, 430),
                variable('t', 'T', COLOURS, 500, 520),
            ],
            constraints: [
                neq('wa', 'nt'), neq('wa', 'sa'), neq('nt', 'sa'), neq('nt', 'q'),
                neq('sa', 'q'), neq('sa', 'nsw'), neq('sa', 'v'), neq('q', 'nsw'),
                neq('nsw', 'v'),
            ],
        },
    },
    {
        id: 'queens-4',
        title: 'N-Queens · 4 queens',
        note: 'One variable per column, values are rows; constraints forbid shared rows '
            + 'and diagonals. The board under the canvas mirrors every step.',
        problem: queensProblem(4),
        boardSize: 4,
    },
    {
        id: 'queens-8',
        title: 'N-Queens · 8 queens',
        note: 'The classic board. Plain backtracking thrashes — compare its step count '
            + 'with forward checking, MAC, and MRV.',
        problem: queensProblem(8),
        boardSize: 8,
    },
];

export function getCspExample(id: string): CspExample {
    return cspExamples.find((example) => example.id === id) ?? cspExamples[0];
}

/** Starter problem for Build your own: a small colouring triangle to edit. */
export function starterCustomCsp(): CspProblem {
    return {
        variables: [
            variable('a', 'A', ['R', 'G', 'B'], 300, 120),
            variable('b', 'B', ['R', 'G', 'B'], 160, 340),
            variable('c', 'C', ['R', 'G', 'B'], 440, 340),
        ],
        constraints: [neq('a', 'b'), neq('b', 'c')],
    };
}
