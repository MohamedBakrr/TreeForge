import { createElement as h } from 'react';
import { ImageResponse } from '@vercel/og';

// Edge function outside Next.js: Vercel's function builder does not
// transform JSX here, so the element tree is built with createElement.
export const config = { runtime: 'edge' };

const lime = '#C4FF68';
const offWhite = '#F2F3EE';
const grey = '#A0A59E';
const edge = '#737871';

const nodes = [
    { x: 905, y: 150, r: 34, value: '50', root: true },
    { x: 790, y: 300, r: 28, value: '30', root: false },
    { x: 1020, y: 300, r: 28, value: '70', root: false },
    { x: 715, y: 450, r: 24, value: '20', root: false },
    { x: 865, y: 450, r: 24, value: '40', root: false },
    { x: 945, y: 450, r: 24, value: '60', root: false },
    { x: 1095, y: 450, r: 24, value: '80', root: false },
];
const edges: Array<[number, number]> = [
    [0, 1],
    [0, 2],
    [1, 3],
    [1, 4],
    [2, 5],
    [2, 6],
];

export default function handler() {
    return new ImageResponse(
        h(
            'div',
            {
                style: {
                    width: '1200px',
                    height: '630px',
                    display: 'flex',
                    position: 'relative',
                    backgroundColor: '#080909',
                    color: offWhite,
                    fontFamily: 'sans-serif',
                },
            },
            h(
                'svg',
                { width: 1200, height: 630, style: { position: 'absolute', top: 0, left: 0 } },
                ...edges.map(([a, b]) =>
                    h('line', {
                        key: `${a}-${b}`,
                        x1: nodes[a].x,
                        y1: nodes[a].y,
                        x2: nodes[b].x,
                        y2: nodes[b].y,
                        stroke: edge,
                        strokeWidth: 3,
                    }),
                ),
                ...nodes.map((node) =>
                    h(
                        'g',
                        { key: node.value },
                        h('circle', {
                            cx: node.x,
                            cy: node.y,
                            r: node.r,
                            fill: node.root ? lime : '#171918',
                            stroke: node.root ? lime : '#555A53',
                            strokeWidth: 3,
                        }),
                        h(
                            'text',
                            {
                                x: node.x,
                                y: node.y + 8,
                                fill: node.root ? '#080909' : offWhite,
                                fontSize: 22,
                                fontWeight: 600,
                                textAnchor: 'middle',
                            },
                            node.value,
                        ),
                    ),
                ),
            ),
            h(
                'div',
                { style: { display: 'flex', flexDirection: 'column', padding: '88px 80px' } },
                h('div', {
                    style: { width: '50px', height: '4px', backgroundColor: lime, marginBottom: '22px' },
                }),
                h(
                    'div',
                    { style: { fontSize: '24px', letterSpacing: '2px', color: grey } },
                    'A VISUAL LAB FOR DATA STRUCTURES',
                ),
                h(
                    'div',
                    {
                        style: {
                            fontSize: '110px',
                            fontWeight: 700,
                            letterSpacing: '-3px',
                            marginTop: '36px',
                        },
                    },
                    'TreeForge',
                ),
                h(
                    'div',
                    {
                        style: {
                            fontSize: '44px',
                            lineHeight: 1.25,
                            marginTop: '28px',
                            maxWidth: '620px',
                        },
                    },
                    'Trees, graph search & game trees, traced step ',
                    h('span', { style: { color: lime } }, 'by step.'),
                ),
                h(
                    'div',
                    {
                        style: {
                            fontSize: '22px',
                            letterSpacing: '1px',
                            color: grey,
                            marginTop: '64px',
                        },
                    },
                    'DFS \u00b7 BFS \u00b7 DIJKSTRA \u00b7 A* \u00b7 MINIMAX \u00b7 ALPHA-BETA',
                ),
            ),
        ),
        { width: 1200, height: 630 },
    );
}
