import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { GraphLessonPage } from './GraphLessonPage';
import { graphLessonList } from './graphLessons';

function renderLesson(path: string) {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="/learn/graphs/:algoId" element={<GraphLessonPage />} />
                <Route path="/learn" element={<p>Learning hub</p>} />
            </Routes>
        </MemoryRouter>,
    );
}

describe('GraphLessonPage', () => {
    for (const lesson of graphLessonList) {
        it(`renders the ${lesson.title} lesson end to end`, () => {
            renderLesson(`/learn/graphs/${lesson.id}`);

            expect(
                screen.getByRole('heading', { level: 1, name: lesson.title }),
            ).toBeTruthy();
            expect(document.title).toContain(lesson.title);

            expect(
                screen.getByText(lesson.family === 'search' ? 'GRAPH SEARCH / CHAPTER' : 'GAME TREES / CHAPTER'),
            ).toBeTruthy();

            // Diagram derived from the built-in example fixture.
            const diagram = screen.getByRole('img');
            expect((diagram.getAttribute('aria-label') ?? '').length).toBeGreaterThan(0);

            // Core sections all render this lesson's own copy.
            expect(screen.getByText(lesson.rule)).toBeTruthy();
            expect(screen.getByText(lesson.guarantee)).toBeTruthy();
            expect(screen.getByText(lesson.misconception)).toBeTruthy();
            expect(screen.getByText(lesson.practice)).toBeTruthy();
            const walkthrough = screen.getByRole('list', { name: `${lesson.title} walkthrough` });
            expect(within(walkthrough).getAllByRole('listitem')).toHaveLength(lesson.walkthrough.length);
            expect(screen.getAllByRole('row')).toHaveLength(lesson.complexity.length + 1);

            // The four-step flow and the summary render for every chapter.
            for (const heading of ['What defines this algorithm?', 'Read the example, then follow one run.', 'Now run it with your own hands.', 'What to remember.']) {
                expect(screen.getByRole('heading', { name: heading })).toBeTruthy();
            }
            for (const takeaway of lesson.takeaways) {
                expect(screen.getByText(takeaway)).toBeTruthy();
            }
            expect(screen.getByText(lesson.tryIt.setup)).toBeTruthy();
            expect(screen.getAllByRole('checkbox')).toHaveLength(lesson.tryIt.steps.length);

            const cta = screen.getByRole('link', { name: /Open interactive workspace/ });
            expect(cta.getAttribute('href')).toBe('/workspace/graphs');
            expect(cta.textContent).toContain(lesson.tryIt.workspaceLabel);
        });
    }

    it('shows the goal legend on lessons whose example carries a goal', () => {
        renderLesson('/learn/graphs/bfs');
        expect(screen.getByText('dashed ring = goal')).toBeTruthy();
        expect(screen.getByText('filled = start')).toBeTruthy();
    });

    it('shows weight and heuristic legends on weighted lessons', () => {
        renderLesson('/learn/graphs/astar');
        expect(screen.getByText('number on edge = weight')).toBeTruthy();
        expect(screen.getByText('h = estimate to goal')).toBeTruthy();
        expect(screen.getAllByText('h=5').length).toBe(2);
        expect(screen.getByText('h=0')).toBeTruthy();
    });

    it('shows player and utility legends on game lessons', () => {
        renderLesson('/learn/graphs/minimax');
        expect(screen.getAllByText('v=2').length).toBe(2);
        expect(screen.getByText('v=9')).toBeTruthy();
        expect(screen.getByText('MAX / MIN beside node = evaluating player')).toBeTruthy();
    });

    it('shows progress, hub return, and previous/next across the whole guide', () => {
        renderLesson('/learn/graphs/dfs');

        // DFS is lesson 5 of 12, right after the AVL tree chapter.
        expect(screen.getByText(/Lesson 5 of 12/)).toBeTruthy();
        expect(screen.getByRole('progressbar', { name: /lesson 5 of 12/ })).toBeTruthy();
        expect(
            screen.getByRole('link', { name: /Back to the learning guide/ }).getAttribute('href'),
        ).toBe('/learn');
        expect(screen.getByRole('link', { name: /PREVIOUS LESSON.*AVL tree/ }).getAttribute('href')).toBe('/learn/avl');
        expect(
            screen.getByRole('link', { name: /NEXT LESSON.*Breadth-first search/ }).getAttribute('href'),
        ).toBe('/learn/graphs/bfs');
    });

    it('hands over from alpha-beta to the CSP chapter', () => {
        renderLesson('/learn/graphs/alpha-beta');

        expect(screen.getByText(/Lesson 11 of 12/)).toBeTruthy();
        expect(
            screen.getByRole('link', { name: /NEXT LESSON.*Constraint satisfaction/ }).getAttribute('href'),
        ).toBe('/learn/csp');
    });

    it('tracks the try-it checklist interactively', () => {
        renderLesson('/learn/graphs/bfs');

        const boxes = screen.getAllByRole('checkbox');
        expect(screen.getByText(`0 of ${boxes.length} steps done`)).toBeTruthy();
        fireEvent.click(boxes[0]);
        expect(screen.getByText(`1 of ${boxes.length} steps done`)).toBeTruthy();
        for (const box of boxes.slice(1)) fireEvent.click(box);
        expect(screen.getByText(/you ran the idea, not just read it/)).toBeTruthy();
    });

    it('redirects unknown lesson ids to the learning hub', () => {
        renderLesson('/learn/graphs/not-an-algorithm');
        expect(screen.getByText('Learning hub')).toBeTruthy();
    });
});
