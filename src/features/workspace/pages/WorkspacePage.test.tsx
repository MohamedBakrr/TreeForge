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
        expect(screen.getByRole('heading', { level: 1, name: 'Binary search tree workspace' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Insert node' })).toBeTruthy();
        expect(screen.getByText('INSPECTOR')).toBeTruthy();
        // The free-form tree workspace is linked from the header.
        expect(screen.getByRole('link', { name: 'My own tree' }).getAttribute('href'))
            .toBe('/workspace/custom');

        const toggle = screen.getByRole('button', { name: 'Hide settings' });
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        fireEvent.click(toggle);

        expect(screen.getByRole('button', { name: 'Settings' }).getAttribute('aria-expanded')).toBe('false');
        expect(screen.queryByRole('button', { name: 'Insert node' })).toBeNull();
        // Trace/playback stays under the canvas while settings are hidden.
        expect(screen.getByText('Operation trace')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
        expect(screen.getByRole('button', { name: 'Insert node' })).toBeTruthy();
    });
});
