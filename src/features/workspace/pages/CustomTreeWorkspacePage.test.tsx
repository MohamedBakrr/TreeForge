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
        expect(screen.getByText(/7 nodes · 3 levels/)).toBeTruthy();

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

    it('searches in level order and reports the comparisons', () => {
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
        expect(screen.getByText(/7 comparisons in level order/)).toBeTruthy();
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
        expect(screen.getByText(/Run a search or traversal/)).toBeTruthy();
        expect(screen.getByLabelText('Playback speed')).toBeTruthy();

        fireEvent.click(reopen);
        expect(screen.getByRole('button', { name: 'Run selected traversal' })).toBeTruthy();
    });
});
