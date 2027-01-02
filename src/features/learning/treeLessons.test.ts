import { describe, expect, it } from 'vitest';
import { curriculum, getLessonPosition } from './curriculum';
import { getTreeLesson, treeLessonList, treeLessons } from './treeLessons';

const treeIds = ['general-tree', 'binary-tree', 'bst', 'avl'];

// The only workspace routes the router serves for trees and graphs.
const workspaceRoutes = ['/workspace/custom', '/workspace/bst', '/workspace/avl', '/workspace/graphs'];

describe('treeLessons', () => {
    it('covers the four tree chapters in guide order', () => {
        expect(treeLessonList.map((lesson) => lesson.id)).toEqual(treeIds);
        expect(Object.keys(treeLessons)).toEqual(treeIds);
    });

    it('every chapter carries the full idea → example → try → takeaways flow', () => {
        for (const lesson of treeLessonList) {
            for (const field of ['title', 'subtitle', 'summary', 'principle', 'concept', 'rule', 'exampleNote', 'misconception', 'practice', 'practiceAnswer'] as const) {
                expect(lesson[field].trim(), `${lesson.id}.${field}`).not.toBe('');
            }
            expect(lesson.nodes.length, `${lesson.id} diagram nodes`).toBeGreaterThan(0);
            expect(lesson.edges.length, `${lesson.id} diagram edges`).toBe(lesson.nodes.length - 1);
            expect(lesson.walkthrough.length, `${lesson.id} walkthrough`).toBeGreaterThanOrEqual(3);
            expect(lesson.complexity.length, `${lesson.id} complexity`).toBeGreaterThanOrEqual(3);
            expect(lesson.tryIt.steps.length, `${lesson.id} tryIt steps`).toBeGreaterThanOrEqual(3);
            expect(lesson.takeaways.length, `${lesson.id} takeaways`).toBeGreaterThanOrEqual(3);
            for (const text of [...lesson.tryIt.steps, ...lesson.takeaways]) {
                expect(text.trim()).not.toBe('');
            }
        }
    });

    it('every chapter practices in a real workspace route', () => {
        const expected: Record<string, string> = {
            'general-tree': '/workspace/custom',
            'binary-tree': '/workspace/custom',
            bst: '/workspace/bst',
            avl: '/workspace/avl',
        };
        for (const lesson of treeLessonList) {
            expect(workspaceRoutes).toContain(lesson.tryIt.workspacePath);
            expect(lesson.tryIt.workspacePath, lesson.id).toBe(expected[lesson.id]);
            expect(lesson.tryIt.workspaceLabel).toContain('Open interactive workspace');
            expect(lesson.tryIt.setup.trim()).not.toBe('');
        }
    });

    it('getTreeLesson resolves known ids and rejects unknown or hostile ones', () => {
        for (const id of treeIds) {
            expect(getTreeLesson(id)?.id).toBe(id);
        }
        expect(getTreeLesson('graphs')).toBeUndefined();
        expect(getTreeLesson('constructor')).toBeUndefined();
        expect(getTreeLesson('')).toBeUndefined();
        expect(getTreeLesson(undefined)).toBeUndefined();
    });
});

describe('curriculum', () => {
    it('orders all twelve lessons: trees, graph/game-tree chapters, then CSP', () => {
        expect(curriculum).toHaveLength(12);
        expect(curriculum.map((entry) => entry.id)).toEqual([
            'general-tree',
            'binary-tree',
            'bst',
            'avl',
            'dfs',
            'bfs',
            'ucs',
            'dijkstra',
            'astar',
            'minimax',
            'alpha-beta',
            'csp',
        ]);
        expect(new Set(curriculum.map((entry) => entry.path)).size).toBe(12);
    });

    it('links neighbours across the tree/graph boundary', () => {
        const avl = getLessonPosition('avl');
        expect(avl?.index).toBe(3);
        expect(avl?.total).toBe(12);
        expect(avl?.previous?.path).toBe('/learn/bst');
        expect(avl?.next?.path).toBe('/learn/graphs/dfs');

        const dfs = getLessonPosition('dfs');
        expect(dfs?.previous?.path).toBe('/learn/avl');
        expect(dfs?.next?.path).toBe('/learn/graphs/bfs');
    });

    it('bookends the guide: no previous at the start, no next at the end', () => {
        expect(getLessonPosition('general-tree')?.previous).toBeUndefined();
        expect(getLessonPosition('general-tree')?.next?.id).toBe('binary-tree');
        expect(getLessonPosition('alpha-beta')?.next?.id).toBe('csp');
        expect(getLessonPosition('alpha-beta')?.previous?.id).toBe('minimax');
        expect(getLessonPosition('csp')?.next).toBeUndefined();
        expect(getLessonPosition('csp')?.entry.path).toBe('/learn/csp');
        expect(getLessonPosition('nope')).toBeUndefined();
    });
});
