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

function pickAlgorithm(label: string) {
    const select = screen.getByLabelText('Algorithm') as HTMLSelectElement;
    const option = Array.from(select.options).find((entry) => entry.textContent === label);
    if (!option) throw new Error(`No algorithm option ${label}`);
    fireEvent.change(select, { target: { value: option.value } });
}

function pickExample(label: string) {
    const select = (screen.queryByLabelText('Example graph') ?? screen.getByLabelText('Example tree')) as HTMLSelectElement;
    const option = Array.from(select.options).find((entry) => entry.textContent === label);
    if (!option) throw new Error(`No example option ${label}`);
    fireEvent.change(select, { target: { value: option.value } });
}

function stepOnce() {
    fireEvent.click(screen.getByRole('button', { name: 'Next trace step' }));
}

function nodeStatus(container: HTMLElement, label: string): string | null {
    return container.querySelector(`g[data-node-label="${label}"]`)?.getAttribute('data-status') ?? null;
}

beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

describe('GraphWorkspacePage', () => {
    it('starts with DFS on the diamond and exposes all seven algorithms', () => {
        const { container } = renderWorkspace();

        expect(screen.getByRole('heading', { level: 1, name: 'Graph workspace' })).toBeTruthy();
        const algorithmSelect = screen.getByLabelText('Algorithm') as HTMLSelectElement;
        expect(Array.from(algorithmSelect.options).map((option) => option.textContent))
            .toEqual(['DFS', 'BFS', 'UCS', 'Dijkstra', 'A*', 'Minimax', 'Alpha-beta']);
        expect(algorithmSelect.value).toBe('dfs');
        expect((screen.getByLabelText('Example graph') as HTMLSelectElement).selectedOptions[0]?.textContent)
            .toBe('Diamond and tail');

        expect((screen.getByLabelText('Start') as HTMLSelectElement).value).toBe('A');
        expect((screen.getByLabelText('Goal') as HTMLSelectElement).value).toBe('E');
        expect(nodeStatus(container, 'A')).toBe('idle');

        // The output sidebar starts closed; no bottom dock covers the canvas.
        const outputToggle = screen.getByRole('button', { name: 'Output' });
        expect(outputToggle.getAttribute('aria-expanded')).toBe('false');
        expect(screen.queryByRole('complementary', { name: 'Graph output and trace' })).toBeNull();
        expect(screen.queryByRole('combobox', { name: 'Playback speed' })).toBeNull();

        fireEvent.click(outputToggle);
        expect(screen.getByRole('complementary', { name: 'Graph output and trace' })).toBeTruthy();
        expect(screen.getAllByText(/No run yet/).length).toBeGreaterThan(0);
        expect(screen.getByRole('tab', { name: /Trace/ }).getAttribute('aria-selected')).toBe('true');

        // The discovery tree lives in the sidebar now, behind its tab.
        fireEvent.click(screen.getByRole('tab', { name: 'Discovery' }));
        expect(screen.getByText('DISCOVERY TREE')).toBeTruthy();
        expect(screen.getByText(/one node per discovery/)).toBeTruthy();
    });

    it('auto-plays a BFS run and paints the start vertex through its lifecycle', () => {
        const { container } = renderWorkspace();
        pickAlgorithm('BFS');
        click('Run algorithm');

        // The run auto-opens the right output sidebar.
        expect(screen.getByRole('button', { name: 'Hide output' }).getAttribute('aria-expanded'))
            .toBe('true');
        expect(screen.getByRole('complementary', { name: 'Graph output and trace' })).toBeTruthy();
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

        // Frontier and visited order read out in the sidebar.
        expect(screen.getByRole('list', { name: 'Frontier' })).toBeTruthy();
        expect(screen.getByRole('list', { name: 'Visited so far' })).toBeTruthy();

        // The occurrence tree grew from the discovery events (Discovery tab).
        fireEvent.click(screen.getByRole('tab', { name: 'Discovery' }));
        expect(
            container.querySelector('svg[aria-label="Search tree derived from discovery events"]'),
        ).toBeTruthy();
        expect(
            container.querySelector('svg[aria-label="Graph canvas: Diamond and tail"]'),
        ).toBeTruthy();
    });

    it('reports validation when a goal is required but not selected', () => {
        renderWorkspace();
        pickAlgorithm('UCS');

        fireEvent.change(screen.getByLabelText('Goal'), { target: { value: '' } });
        expect(screen.getByText('Goal required by UCS.')).toBeTruthy();

        click('Run algorithm');
        expect(screen.getByRole('alert').textContent).toContain('Select a goal node to run UCS.');
        // A failed run does not auto-open the output sidebar over the error.
        expect(screen.getByRole('button', { name: 'Output' }).getAttribute('aria-expanded'))
            .toBe('false');
        expect(screen.queryByRole('tab', { name: /Trace/ })).toBeNull();
    });

    it('switches family with the algorithm and hides search-only inputs', () => {
        renderWorkspace();
        pickAlgorithm('Minimax');

        expect(screen.queryByLabelText('Start')).toBeNull();
        expect(screen.queryByLabelText('Goal')).toBeNull();
        expect((screen.getByLabelText('Example tree') as HTMLSelectElement).selectedOptions[0]?.textContent)
            .toBe('Three-way MIN reply');

        // Back to search restores the search example defaults.
        pickAlgorithm('BFS');
        expect((screen.getByLabelText('Example graph') as HTMLSelectElement).selectedOptions[0]?.textContent)
            .toBe('Diamond and tail');
        expect((screen.getByLabelText('Start') as HTMLSelectElement).value).toBe('A');
        expect((screen.getByLabelText('Goal') as HTMLSelectElement).value).toBe('E');
    });

    it('moves A* onto an example that carries heuristics', () => {
        renderWorkspace();
        pickAlgorithm('A*');

        expect((screen.getByLabelText('Example graph') as HTMLSelectElement).selectedOptions[0]?.textContent)
            .toBe('Fewest hops ≠ cheapest route');
        expect((screen.getByLabelText('Goal') as HTMLSelectElement).value).toBe('D');

        fireEvent.change(screen.getByLabelText('Goal'), { target: { value: '' } });
        expect(screen.getByText('Goal required by A*.')).toBeTruthy();
    });

    // Stepping via getByRole re-queries the trace each click; jsdom's ARIA
    // scan over the full page makes this loop ~6s, above the 5s default.
    it('seals the alpha-beta result until the run completes, then shows fixture numbers', () => {
        const { container } = renderWorkspace();
        pickAlgorithm('Alpha-beta');
        // The family switch lands on the default game example; this test needs
        // the pruning fixture's exact numbers (root 5, 5/8 leaves, 2 pruned).
        pickExample('Early strength prunes whole subtrees');
        click('Run algorithm');

        // Spoiler gate before any step lands.
        expect(screen.getByText('Result at the final step.')).toBeTruthy();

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
        // The summary lives in the right output sidebar (auto-opened by
        // converting), not under the canvas.
        const output = screen.getByRole('complementary', { name: 'Graph output and trace' });
        expect(output.textContent).toContain('Tree edges');
        expect(output.textContent).toContain('Non-tree edges');
        expect(screen.getByRole('button', { name: 'Legend: solid tree edge · dashed non-tree' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Back to graph' })).toBeTruthy();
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
        fireEvent.change(screen.getByLabelText('Conversion method'), { target: { value: 'mst' } });
        click('Convert to tree');

        expect(screen.getByRole('heading', { name: /Minimum spanning tree \(Kruskal\)/ })).toBeTruthy();
        expect(screen.getByText('MST cost')).toBeTruthy();
        expect(screen.getAllByText(/would form a cycle/).length).toBeGreaterThan(0);
    });

    it('converts the custom graph too', () => {
        const { container } = renderWorkspace();
        fireEvent.change(screen.getByLabelText('Graph source'), { target: { value: 'custom' } });
        fireEvent.change(screen.getByLabelText('Conversion method'), { target: { value: 'dfs' } });
        click('Convert to tree');

        expect(screen.getByRole('heading', { name: /DFS spanning tree/ })).toBeTruthy();
        expect(container.querySelector('svg[aria-label^="Converted DFS tree"]')).toBeTruthy();
        click('Back to graph');
        expect(screen.getByText(/nodes · .* edges/)).toBeTruthy();
    });

    it('hides settings while playback stays in the right output sidebar', () => {
        renderWorkspace();
        const toggle = screen.getByRole('button', { name: 'Hide settings' });
        expect(toggle.getAttribute('aria-expanded')).toBe('true');

        fireEvent.click(toggle);
        expect(screen.getByRole('button', { name: 'Settings' }).getAttribute('aria-expanded')).toBe('false');
        // Run setup leaves the accessibility tree.
        expect(screen.queryByRole('button', { name: 'Run algorithm' })).toBeNull();

        // Playback/trace open from the canvas toggle, independent of settings.
        fireEvent.click(screen.getByRole('button', { name: 'Output' }));
        expect(screen.getByRole('tab', { name: /Trace/ })).toBeTruthy();
        expect(screen.getByLabelText('Playback speed')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
        expect(screen.getByRole('button', { name: 'Run algorithm' })).toBeTruthy();
    });

    it('restores Build your own + algorithm + tool after a refresh instead of the example', () => {
        const first = renderWorkspace();
        fireEvent.change(screen.getByLabelText('Graph source'), { target: { value: 'custom' } });
        pickAlgorithm('A*');
        fireEvent.click(screen.getByRole('button', { name: 'Add node' }));
        expect(screen.getByText('Your graph')).toBeTruthy();
        first.unmount();

        // Simulated refresh: a fresh mount must land back in the custom
        // editor with A* and the add-node tool, not the default example.
        renderWorkspace();
        expect((screen.getByLabelText('Graph source') as HTMLSelectElement).value).toBe('custom');
        expect((screen.getByLabelText('Algorithm') as HTMLSelectElement).value).toBe('astar');
        expect(screen.getByRole('button', { name: 'Add node' }).getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByText('Your graph')).toBeTruthy();
    });

    it('copy/paste/duplicate/undo shortcuts work in the custom editor', () => {
        const { container } = renderWorkspace();
        fireEvent.change(screen.getByLabelText('Graph source'), { target: { value: 'custom' } });
        const nodeCount = () => container.querySelectorAll('g[data-node-label]').length;
        const before = nodeCount();

        fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
        fireEvent.keyDown(window, { key: 'c', ctrlKey: true });
        fireEvent.keyDown(window, { key: 'v', ctrlKey: true });
        expect(nodeCount()).toBe(before * 2);
        // Pasted copies got unique names.
        expect(container.querySelector('g[data-node-label="A2"]')).toBeTruthy();

        fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
        expect(nodeCount()).toBe(before);
        fireEvent.keyDown(window, { key: 'Z', ctrlKey: true, shiftKey: true });
        expect(nodeCount()).toBe(before * 2);
    });
});
