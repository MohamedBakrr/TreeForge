import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LESSON_SECTIONS, type LessonPosition } from '../curriculum';

/**
 * Shared chrome for every guide chapter, tree and graph alike, so each
 * lesson flows the same way: the idea → a worked example → try it yourself
 * in a workspace → key takeaways. Pages supply their own sections between
 * these pieces; navigation, progress, and the hands-on checklist live here.
 */

/** Back link, “Lesson X of Y”, a progress bar, and jump links to each step. */
export function LessonProgress({ position }: { position: LessonPosition }) {
    const lessonNumber = position.index + 1;
    const percent = Math.round((lessonNumber / position.total) * 100);

    return (
        <div className="border-b border-border-main py-6">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <Link
                    to="/learn"
                    className="inline-flex items-center gap-2 text-sm font-medium text-text-secondary transition-colors hover:text-accent-lime"
                >
                    <ArrowLeft aria-hidden="true" size={15} /> Back to the learning guide
                </Link>
                <p className="font-mono text-xs text-text-muted">
                    Lesson {lessonNumber} of {position.total} · {position.entry.trackLabel}
                </p>
            </div>
            <div
                role="progressbar"
                aria-label={`Guide progress: lesson ${lessonNumber} of ${position.total}`}
                aria-valuemin={0}
                aria-valuemax={position.total}
                aria-valuenow={lessonNumber}
                className="mt-4 h-1 w-full bg-border-main"
            >
                <div className="h-full bg-accent-lime transition-[width]" style={{ width: `${percent}%` }} />
            </div>
            <nav aria-label="In this lesson" className="mt-5">
                <ol className="flex flex-wrap gap-x-6 gap-y-2">
                    {LESSON_SECTIONS.map((section) => (
                        <li key={section.id}>
                            <a
                                href={`#${section.id}`}
                                className="inline-flex items-baseline gap-2 text-sm text-text-secondary transition-colors hover:text-accent-lime"
                            >
                                <span className="font-mono text-[11px] text-accent-lime">{section.step}</span>
                                {section.label}
                            </a>
                        </li>
                    ))}
                </ol>
            </nav>
        </div>
    );
}

export interface TryItProps {
    workspacePath: string;
    workspaceLabel: string;
    setup: string;
    steps: string[];
    practice: string;
    practiceAnswer?: string;
}

/**
 * Step 3 of every lesson: a tickable hands-on checklist for the workspace,
 * the practice prompt (answer revealed on demand when one is supplied), and
 * the button that opens the right workspace. Workspaces read no query
 * params, so `setup` tells the learner exactly what to pick once inside.
 */
export function TryItSection({ workspacePath, workspaceLabel, setup, steps, practice, practiceAnswer }: TryItProps) {
    const [done, setDone] = useState<boolean[]>(() => steps.map(() => false));
    const doneCount = done.filter(Boolean).length;
    const allDone = doneCount === steps.length;

    const toggle = (index: number) => {
        setDone((current) => current.map((value, i) => (i === index ? !value : value)));
    };

    return (
        <section id="try-it" aria-labelledby="try-it-title" className="scroll-mt-24 border-b border-border-main py-12 md:py-16">
            <p className="tf-eyebrow text-accent-lime">STEP 3 · TRY IT YOURSELF</p>
            <h2 id="try-it-title" className="mt-3 text-3xl tracking-[-0.045em]">Now run it with your own hands.</h2>
            <p className="mt-4 max-w-2xl text-sm leading-6 text-text-secondary">{setup}</p>

            <div className="mt-8 grid gap-10 md:grid-cols-[1.15fr_0.85fr]">
                <div>
                    <p className="font-mono text-xs text-text-muted" role="status">
                        {doneCount} of {steps.length} steps done
                    </p>
                    <ol className="mt-3 divide-y divide-border-main">
                        {steps.map((step, index) => {
                            const inputId = `try-it-step-${index}`;
                            return (
                                <li key={step} className="py-3">
                                    <label htmlFor={inputId} className="flex cursor-pointer items-start gap-3">
                                        <input
                                            id={inputId}
                                            type="checkbox"
                                            checked={done[index]}
                                            onChange={() => toggle(index)}
                                            className="mt-1 h-4 w-4 shrink-0 accent-[#c4ff68]"
                                        />
                                        <span className={`text-sm leading-6 ${done[index] ? 'text-text-muted line-through' : 'text-text-secondary'}`}>
                                            <span className="mr-2 font-mono text-xs text-accent-lime">{index + 1}.</span>
                                            {step}
                                        </span>
                                    </label>
                                </li>
                            );
                        })}
                    </ol>
                    {allDone && (
                        <p role="status" className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-accent-lime">
                            <Check aria-hidden="true" size={16} /> Done — you ran the idea, not just read it. The summary below is your checkpoint.
                        </p>
                    )}
                </div>

                <div className="flex flex-col items-start gap-6">
                    <div className="border-l border-border-main pl-6">
                        <p className="tf-eyebrow">CHECK YOURSELF</p>
                        <p className="mt-3 text-sm leading-6 text-text-secondary">{practice}</p>
                        {practiceAnswer && (
                            <details className="mt-3">
                                <summary className="cursor-pointer text-sm font-medium text-accent-lime hover:text-accent-lime-hover">
                                    Reveal the answer
                                </summary>
                                <p className="mt-2 text-sm leading-6 text-text-secondary">{practiceAnswer}</p>
                            </details>
                        )}
                    </div>
                    <Link to={workspacePath} className="tf-button tf-button-primary">
                        {workspaceLabel} <ArrowRight aria-hidden="true" size={16} />
                    </Link>
                </div>
            </div>
        </section>
    );
}

export interface TakeawaysProps {
    takeaways: string[];
    misconception: string;
}

/** Step 4 of every lesson: the short summary plus the trap to avoid. */
export function TakeawaysSection({ takeaways, misconception }: TakeawaysProps) {
    return (
        <section id="takeaways" aria-labelledby="takeaways-title" className="scroll-mt-24 border-b border-border-main py-12 md:py-16">
            <p className="tf-eyebrow text-accent-lime">STEP 4 · KEY TAKEAWAYS</p>
            <h2 id="takeaways-title" className="mt-3 text-3xl tracking-[-0.045em]">What to remember.</h2>
            <div className="mt-8 grid gap-10 md:grid-cols-[1.15fr_0.85fr]">
                <ul className="space-y-3">
                    {takeaways.map((takeaway) => (
                        <li key={takeaway} className="flex items-start gap-3 text-sm leading-6 text-text-secondary">
                            <Check aria-hidden="true" size={16} className="mt-1 shrink-0 text-accent-lime" />
                            <span>{takeaway}</span>
                        </li>
                    ))}
                </ul>
                <div className="border-l-2 border-border-main pl-6">
                    <p className="tf-eyebrow">COMMON MISCONCEPTION</p>
                    <p className="mt-3 text-sm leading-6 text-text-secondary">{misconception}</p>
                </div>
            </div>
        </section>
    );
}

/** Previous / next lesson cards, with the hub as the bookend at both ends. */
export function LessonPager({ position }: { position: LessonPosition }) {
    const { previous, next } = position;

    return (
        <nav aria-label="Lesson navigation" className="grid gap-4 py-10 sm:grid-cols-2">
            {previous ? (
                <Link
                    to={previous.path}
                    className="group border border-border-main p-5 transition-colors hover:border-accent-lime"
                >
                    <span className="inline-flex items-center gap-2 font-mono text-[11px] text-text-muted">
                        <ArrowLeft aria-hidden="true" size={14} /> PREVIOUS LESSON
                    </span>
                    <span className="mt-2 block text-lg font-medium tracking-tight transition-colors group-hover:text-accent-lime">
                        {previous.title}
                    </span>
                </Link>
            ) : (
                <Link
                    to="/learn"
                    className="group border border-border-main p-5 transition-colors hover:border-accent-lime"
                >
                    <span className="inline-flex items-center gap-2 font-mono text-[11px] text-text-muted">
                        <ArrowLeft aria-hidden="true" size={14} /> START OF THE GUIDE
                    </span>
                    <span className="mt-2 block text-lg font-medium tracking-tight transition-colors group-hover:text-accent-lime">
                        Back to the learning guide
                    </span>
                </Link>
            )}
            {next ? (
                <Link
                    to={next.path}
                    className="group border border-border-main p-5 text-right transition-colors hover:border-accent-lime"
                >
                    <span className="inline-flex items-center gap-2 font-mono text-[11px] text-text-muted">
                        NEXT LESSON <ArrowRight aria-hidden="true" size={14} />
                    </span>
                    <span className="mt-2 block text-lg font-medium tracking-tight transition-colors group-hover:text-accent-lime">
                        {next.title}
                    </span>
                </Link>
            ) : (
                <Link
                    to="/learn"
                    className="group border border-border-main p-5 text-right transition-colors hover:border-accent-lime"
                >
                    <span className="inline-flex items-center gap-2 font-mono text-[11px] text-text-muted">
                        GUIDE COMPLETE <ArrowRight aria-hidden="true" size={14} />
                    </span>
                    <span className="mt-2 block text-lg font-medium tracking-tight transition-colors group-hover:text-accent-lime">
                        Back to the learning guide
                    </span>
                </Link>
            )}
        </nav>
    );
}
