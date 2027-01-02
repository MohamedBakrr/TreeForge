import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspacePage } from './WorkspacePage';

function renderWorkspace() {
    return render(
        <MemoryRouter initialEntries={['/workspace/bst']}>
            <Routes>
                <Route path="/workspace/:treeType" element={<WorkspacePage />} />
            </Routes>
        </MemoryRouter>,
    );
}

beforeEach(() => {
    window.localStorage.clear();
    // jsdom has no ResizeObserver; the canvas only uses it for sizing.
    vi.stubGlobal('ResizeObserver', class {
        observe() { /* no-op */ }
        unobserve() { /* no-op */ }
        disconnect() { /* no-op */ }
    });
});

describe('WorkspacePage settings panel', () => {
    it('keeps controls and inspector in the collapsible side panel', () => {
        renderWorkspace();
        expect(screen.getByRole('heading', { level: 1, name: 'BST workspace' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Insert node' })).toBeTruthy();
        expect(screen.getByText('Node')).toBeTruthy();
        // The free-form tree workspace is linked from the header.
        expect(screen.getByRole('link', { name: 'My own tree' }).getAttribute('href'))
            .toBe('/workspace/custom');

        const toggle = screen.getByRole('button', { name: 'Hide settings' });
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        fireEvent.click(toggle);

        expect(screen.getByRole('button', { name: 'Settings' }).getAttribute('aria-expanded')).toBe('false');
        expect(screen.queryByRole('button', { name: 'Insert node' })).toBeNull();
        // The output sidebar starts closed; its toggle stays on the canvas.
        const outputToggle = screen.getByRole('button', { name: 'Output' });
        expect(outputToggle.getAttribute('aria-expanded')).toBe('false');
        expect(screen.queryByRole('complementary', { name: 'Tree output and trace' })).toBeNull();

        fireEvent.click(outputToggle);
        expect(screen.getByRole('complementary', { name: 'Tree output and trace' })).toBeTruthy();
        expect(screen.getAllByText(/No run yet/).length).toBeGreaterThan(0);

        fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
        expect(screen.getByRole('button', { name: 'Insert node' })).toBeTruthy();
    });

    it('offers BFS/DFS traversal and a choice of search method', () => {
        renderWorkspace();
        const traversal = screen.getByLabelText('Choose traversal order') as HTMLSelectElement;
        const traversalValues = Array.from(traversal.options).map((option) => option.value);
        expect(traversalValues).toContain('bfs');
        expect(traversalValues).toContain('dfs');
        const method = screen.getByLabelText('Choose search method') as HTMLSelectElement;
        const methodValues = Array.from(method.options).map((option) => option.value);
        expect(methodValues).toEqual(
            expect.arrayContaining(['bst', 'bfs', 'dfs', 'inorder', 'preorder', 'postorder', 'levelorder']),
        );
        expect(method.value).toBe('bst');
    });

    it('auto-opens the output sidebar with the trace when a node is inserted', () => {
        const scrollIntoView = vi.fn();
        Element.prototype.scrollIntoView = scrollIntoView;
        renderWorkspace();

        fireEvent.change(screen.getByLabelText('Node value'), { target: { value: '42' } });
        fireEvent.click(screen.getByRole('button', { name: 'Insert node' }));

        // Inserting runs a trace, so the right sidebar opens by itself.
        expect(screen.getByRole('button', { name: 'Hide output' }).getAttribute('aria-expanded'))
            .toBe('true');
        expect(screen.getByRole('complementary', { name: 'Tree output and trace' })).toBeTruthy();
        expect(screen.getByRole('list', { name: 'Trace' })).toBeTruthy();
        expect(screen.getByLabelText('Playback speed')).toBeTruthy();
        // The current step is marked and scrolled into view.
        expect(document.querySelector('li[aria-current="step"]')).toBeTruthy();
        expect(scrollIntoView).toHaveBeenCalledWith(
            expect.objectContaining({ block: 'nearest' }),
        );

        // Hiding it returns the full width to the canvas.
        fireEvent.click(screen.getByRole('button', { name: 'Hide output' }));
        expect(screen.queryByRole('complementary', { name: 'Tree output and trace' })).toBeNull();
        expect(screen.queryByRole('combobox', { name: 'Playback speed' })).toBeNull();
    });

    it('restores traversal choice after a refresh and undoes a reset', () => {
        const first = renderWorkspace();
        fireEvent.change(screen.getByLabelText('Choose traversal order'), { target: { value: 'preorder' } });
        first.unmount();

        renderWorkspace();
        expect((screen.getByLabelText('Choose traversal order') as HTMLSelectElement).value).toBe('preorder');
        expect(screen.getByText(/12 nodes/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Reset tree' }));
        expect(screen.getByText(/0 nodes/)).toBeTruthy();
        fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
        expect(screen.getByText(/12 nodes/)).toBeTruthy();
    });
});
