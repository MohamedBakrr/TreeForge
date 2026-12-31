import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphWorkspacePage } from './GraphWorkspacePage';

/**
 * Workspace contract: algorithm/example pickers, family switching, run
 * validation, playback-driven canvas statuses, and the spoiler-gated result.
 * Fake timers keep auto-play frozen so every step assertion is exact.
 */

function renderWorkspace() {
    return render(
        <MemoryRouter initialEntries={['/workspace/graphs']}>
            <Routes>
                <Route path="/workspace/graphs" element={<GraphWorkspacePage />} />
            </Routes>
        </MemoryRouter>,
    );
}

function click(name: string) {
    fireEvent.click(screen.getByRole('button', { name }));
}

function stepOnce() {
    fireEvent.click(screen.getByRole('button', { name: 'Next trace step' }));
}

function nodeStatus(container: HTMLElement, label: string): string | null {
    return container.querySelector(`g[data-node-label="${label}"]`)?.getAttribute('data-status') ?? null;
}

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

describe('GraphWorkspacePage', () => {
    it('starts with DFS on the diamond and exposes all seven algorithms', () => {
        const { container } = renderWorkspace();

        expect(screen.getByRole('heading', { level: 1, name: 'Watch the frontier move.' })).toBeTruthy();
        for (const name of ['DFS', 'BFS', 'UCS', 'Dijkstra', 'A*', 'Minimax', 'Alpha-beta']) {
            expect(screen.getByRole('button', { name }), name).toBeTruthy();
        }
        expect(screen.getByRole('button', { name: 'DFS' }).getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByRole('button', { name: 'Diamond and tail' }).getAttribute('aria-pressed')).toBe('true');
        expect(screen.queryByRole('button', { name: 'Three-way MIN reply' })).toBeNull();

        expect((screen.getByLabelText('Start') as HTMLSelectElement).value).toBe('A');
        expect((screen.getByLabelText('Goal') as HTMLSelectElement).value).toBe('E');
        expect(nodeStatus(container, 'A')).toBe('idle');

        expect(screen.getByText('No run yet — the summary appears once you press Run algorithm.')).toBeTruthy();
        expect(screen.getByText(/The search tree grows from discovery events/)).toBeTruthy();
        expect(screen.getByText(/No run yet — press Run algorithm to record a trace/)).toBeTruthy();
    });

    it('auto-plays a BFS run and paints the start vertex through its lifecycle', () => {
        const { container } = renderWorkspace();
        click('BFS');
        click('Run algorithm');

        // autoPlay: loading the run starts rolling without pressing Play.
        expect(screen.getByRole('button', { name: 'Pause traversal' })).toBeTruthy();
        expect(screen.getByText(/ready · 0 \/ \d+/)).toBeTruthy();
        expect(nodeStatus(container, 'A')).toBe('idle');

        stepOnce(); // 0: run-started
        stepOnce(); // 1: node-discovered A
        expect(nodeStatus(container, 'A')).toBe('discovered');

        stepOnce(); // 2: frontier-pushed A
        expect(nodeStatus(container, 'A')).toBe('frontier');

        stepOnce(); // 3: frontier-popped A
        expect(nodeStatus(container, 'A')).toBe('current');

        // The occurrence tree grew from the discovery events.
        expect(
            container.querySelector('svg[aria-label="Search tree derived from discovery events"]'),
        ).toBeTruthy();
        expect(
            container.querySelector('svg[aria-label="Graph canvas: Diamond and tail"]'),
        ).toBeTruthy();
    });

    it('reports validation when a goal is required but not selected', () => {
        renderWorkspace();
        click('UCS');

        fireEvent.change(screen.getByLabelText('Goal'), { target: { value: '' } });
        expect(screen.getByText('Required by UCS.')).toBeTruthy();

        click('Run algorithm');
        expect(screen.getByRole('alert').textContent).toContain('Select a goal node to run UCS.');
        expect(screen.getByText(/No run yet — press Run algorithm to record a trace/)).toBeTruthy();
    });

    it('switches family with the algorithm and hides search-only inputs', () => {
        renderWorkspace();
        click('Minimax');

        expect(screen.queryByLabelText('Start')).toBeNull();
        expect(screen.queryByLabelText('Goal')).toBeNull();
        expect(screen.getByRole('button', { name: 'Three-way MIN reply' }).getAttribute('aria-pressed')).toBe('true');
        expect(screen.queryByRole('button', { name: 'Diamond and tail' })).toBeNull();
        expect(screen.getByText('Example tree')).toBeTruthy();

        // Back to search restores the search example defaults.
        click('BFS');
        expect(screen.getByRole('button', { name: 'Diamond and tail' }).getAttribute('aria-pressed')).toBe('true');
        expect((screen.getByLabelText('Start') as HTMLSelectElement).value).toBe('A');
        expect((screen.getByLabelText('Goal') as HTMLSelectElement).value).toBe('E');
    });

    it('moves A* onto an example that carries heuristics', () => {
        renderWorkspace();
        click('A*');

        expect(screen.getByRole('button', { name: 'Fewest hops ≠ cheapest route' }).getAttribute('aria-pressed')).toBe('true');
        expect((screen.getByLabelText('Goal') as HTMLSelectElement).value).toBe('D');

        fireEvent.change(screen.getByLabelText('Goal'), { target: { value: '' } });
        expect(screen.getByText('Required by A*.')).toBeTruthy();
    });

    // Stepping via getByRole re-queries the trace each click; jsdom's ARIA
    // scan over the full page makes this loop ~6s, above the 5s default.
    it('seals the alpha-beta result until the run completes, then shows fixture numbers', () => {
        const { container } = renderWorkspace();
        click('Alpha-beta');
        // The family switch lands on the default game example; this test needs
        // the pruning fixture's exact numbers (root 5, 5/8 leaves, 2 pruned).
        click('Early strength prunes whole subtrees');
        click('Run algorithm');

        // Spoiler gate before any step lands.
        expect(screen.getByText('Playback will report the result when the run completes.')).toBeTruthy();

        let next = screen.getByRole('button', { name: 'Next trace step' }) as HTMLButtonElement;
        let guard = 0;
        while (!next.disabled && guard < 600) {
            fireEvent.click(next);
            next = screen.getByRole('button', { name: 'Next trace step' }) as HTMLButtonElement;
            guard += 1;
        }
        expect(next.disabled).toBe(true);

        expect(screen.getByText('Root value 5')).toBeTruthy();
        expect(screen.getByText('R → A → C → C2')).toBeTruthy();
        expect(screen.getByText('5 of 8 leaves evaluated · 2 branches pruned')).toBeTruthy();

        // Pruned child, unread descendants, propagated root on the game canvas.
        expect(nodeStatus(container, 'D2')).toBe('pruned');
        expect(nodeStatus(container, 'F')).toBe('pruned');
        expect(nodeStatus(container, 'F1')).toBe('unread');
        expect(nodeStatus(container, 'R')).toBe('propagated');

        // Trace: every row rendered, the last row is the current step.
        const rows = Array.from(container.querySelectorAll('ol > li'));
        expect(rows.length).toBeGreaterThan(10);
        const current = container.querySelector('li[aria-current="step"]');
        expect(current).toBe(rows[rows.length - 1]);
    }, 20_000);

    it('converts the example graph to a BFS tree and back without losing it', () => {
        const { container } = renderWorkspace();
        click('Convert to tree');

        expect(screen.getByRole('heading', { name: /BFS spanning tree/ })).toBeTruthy();
        expect(container.querySelector('svg[aria-label^="Converted BFS tree"]')).toBeTruthy();
        expect(container.querySelector('g[data-tree-node="A"][data-root="true"]')).toBeTruthy();
        expect(screen.getByText('Tree edges')).toBeTruthy();
        expect(screen.getByText('Non-tree edges')).toBeTruthy();
        // The diamond leaves at least one classified non-tree edge listed.
        expect(screen.getByLabelText('Non-tree edges')).toBeTruthy();

        // Hiding non-tree edges removes the list and the dashed curves.
        fireEvent.click(screen.getByLabelText('Show non-tree edges in tree view'));
        expect(screen.queryByLabelText('Non-tree edges')).toBeNull();
        expect(container.querySelector('[data-non-tree-edge]')).toBeNull();

        click('Back to graph');
        expect(container.querySelector('svg[aria-label="Graph canvas: Diamond and tail"]')).toBeTruthy();
        expect(screen.queryByRole('heading', { name: /BFS spanning tree/ })).toBeNull();
    });

    it('converts with Kruskal MST and reports the cost', () => {
        renderWorkspace();
        click('MST · Kruskal');
        expect(screen.getByRole('button', { name: 'MST · Kruskal' }).getAttribute('aria-pressed')).toBe('true');
        click('Convert to tree');

        expect(screen.getByRole('heading', { name: /Minimum spanning tree \(Kruskal\)/ })).toBeTruthy();
        expect(screen.getByText('MST cost')).toBeTruthy();
        expect(screen.getAllByText(/would form a cycle/).length).toBeGreaterThan(0);
    });

    it('converts the custom graph too', () => {
        const { container } = renderWorkspace();
        click('Build your own');
        click('DFS tree');
        click('Convert to tree');

        expect(screen.getByRole('heading', { name: /DFS spanning tree/ })).toBeTruthy();
        expect(container.querySelector('svg[aria-label^="Converted DFS tree"]')).toBeTruthy();
        click('Back to graph');
        expect(screen.getByText(/nodes · .* edges · saved on this device/)).toBeTruthy();
    });

    it('hides settings into the side panel while playback stays below the canvas', () => {
        renderWorkspace();
        const toggle = screen.getByRole('button', { name: 'Hide settings' });
        expect(toggle.getAttribute('aria-expanded')).toBe('true');

        fireEvent.click(toggle);
        expect(screen.getByRole('button', { name: 'Settings' }).getAttribute('aria-expanded')).toBe('false');
        // Run setup leaves the accessibility tree; playback/result remain.
        expect(screen.queryByRole('button', { name: 'Run algorithm' })).toBeNull();
        expect(screen.getByText('PLAYBACK')).toBeTruthy();
        expect(screen.getByText('RESULT')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
        expect(screen.getByRole('button', { name: 'Run algorithm' })).toBeTruthy();
    });
});
