import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { treeLessonList } from '../treeLessons';
import { TreeLessonPage } from './TreeLessonPage';

function renderLesson(path: string) {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="/learn/:treeType" element={<TreeLessonPage />} />
                <Route path="/learn" element={<p>Learning hub</p>} />
            </Routes>
        </MemoryRouter>,
    );
}

describe('TreeLessonPage', () => {
    for (const [index, lesson] of treeLessonList.entries()) {
        it(`renders the ${lesson.title} lesson end to end`, () => {
            renderLesson(`/learn/${lesson.id}`);

            expect(screen.getByRole('heading', { level: 1, name: lesson.title })).toBeTruthy();
            expect(document.title).toContain(lesson.title);
            expect(screen.getByText('TREE STRUCTURES / CHAPTER')).toBeTruthy();
            expect(screen.getByText(new RegExp(`Lesson ${index + 1} of 11`))).toBeTruthy();

            // Step 1: the idea. Step 2: example diagram, walkthrough, costs.
            expect(screen.getByText(lesson.rule)).toBeTruthy();
            expect(screen.getByRole('img', { name: new RegExp(`${lesson.title} example`) })).toBeTruthy();
            const walkthrough = screen.getByRole('list', { name: `${lesson.title} walkthrough` });
            expect(within(walkthrough).getAllByRole('listitem')).toHaveLength(lesson.walkthrough.length);
            expect(screen.getAllByRole('row')).toHaveLength(lesson.complexity.length + 1);

            // Step 3: hands-on checklist plus the right workspace button.
            expect(screen.getByText(lesson.tryIt.setup)).toBeTruthy();
            expect(screen.getAllByRole('checkbox')).toHaveLength(lesson.tryIt.steps.length);
            expect(screen.getByText(lesson.practice)).toBeTruthy();
            const cta = screen.getByRole('link', { name: /Open interactive workspace/ });
            expect(cta.getAttribute('href')).toBe(lesson.tryIt.workspacePath);

            // Step 4: summary and misconception.
            for (const takeaway of lesson.takeaways) {
                expect(screen.getByText(takeaway)).toBeTruthy();
            }
            expect(screen.getByText(lesson.misconception)).toBeTruthy();

            // Return to the hub is always one click away (the first lesson
            // also repeats it as the pager bookend).
            const hubLinks = screen.getAllByRole('link', { name: /Back to the learning guide/ });
            expect(hubLinks.length).toBeGreaterThanOrEqual(1);
            for (const link of hubLinks) {
                expect(link.getAttribute('href')).toBe('/learn');
            }
        });
    }

    it('navigates previous and next through the tree chapters into graphs', () => {
        renderLesson('/learn/avl');

        expect(
            screen.getByRole('link', { name: /PREVIOUS LESSON.*Binary search tree/ }).getAttribute('href'),
        ).toBe('/learn/bst');
        expect(
            screen.getByRole('link', { name: /NEXT LESSON.*Depth-first search/ }).getAttribute('href'),
        ).toBe('/learn/graphs/dfs');
    });

    it('starts the guide at the general tree with a hub bookend', () => {
        renderLesson('/learn/general-tree');

        expect(screen.getByRole('link', { name: /START OF THE GUIDE/ }).getAttribute('href')).toBe('/learn');
        expect(
            screen.getByRole('link', { name: /NEXT LESSON.*Binary tree/ }).getAttribute('href'),
        ).toBe('/learn/binary-tree');
    });

    it('tracks the try-it checklist and reveals the practice answer', () => {
        renderLesson('/learn/bst');

        const boxes = screen.getAllByRole('checkbox');
        expect(screen.getByText(`0 of ${boxes.length} steps done`)).toBeTruthy();
        for (const box of boxes) fireEvent.click(box);
        expect(screen.getByText(`${boxes.length} of ${boxes.length} steps done`)).toBeTruthy();
        expect(screen.getByText(/you ran the idea, not just read it/)).toBeTruthy();

        expect(screen.getByText('Reveal the answer')).toBeTruthy();
        expect(screen.getByText(/50 → go right/)).toBeTruthy();
    });

    it('redirects unknown lesson ids to the learning hub', () => {
        renderLesson('/learn/not-a-tree');
        expect(screen.getByText('Learning hub')).toBeTruthy();
    });
});
