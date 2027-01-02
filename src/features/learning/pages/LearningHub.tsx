import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SeoHead } from '../../../app/SeoHead';
import { SiteFooter, SiteHeader } from '../../../app/SiteChrome';
import { graphLessonList } from '../../graphs/lessons/graphLessons';
import { LESSON_SECTIONS } from '../curriculum';
import { treeLessonList } from '../treeLessons';

/**
 * The guide’s front door: twelve chapters in one order (trees, then graph
 * search and game trees, then constraint satisfaction), each following the
 * same flow — the idea, a worked
 * example, a hands-on workspace run, and key takeaways. Lesson data comes
 * from the same modules the lesson pages render.
 */

const WORKSPACE_NAMES: Record<string, string> = {
    '/workspace/custom': 'My own tree workspace',
    '/workspace/bst': 'BST workspace',
    '/workspace/avl': 'AVL workspace',
    '/workspace/graphs': 'graph workspace',
    '/workspace/csp': 'CSP workspace',
};

const FLOW_DESCRIPTIONS: Record<(typeof LESSON_SECTIONS)[number]['id'], string> = {
    idea: 'The one rule that defines the structure or algorithm, and what it guarantees.',
    example: 'A diagram and a step-by-step walkthrough of one concrete run.',
    'try-it': 'A short checklist to run the same idea yourself in the interactive workspace.',
    takeaways: 'The points worth remembering, plus the misconception to avoid.',
};

export function LearningHub() {
    const firstLesson = treeLessonList[0];

    return (
        <div className="min-h-screen bg-main-bg text-text-primary">
            <SeoHead
                title="Tree, Graph, Game Tree & CSP Learning Guide | TreeForge"
                description="Twelve visual chapters: trees and AVL balancing, graph-search algorithms — DFS, BFS, UCS, Dijkstra, A* — game trees with minimax and alpha-beta, and constraint satisfaction with AC-3 and forward checking."
                path="/learn"
            />
            <SiteHeader />

            <main className="mx-auto max-w-[1120px] px-[var(--page-gutter)] pb-20 pt-14 md:pt-20">
                <header className="grid gap-6 border-b border-border-main pb-10 md:grid-cols-[1fr_0.7fr] md:items-end">
                    <div>
                        <p className="tf-eyebrow text-accent-lime">LEARNING GUIDE / 12 CHAPTERS</p>
                        <h1 className="mt-4 max-w-[11ch] text-5xl tracking-[-0.06em] md:text-7xl">Start with the structure.</h1>
                    </div>
                    <div>
                        <p className="max-w-lg text-base leading-7 text-text-secondary">
                            Move from flexible parent-child relationships to balanced search, then into graph traversal,
                            game trees, and constraint satisfaction. Each chapter explains what the algorithm
                            guarantees—and what it does not.
                        </p>
                        <Link to={`/learn/${firstLesson.id}`} className="tf-button tf-button-primary mt-6">
                            Start with lesson 1: {firstLesson.title} <ArrowRight aria-hidden="true" size={16} />
                        </Link>
                    </div>
                </header>

                <section aria-labelledby="how-lessons-flow-title" className="border-b border-border-main py-10">
                    <p className="tf-eyebrow">HOW EVERY LESSON FLOWS</p>
                    <h2 id="how-lessons-flow-title" className="mt-3 text-3xl tracking-[-0.045em]">Same rhythm, every chapter.</h2>
                    <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                        {LESSON_SECTIONS.map((section) => (
                            <li key={section.id} className="border-l-2 border-accent-lime pl-4">
                                <p className="font-mono text-[11px] text-accent-lime">{section.step.toUpperCase()}</p>
                                <h3 className="mt-2 text-lg font-medium tracking-tight">{section.label}</h3>
                                <p className="mt-1 text-sm leading-6 text-text-secondary">{FLOW_DESCRIPTIONS[section.id]}</p>
                            </li>
                        ))}
                    </ol>
                    <p className="mt-6 max-w-2xl text-sm leading-6 text-text-muted">
                        Follow the chapters in order — each one builds on the last — or jump straight to the topic you need.
                        Every lesson ends with previous/next links, so the path never dead-ends.
                    </p>
                </section>

                <ol className="mt-3" aria-label="Tree structure chapters">
                    {treeLessonList.map((lesson, index) => (
                        <li key={lesson.id} id={lesson.id} className="border-b border-border-main">
                            <Link
                                to={`/learn/${lesson.id}`}
                                className="group grid gap-3 py-6 transition-colors sm:grid-cols-[4rem_1fr_1fr_auto] sm:items-center sm:gap-6"
                            >
                                <span className="font-mono text-xs text-text-muted">{String(index + 1).padStart(2, '0')}</span>
                                <span className="text-xl font-medium tracking-tight text-text-primary transition-colors group-hover:text-accent-lime md:text-2xl">
                                    {lesson.title}
                                </span>
                                <span className="max-w-md text-sm leading-6 text-text-secondary">
                                    {lesson.summary}
                                    <span className="mt-1 block font-mono text-[11px] text-text-muted">
                                        Try it in: {WORKSPACE_NAMES[lesson.tryIt.workspacePath] ?? lesson.tryIt.workspacePath}
                                    </span>
                                </span>
                                <span className="inline-flex items-center gap-3 text-xs text-text-muted sm:justify-self-end">
                                    <span className="hidden font-mono sm:inline">{lesson.principle}</span>
                                    <ArrowRight aria-hidden="true" size={17} className="transition-transform group-hover:translate-x-1 group-hover:text-accent-lime" />
                                </span>
                            </Link>
                        </li>
                    ))}
                </ol>

                <section aria-labelledby="graph-chapters-title" className="mt-16">
                    <div className="grid gap-6 border-t border-border-main pt-8 md:grid-cols-[1fr_0.7fr] md:items-end">
                        <div>
                            <p className="tf-eyebrow text-accent-lime">GRAPH & GAME-TREE CHAPTERS / 07</p>
                            <h2 id="graph-chapters-title" className="mt-4 max-w-[16ch] text-3xl tracking-[-0.045em] md:text-4xl">
                                Then follow the search.
                            </h2>
                        </div>
                        <p className="max-w-lg text-sm leading-6 text-text-secondary">
                            Seven chapters on searching and playing: the one rule each algorithm follows, the guarantee
                            it earns, and the intuition that breaks. Every chapter feeds the same built-in example the
                            workspace runs.
                        </p>
                    </div>
                    <ol className="mt-3" aria-label="Graph and game-tree chapters">
                        {graphLessonList.map((lesson, index) => (
                            <li key={lesson.id} id={`graph-${lesson.id}`} className="border-b border-border-main">
                                <Link
                                    to={`/learn/graphs/${lesson.id}`}
                                    className="group grid gap-3 py-6 transition-colors sm:grid-cols-[4rem_1fr_1fr_auto] sm:items-center sm:gap-6"
                                >
                                    <span className="font-mono text-xs text-text-muted">{String(index + treeLessonList.length + 1).padStart(2, '0')}</span>
                                    <span className="text-xl font-medium tracking-tight text-text-primary transition-colors group-hover:text-accent-lime md:text-2xl">
                                        {lesson.title}
                                    </span>
                                    <span className="max-w-md text-sm leading-6 text-text-secondary">
                                        {lesson.subtitle}
                                        <span className="mt-1 block font-mono text-[11px] text-text-muted">
                                            Try it in: {WORKSPACE_NAMES['/workspace/graphs']}
                                        </span>
                                    </span>
                                    <span className="inline-flex items-center gap-3 text-xs text-text-muted sm:justify-self-end">
                                        <span className="hidden font-mono sm:inline">{lesson.family === 'search' ? 'SEARCH' : 'GAME TREES'}</span>
                                        <ArrowRight aria-hidden="true" size={17} className="transition-transform group-hover:translate-x-1 group-hover:text-accent-lime" />
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ol>
                </section>

                <section aria-labelledby="csp-chapter-title" className="mt-16">
                    <div className="grid gap-6 border-t border-border-main pt-8 md:grid-cols-[1fr_0.7fr] md:items-end">
                        <div>
                            <p className="tf-eyebrow text-accent-lime">CONSTRAINT SATISFACTION / 01</p>
                            <h2 id="csp-chapter-title" className="mt-4 max-w-[16ch] text-3xl tracking-[-0.045em] md:text-4xl">
                                Then satisfy every constraint.
                            </h2>
                        </div>
                        <p className="max-w-lg text-sm leading-6 text-text-secondary">
                            Variables, domains, and constraints: arc consistency prunes the
                            impossible, backtracking and forward checking search what remains —
                            on the book’s colouring example and N-Queens.
                        </p>
                    </div>
                    <ol className="mt-3" aria-label="Constraint satisfaction chapter">
                        <li id="csp" className="border-b border-border-main">
                            <Link
                                to="/learn/csp"
                                className="group grid gap-3 py-6 transition-colors sm:grid-cols-[4rem_1fr_1fr_auto] sm:items-center sm:gap-6"
                            >
                                <span className="font-mono text-xs text-text-muted">12</span>
                                <span className="text-xl font-medium tracking-tight text-text-primary transition-colors group-hover:text-accent-lime md:text-2xl">
                                    Constraint satisfaction
                                </span>
                                <span className="max-w-md text-sm leading-6 text-text-secondary">
                                    Assign every variable so no constraint breaks — AC-3, backtracking, forward checking, MAC.
                                    <span className="mt-1 block font-mono text-[11px] text-text-muted">
                                        Try it in: {WORKSPACE_NAMES['/workspace/csp']}
                                    </span>
                                </span>
                                <span className="inline-flex items-center gap-3 text-xs text-text-muted sm:justify-self-end">
                                    <span className="hidden font-mono sm:inline">CSP</span>
                                    <ArrowRight aria-hidden="true" size={17} className="transition-transform group-hover:translate-x-1 group-hover:text-accent-lime" />
                                </span>
                            </Link>
                        </li>
                    </ol>
                </section>

                <div className="mt-14 grid gap-6 border-t border-border-main pt-8 md:grid-cols-[1fr_1fr]">
                    <div>
                        <p className="tf-eyebrow">A NOTE ON THE WORKSPACES</p>
                        <h2 className="mt-3 max-w-[15ch] text-3xl tracking-[-0.045em]">Concepts first. Experiment next.</h2>
                    </div>
                    <div className="flex flex-col items-start justify-between gap-5">
                        <p className="max-w-lg text-sm leading-6 text-text-secondary">
                            Every chapter now ends in a hands-on run: general and binary trees are built by hand in the
                            custom tree workspace, BST and AVL have their own insertion workspaces, each graph and
                            game-tree chapter names the exact algorithm and built-in example to select in the graph
                            workspace, and the CSP chapter solves its book example in the CSP workspace.
                        </p>
                        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                            <Link to="/workspace/custom" className="inline-flex items-center gap-2 text-sm font-medium text-accent-lime hover:text-accent-lime-hover">
                                Open the custom tree workspace <ArrowRight aria-hidden="true" size={15} />
                            </Link>
                            <Link to="/workspace/bst" className="inline-flex items-center gap-2 text-sm font-medium text-accent-lime hover:text-accent-lime-hover">
                                Open the BST workspace <ArrowRight aria-hidden="true" size={15} />
                            </Link>
                            <Link to="/workspace/graphs" className="inline-flex items-center gap-2 text-sm font-medium text-accent-lime hover:text-accent-lime-hover">
                                Open the graph workspace <ArrowRight aria-hidden="true" size={15} />
                            </Link>
                            <Link to="/workspace/csp" className="inline-flex items-center gap-2 text-sm font-medium text-accent-lime hover:text-accent-lime-hover">
                                Open the CSP workspace <ArrowRight aria-hidden="true" size={15} />
                            </Link>
                        </div>
                    </div>
                </div>
            </main>
            <SiteFooter />
        </div>
    );
}
