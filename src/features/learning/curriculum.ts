import { graphLessonList } from '../graphs/lessons/graphLessons';
import { treeLessonList } from './treeLessons';

/**
 * The guide as one ordered path: four tree chapters, the seven graph
 * and game-tree chapters, then constraint satisfaction. The hub list, the per-lesson progress indicator,
 * and the previous/next pager all read this single ordering, so the three
 * can never disagree about what comes after what.
 */

export interface CurriculumEntry {
    /** Stable lesson id, unique across both tracks. */
    id: string;
    title: string;
    /** Route of the lesson page. */
    path: string;
    track: 'trees' | 'graphs' | 'csp';
    trackLabel: string;
}

export const curriculum: CurriculumEntry[] = [
    ...treeLessonList.map((lesson): CurriculumEntry => ({
        id: lesson.id,
        title: lesson.title,
        path: `/learn/${lesson.id}`,
        track: 'trees',
        trackLabel: 'Tree structures',
    })),
    ...graphLessonList.map((lesson): CurriculumEntry => ({
        id: lesson.id,
        title: lesson.title,
        path: `/learn/graphs/${lesson.id}`,
        track: 'graphs',
        trackLabel: lesson.family === 'search' ? 'Graph search' : 'Game trees',
    })),
    {
        id: 'csp',
        title: 'Constraint satisfaction',
        path: '/learn/csp',
        track: 'csp',
        trackLabel: 'Constraint satisfaction',
    },
];

/** The four steps every lesson flows through, in order. */
export const LESSON_SECTIONS = [
    { id: 'idea', step: 'Step 1', label: 'The idea' },
    { id: 'example', step: 'Step 2', label: 'See an example' },
    { id: 'try-it', step: 'Step 3', label: 'Try it yourself' },
    { id: 'takeaways', step: 'Step 4', label: 'Key takeaways' },
] as const;

export interface LessonPosition {
    entry: CurriculumEntry;
    /** Zero-based position in the guide. */
    index: number;
    total: number;
    previous?: CurriculumEntry;
    next?: CurriculumEntry;
}

/** Position and neighbours of a lesson by id; undefined for unknown ids. */
export function getLessonPosition(id: string): LessonPosition | undefined {
    const index = curriculum.findIndex((entry) => entry.id === id);
    if (index === -1) return undefined;
    return {
        entry: curriculum[index],
        index,
        total: curriculum.length,
        previous: index > 0 ? curriculum[index - 1] : undefined,
        next: index < curriculum.length - 1 ? curriculum[index + 1] : undefined,
    };
}
