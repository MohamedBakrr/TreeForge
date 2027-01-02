import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CustomTreeWorkspacePage } from './CustomTreeWorkspacePage';

function renderPage() {
    return render(
        <MemoryRouter initialEntries={['/workspace/custom']}>
            <Routes>
                <Route path="/workspace/custom" element={<CustomTreeWorkspacePage />} />
            </Routes>
        </MemoryRouter>,
    );
}

beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

describe('CustomTreeWorkspacePage', () => {
    it('opens with a non-binary starter tree and adds unlimited children', () => {
        renderPage();
        expect(screen.getByRole('heading', { level: 1, name: 'Build your own tree' })).toBeTruthy();
        // Starter root 10 already has three children (5, 20, 35).
        expect(screen.getByRole('button', { name: 'Select node 10 (root)' })).toBeTruthy();
        expect(screen.getByText(/7 nodes · 1 tree · 3 levels/)).toBeTruthy();

        fireEvent.change(screen.getByLabelText('New node value'), { target: { value: 'hello' } });
        fireEvent.click(screen.getByRole('button', { name: 'Add child to 10' }));
        expect(screen.getByRole('button', { name: 'Select node hello' })).toBeTruthy();
        expect(screen.getByText(/8 nodes/)).toBeTruthy();
        // Persisted for the next visit.
        expect(window.localStorage.getItem('treeforge:custom-tree:v1')).toContain('hello');
    });

    it('selects a node, renames it, reroots at it, and deletes a subtree', () => {
        renderPage();
        fireEvent.click(screen.getByRole('button', { name: 'Select node 20' }));
        fireEvent.change(screen.getByLabelText('Rename selected node'), { target: { value: 'twenty' } });
        fireEvent.click(screen.getByRole('button', { name: 'Rename node' }));
        expect(screen.getByRole('button', { name: 'Select node twenty' })).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Make this the root' }));
        expect(screen.getByRole('button', { name: 'Select node twenty (root)' })).toBeTruthy();
        expect(screen.getByText(/is now the root/)).toBeTruthy();

        // Deleting 5 removes 5, 2, and 7 together.
        fireEvent.click(screen.getByRole('button', { name: 'Select node 5' }));
        fireEvent.click(screen.getByRole('button', { name: 'Delete node and subtree' }));
        expect(screen.queryByRole('button', { name: 'Select node 5' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Select node 2' })).toBeNull();
        expect(screen.getByText(/Deleted 5 and its 2 descendants/)).toBeTruthy();
    });

    it('clears to an empty tree and adds a fresh root', () => {
        renderPage();
        fireEvent.click(screen.getByRole('button', { name: 'Clear tree' }));
        expect(screen.getByText('The tree is empty.')).toBeTruthy();

        fireEvent.change(screen.getByLabelText('New node value'), { target: { value: 'Root' } });
        fireEvent.click(screen.getByRole('button', { name: 'Add root' }));
        expect(screen.getByRole('button', { name: 'Select node Root (root)' })).toBeTruthy();
    });

    it('runs a traversal step by step to the result in the output sidebar', () => {
        renderPage();
        fireEvent.change(screen.getByLabelText('Choose traversal order'), {
            target: { value: 'levelorder' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Run selected traversal' }));

        // The run auto-opens the right output sidebar with playback + trace.
        expect(screen.getByRole('button', { name: 'Hide output' }).getAttribute('aria-expanded'))
            .toBe('true');
        expect(screen.getByRole('complementary', { name: 'Custom tree output and trace' })).toBeTruthy();
        expect(screen.getByRole('list', { name: 'Trace' })).toBeTruthy();
        // Current step message shows in the playback status and the trace row.
        expect(screen.getAllByText('Visit 10 (1 of 7).').length).toBeGreaterThan(0);
        let next = screen.getByRole('button', { name: 'Next step' }) as HTMLButtonElement;
        let guard = 0;
        while (!next.disabled && guard < 20) {
            fireEvent.click(next);
            next = screen.getByRole('button', { name: 'Next step' }) as HTMLButtonElement;
            guard += 1;
        }
        expect(screen.getByLabelText('Traversal result').textContent).toBe('[10, 5, 20, 35, 2, 7, 15]');
    });

    it('searches with BFS by default and reports the comparisons', () => {
        renderPage();
        fireEvent.change(screen.getByLabelText('Value to find'), { target: { value: '15' } });
        fireEvent.click(screen.getByRole('button', { name: 'Run search' }));

        let next = screen.getByRole('button', { name: 'Next step' }) as HTMLButtonElement;
        let guard = 0;
        while (!next.disabled && guard < 20) {
            fireEvent.click(next);
            next = screen.getByRole('button', { name: 'Next step' }) as HTMLButtonElement;
            guard += 1;
        }
        expect(screen.getByText('Found 15')).toBeTruthy();
        expect(screen.getByText(/7 comparisons via BFS/)).toBeTruthy();
    });

    it('offers free-builder tools and BFS/DFS traversal and search methods', () => {
        renderPage();
        // Graph-style editor rail.
        expect(screen.getByRole('button', { name: 'Add node — click the canvas to place it' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Connect parent to child' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Delete node or detach link' })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Add node — click the canvas to place it' }));
        expect(screen.getByText('click to place a node')).toBeTruthy();

        // BFS traversal by name, with the queue visible in the output.
        fireEvent.change(screen.getByLabelText('Choose traversal order'), {
            target: { value: 'bfs' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Run selected traversal' }));
        expect(screen.getByRole('list', { name: 'Queue' })).toBeTruthy();
        let next = screen.getByRole('button', { name: 'Next step' }) as HTMLButtonElement;
        let guard = 0;
        while (!next.disabled && guard < 20) {
            fireEvent.click(next);
            next = screen.getByRole('button', { name: 'Next step' }) as HTMLButtonElement;
            guard += 1;
        }
        expect(screen.getByLabelText('Traversal result').textContent).toBe('[10, 5, 20, 35, 2, 7, 15]');

        // Search by a chosen method: DFS finds 15 deep in the left branch.
        fireEvent.change(screen.getByLabelText('Choose search method'), {
            target: { value: 'dfs' },
        });
        fireEvent.change(screen.getByLabelText('Value to find'), { target: { value: '15' } });
        fireEvent.click(screen.getByRole('button', { name: 'Run search' }));
        next = screen.getByRole('button', { name: 'Next step' }) as HTMLButtonElement;
        guard = 0;
        while (!next.disabled && guard < 20) {
            fireEvent.click(next);
            next = screen.getByRole('button', { name: 'Next step' }) as HTMLButtonElement;
            guard += 1;
        }
        expect(screen.getByText('Found 15')).toBeTruthy();
        expect(screen.getByText(/comparisons via DFS/)).toBeTruthy();
    });

    it('hides settings while the output sidebar stays reachable from the canvas', () => {
        renderPage();
        const toggle = screen.getByRole('button', { name: 'Hide settings' });
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        // Output starts closed, out of the accessibility tree.
        expect(screen.getByRole('button', { name: 'Output' }).getAttribute('aria-expanded'))
            .toBe('false');
        expect(screen.queryByRole('complementary', { name: 'Custom tree output and trace' })).toBeNull();

        fireEvent.click(toggle);
        const reopen = screen.getByRole('button', { name: 'Settings' });
        expect(reopen.getAttribute('aria-expanded')).toBe('false');
        expect(screen.queryByRole('button', { name: 'Run selected traversal' })).toBeNull();

        // Playback/output open from the canvas toggle, independent of settings.
        fireEvent.click(screen.getByRole('button', { name: 'Output' }));
        expect(screen.getByRole('complementary', { name: 'Custom tree output and trace' })).toBeTruthy();
        expect(screen.getByText(/Run a search, traversal, or game tree/)).toBeTruthy();
        expect(screen.getByLabelText('Playback speed')).toBeTruthy();

        fireEvent.click(reopen);
        expect(screen.getByRole('button', { name: 'Run selected traversal' })).toBeTruthy();
    });

    it('restores tool + traversal choice after a refresh, and undo brings back a clear', () => {
        const first = renderPage();
        fireEvent.click(screen.getByRole('button', { name: /Add node — click/ }));
        fireEvent.change(screen.getByLabelText('Choose traversal order'), { target: { value: 'dfs' } });
        first.unmount();

        renderPage();
        expect(screen.getByRole('button', { name: /Add node — click/ }).getAttribute('aria-pressed')).toBe('true');
        expect((screen.getByLabelText('Choose traversal order') as HTMLSelectElement).value).toBe('dfs');

        fireEvent.click(screen.getByRole('button', { name: 'Clear tree' }));
        expect(screen.getByText(/0 nodes/)).toBeTruthy();
        fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
        expect(screen.getByText(/7 nodes/)).toBeTruthy();
    });

    it('loads the exam example and runs alpha-beta to root 11 with pruned branches', () => {
        renderPage();
        fireEvent.click(screen.getByRole('button', { name: 'Load exam alpha-beta example' }));
        expect(screen.getByText(/Exam game tree loaded/)).toBeTruthy();
        expect((screen.getByLabelText('Choose game algorithm') as HTMLSelectElement).value)
            .toBe('alpha-beta');

        fireEvent.click(screen.getByRole('button', { name: 'Run game tree algorithm' }));
        let next = screen.getByRole('button', { name: 'Next step' }) as HTMLButtonElement;
        let guard = 0;
        while (!next.disabled && guard < 120) {
            fireEvent.click(next);
            next = screen.getByRole('button', { name: 'Next step' }) as HTMLButtonElement;
            guard += 1;
        }
        expect(screen.getAllByText(/Root value 11/).length).toBeGreaterThan(0);
        expect(screen.getByText(/Final root α = 11, β = \+∞/)).toBeTruthy();
        expect(screen.getAllByText(/pruned 6 branches/).length).toBeGreaterThan(0);
        // Pruned branch tops are marked on the canvas.
        expect(screen.getAllByRole('button', { name: /\(pruned\)/ }).length).toBeGreaterThan(0);
    }, 30000);

    it('persists game algorithm and root player after a refresh', () => {
        const first = renderPage();
        fireEvent.change(screen.getByLabelText('Choose game algorithm'), { target: { value: 'minimax' } });
        fireEvent.change(screen.getByLabelText('Root player'), { target: { value: 'min' } });
        first.unmount();

        renderPage();
        expect((screen.getByLabelText('Choose game algorithm') as HTMLSelectElement).value)
            .toBe('minimax');
        expect((screen.getByLabelText('Root player') as HTMLSelectElement).value).toBe('min');
    });

    it('lets each game level be set MAX or MIN and persists the choice', () => {
        const first = renderPage();
        // Default: root MAX, level 1 MIN, level 2 MAX (alternating).
        expect(screen.getByRole('button', { name: 'Level 1 is MIN' }).getAttribute('aria-pressed'))
            .toBe('true');
        // Make level 1 MAX too (MAX, MAX, MAX pattern).
        fireEvent.click(screen.getByRole('button', { name: 'Level 1 is MAX' }));
        expect(screen.getByRole('button', { name: 'Level 1 is MAX' }).getAttribute('aria-pressed'))
            .toBe('true');
        first.unmount();

        renderPage();
        expect(screen.getByRole('button', { name: 'Level 1 is MAX' }).getAttribute('aria-pressed'))
            .toBe('true');
        // Reset returns to alternating.
        fireEvent.click(screen.getByRole('button', { name: 'Reset levels to alternating MAX MIN' }));
        expect(screen.getByRole('button', { name: 'Level 1 is MIN' }).getAttribute('aria-pressed'))
            .toBe('true');
    });

    it('adds an empty child with no value typed (game-tree style), leaves get values later', () => {
        renderPage();
        // No value typed: the new node is born empty, not auto-numbered.
        fireEvent.click(screen.getByRole('button', { name: 'Add child to 10' }));
        expect(screen.getByRole('button', { name: 'Select node (empty)' })).toBeTruthy();
        expect(screen.getByText(/8 nodes/)).toBeTruthy();
        // It persists as an empty value for the next visit.
        expect(window.localStorage.getItem('treeforge:custom-tree:v1')).toContain('"value":""');
        // Double-click sets the leaf utility.
        fireEvent.doubleClick(screen.getByRole('button', { name: 'Select node (empty)' }));
        const input = screen.getByLabelText('Node name') as HTMLInputElement;
        expect(input.value).toBe('');
        fireEvent.change(input, { target: { value: '42' } });
        fireEvent.submit(screen.getByTestId('rename-popover'));
        expect(screen.getByRole('button', { name: 'Select node 42' })).toBeTruthy();
    });

    it('double-click renames a node in place', () => {
        renderPage();
        fireEvent.doubleClick(screen.getByRole('button', { name: 'Select node 20' }));
        const input = screen.getByLabelText('Node name') as HTMLInputElement;
        expect(input.value).toBe('20');
        fireEvent.change(input, { target: { value: 'twenty' } });
        fireEvent.submit(screen.getByTestId('rename-popover'));
        expect(screen.getByRole('button', { name: 'Select node twenty' })).toBeTruthy();
        expect(screen.queryByTestId('rename-popover')).toBeNull();
    });
});
