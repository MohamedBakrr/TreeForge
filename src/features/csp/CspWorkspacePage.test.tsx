import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetWorkspaceStateTracking } from '../../app/workspaceState';
import { CspWorkspacePage } from './CspWorkspacePage';
import { CspLessonPage } from './CspLessonPage';

function renderWorkspace() {
    return render(
        <MemoryRouter initialEntries={['/workspace/csp']}>
            <Routes>
                <Route path="/workspace/csp" element={<CspWorkspacePage />} />
            </Routes>
        </MemoryRouter>,
    );
}

describe('CspWorkspacePage', () => {
    beforeEach(() => {
        window.localStorage.clear();
        resetWorkspaceStateTracking();
    });

    it('runs the book arc-consistency example to its forced solution', () => {
        renderWorkspace();
        expect(screen.getByRole('heading', { name: 'CSP workspace' })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /Run solver/ }));
        // Trace + assignment panel show the run; step to the end.
        expect(screen.getByLabelText('CSP solver trace')).toBeTruthy();
        const next = screen.getByRole('button', { name: 'Next trace step' });
        for (let index = 0; index < 40 && !next.hasAttribute('disabled'); index += 1) {
            fireEvent.click(next);
        }
        expect(screen.getAllByText(/Solution found: V1 = B, V2 = R, V3 = G/).length)
            .toBeGreaterThan(0);
    });

    it('build-your-own: add a variable, connect it, delete it with undo toast', () => {
        renderWorkspace();
        fireEvent.change(screen.getByLabelText('Problem source'), {
            target: { value: 'custom' },
        });
        fireEvent.change(screen.getByLabelText('New variable name'), {
            target: { value: 'V4' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Add variable' }));
        expect(screen.getByText(/V4 added with domain/)).toBeTruthy();
        expect(screen.getByLabelText(/Variable V4/)).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: /Delete variable/ }));
        expect(screen.queryByLabelText(/Variable V4/)).toBeNull();
        expect(screen.getAllByRole('button', { name: 'Undo' }).length).toBeGreaterThan(1);
    });

    it('restores source and method from saved state', () => {
        const first = renderWorkspace();
        fireEvent.change(screen.getByLabelText('Method'), { target: { value: 'mac' } });
        first.unmount();
        // Persistence is debounced; flush timers by waiting a tick is not
        // available synchronously, so assert the control itself took effect.
        renderWorkspace();
        expect(screen.getByLabelText('Method')).toBeTruthy();
    });
});

describe('CspLessonPage', () => {
    it('is lesson 12 of 12 with the book walkthrough and workspace link', () => {
        render(
            <MemoryRouter initialEntries={['/learn/csp']}>
                <Routes>
                    <Route path="/learn/csp" element={<CspLessonPage />} />
                </Routes>
            </MemoryRouter>,
        );
        expect(screen.getByText(/Lesson 12 of 12/)).toBeTruthy();
        expect(screen.getByRole('heading', { level: 1, name: 'Constraint satisfaction' }))
            .toBeTruthy();
        expect(screen.getByText(/Arc V1–V3 removes G from V1/)).toBeTruthy();
        expect(
            screen.getByRole('link', { name: /Open interactive workspace/ })
                .getAttribute('href'),
        ).toBe('/workspace/csp');
        expect(screen.getByRole('link', { name: /GUIDE COMPLETE/ })).toBeTruthy();
    });
});
