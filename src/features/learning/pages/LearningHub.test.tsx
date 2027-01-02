import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { graphLessonList } from '../../graphs/lessons/graphLessons';
import { LearningHub } from './LearningHub';

/**
 * Hub contract: four tree chapters, seven graph/game-tree chapters, the CSP
 * chapter, every row
 * deep-linking to its lesson, the four-step lesson flow explained up front,
 * a start-at-lesson-1 entry point, and the workspace CTAs.
 */

function renderHub() {
    return render(
        <MemoryRouter initialEntries={['/learn']}>
            <Routes>
                <Route path="/learn" element={<LearningHub />} />
            </Routes>
        </MemoryRouter>,
    );
}

describe('LearningHub', () => {
    it('lists all four tree chapters with their lesson links', () => {
        const { container } = renderHub();

        for (const id of ['general-tree', 'binary-tree', 'bst', 'avl']) {
            expect(container.querySelector(`a[href="/learn/${id}"]`), id).toBeTruthy();
        }
        expect(screen.getByText('01')).toBeTruthy();
        expect(screen.getByText('04')).toBeTruthy();
    });

    it('lists all seven graph and game-tree chapters', () => {
        const { container } = renderHub();

        expect(screen.getByText('LEARNING GUIDE / 12 CHAPTERS')).toBeTruthy();
        expect(screen.getByRole('heading', { level: 2, name: 'Then follow the search.' })).toBeTruthy();
        expect(graphLessonList).toHaveLength(7);

        for (const lesson of graphLessonList) {
            const link = container.querySelector(`a[href="/learn/graphs/${lesson.id}"]`);
            expect(link, lesson.id).toBeTruthy();
            expect(link?.textContent).toContain(lesson.title);
        }

        // Continuous numbering continues the tree chapters: 05 … 11.
        expect(screen.getByText('05')).toBeTruthy();
        expect(screen.getByText('11')).toBeTruthy();
        // 5 search chapters + 2 game-tree chapters carry the family tags.
        expect(screen.getAllByText('SEARCH')).toHaveLength(5);
        expect(screen.getAllByText('GAME TREES')).toHaveLength(2);
    });

    it('explains the four-step lesson flow and offers a lesson-1 start', () => {
        renderHub();

        expect(screen.getByRole('heading', { level: 2, name: 'Same rhythm, every chapter.' })).toBeTruthy();
        for (const label of ['The idea', 'See an example', 'Try it yourself', 'Key takeaways']) {
            expect(screen.getByRole('heading', { level: 3, name: label })).toBeTruthy();
        }
        expect(
            screen.getByRole('link', { name: /Start with lesson 1: General tree/ }).getAttribute('href'),
        ).toBe('/learn/general-tree');
    });

    it('names the practice workspace on every chapter row', () => {
        const { container } = renderHub();

        const rowText = (href: string) =>
            [...container.querySelectorAll(`a[href="${href}"]`)]
                .map((link) => link.textContent ?? '')
                .find((text) => text.includes('Try it in:'));
        expect(rowText('/learn/general-tree')).toContain('My own tree workspace');
        expect(rowText('/learn/bst')).toContain('BST workspace');
        expect(rowText('/learn/avl')).toContain('AVL workspace');
        expect(rowText('/learn/graphs/dfs')).toContain('graph workspace');
        expect(rowText('/learn/csp')).toContain('CSP workspace');
    });

    it('offers the workspace calls to action', () => {
        renderHub();

        expect(
            screen.getByRole('link', { name: /Open the custom tree workspace/ }).getAttribute('href'),
        ).toBe('/workspace/custom');
        expect(
            screen.getByRole('link', { name: /Open the BST workspace/ }).getAttribute('href'),
        ).toBe('/workspace/bst');
        expect(
            screen.getByRole('link', { name: /Open the graph workspace/ }).getAttribute('href'),
        ).toBe('/workspace/graphs');
        expect(
            screen.getByRole('link', { name: /Open the CSP workspace/ }).getAttribute('href'),
        ).toBe('/workspace/csp');
    });
});
