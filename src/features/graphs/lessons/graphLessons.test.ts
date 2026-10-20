import { describe, expect, it } from 'vitest';
import { GameAlgorithmId, SearchAlgorithmId } from '../../../graphs/core/types';
import { buildGameExample, gameExamples } from '../../../graphs/examples/game-examples';
import { buildExampleGraph, getSearchExample } from '../../../graphs/examples/search-examples';
import { calculateGameTreeLayout } from '../../../visualization/layout/general-tree-layout';
import { GraphLessonId, getGraphLesson, graphLessonList, graphLessons } from './graphLessons';

const searchIds: SearchAlgorithmId[] = ['dfs', 'bfs', 'ucs', 'dijkstra', 'astar'];
const gameIds: GameAlgorithmId[] = ['minimax', 'alpha-beta'];
const allIds: GraphLessonId[] = [...searchIds, ...gameIds];

const textFields = [
    'title',
    'subtitle',
    'concept',
    'rule',
    'guarantee',
    'exampleId',
    'exampleNote',
    'misconception',
    'practice',
] as const;

describe('graphLessons', () => {
    it('covers every algorithm id exactly once', () => {
        expect(Object.keys(graphLessons).sort()).toEqual([...allIds].sort());
        expect(graphLessonList).toHaveLength(allIds.length);
        expect(graphLessonList.map((lesson) => lesson.id).sort()).toEqual([...allIds].sort());
    });

    it('assigns the right family to every algorithm', () => {
        for (const id of searchIds) {
            expect(graphLessons[id].family).toBe('search');
        }
        for (const id of gameIds) {
            expect(graphLessons[id].family).toBe('game');
        }
    });

    it('every lesson carries complete, non-empty content', () => {
        for (const lesson of graphLessonList) {
            for (const field of textFields) {
                expect(lesson[field].trim(), `${lesson.id}.${field}`).not.toBe('');
            }

            expect(lesson.walkthrough.length, `${lesson.id} walkthrough`).toBeGreaterThanOrEqual(3);
            const steps = lesson.walkthrough.map((step) => step.step);
            expect(new Set(steps).size, `${lesson.id} step numbers unique`).toBe(steps.length);
            for (const step of lesson.walkthrough) {
                expect(step.title.trim()).not.toBe('');
                expect(step.detail.trim()).not.toBe('');
            }

            expect(lesson.complexity.length, `${lesson.id} complexity`).toBeGreaterThanOrEqual(3);
            for (const row of lesson.complexity) {
                expect(row.operation.trim()).not.toBe('');
                expect(row.typical.trim()).not.toBe('');
                expect(row.worst.trim()).not.toBe('');
            }
        }
    });

    it('every search lesson points at a buildable search example', () => {
        for (const id of searchIds) {
            const lesson = graphLessons[id];
            const example = getSearchExample(lesson.exampleId);
            expect(example, `${lesson.id} → ${lesson.exampleId}`).toBeDefined();
            if (!example) continue;

            const { idByLabel } = buildExampleGraph(example);
            expect(idByLabel[example.defaultConfig.startLabel], `${lesson.id} start label`).toBeDefined();
            if (example.defaultConfig.goalLabel) {
                expect(idByLabel[example.defaultConfig.goalLabel], `${lesson.id} goal label`).toBeDefined();
            }
        }
    });

    it('every game lesson points at a buildable game example', () => {
        for (const id of gameIds) {
            const lesson = graphLessons[id];
            const example = gameExamples.find((entry) => entry.id === lesson.exampleId);
            expect(example, `${lesson.id} → ${lesson.exampleId}`).toBeDefined();
            if (!example) continue;
            expect(() => buildGameExample(example)).not.toThrow();
        }
    });

    it('game-tree layout places every node over finite coordinates', () => {
        for (const id of gameIds) {
            const example = gameExamples.find((entry) => entry.id === graphLessons[id].exampleId);
            if (!example) continue;
            const { tree } = buildGameExample(example);
            const { positions, width, height } = calculateGameTreeLayout(tree);

            expect(positions.size, `${example.id} positions`).toBe(tree.nodes.length);
            for (const node of tree.nodes) {
                const position = positions.get(node.id);
                expect(position, `${example.id} ${node.label}`).toBeDefined();
                if (!position) continue;
                expect(Number.isFinite(position.x)).toBe(true);
                expect(Number.isFinite(position.y)).toBe(true);
                expect(position.x).toBeGreaterThanOrEqual(0);
                expect(position.x).toBeLessThanOrEqual(width);
                expect(position.y).toBeLessThanOrEqual(height);
            }
            expect(positions.get(tree.rootId)?.depth).toBe(0);
        }
    });

    it('every internal node centres over the span of its children', () => {
        for (const id of gameIds) {
            const example = gameExamples.find((entry) => entry.id === graphLessons[id].exampleId);
            if (!example) continue;
            const { tree } = buildGameExample(example);
            const { positions } = calculateGameTreeLayout(tree);

            for (const node of tree.nodes) {
                if (node.childrenIds.length === 0) continue;
                const parentX = positions.get(node.id)?.x;
                const childXs = node.childrenIds.map((childId) => positions.get(childId)?.x ?? Number.NaN);
                expect(parentX).toBeGreaterThanOrEqual(Math.min(...childXs) - 0.001);
                expect(parentX).toBeLessThanOrEqual(Math.max(...childXs) + 0.001);
            }
        }
    });
});

describe('getGraphLesson', () => {
    it('returns the lesson for each known id', () => {
        for (const id of allIds) {
            expect(getGraphLesson(id)?.id).toBe(id);
        }
    });

    it('returns undefined for unknown or hostile ids', () => {
        expect(getGraphLesson('nope')).toBeUndefined();
        expect(getGraphLesson('constructor')).toBeUndefined();
        expect(getGraphLesson('toString')).toBeUndefined();
        expect(getGraphLesson('')).toBeUndefined();
        expect(getGraphLesson(undefined)).toBeUndefined();
    });
});
