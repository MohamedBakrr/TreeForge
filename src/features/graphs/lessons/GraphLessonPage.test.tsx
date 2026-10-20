import { render, screen } from '@testing-library/react';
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
            expect(screen.getAllByRole('listitem')).toHaveLength(lesson.walkthrough.length);
            expect(screen.getAllByRole('row')).toHaveLength(lesson.complexity.length + 1);

            const cta = screen.getByRole('link', { name: /Open interactive workspace/ });
            expect(cta.getAttribute('href')).toBe('/workspace/graphs');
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

    it('redirects unknown lesson ids to the learning hub', () => {
        renderLesson('/learn/graphs/not-an-algorithm');
        expect(screen.getByText('Learning hub')).toBeTruthy();
    });
});
