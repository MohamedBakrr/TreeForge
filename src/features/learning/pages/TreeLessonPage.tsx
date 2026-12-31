import { Navigate, useParams } from 'react-router-dom';
import { SeoHead } from '../../../app/SeoHead';
import { SiteFooter, SiteHeader } from '../../../app/SiteChrome';
import { LessonPager, LessonProgress, TakeawaysSection, TryItSection } from '../components/LessonFlow';
import { getLessonPosition } from '../curriculum';
import { getTreeLesson, type TreeLesson } from '../treeLessons';

/**
 * Lesson page for one tree structure, following the guide’s flow:
 * the idea → a worked example → try it yourself in a workspace → key
 * takeaways. Content lives in `treeLessons.ts`; shared navigation and
 * progress chrome lives in `components/LessonFlow.tsx`.
 */

function StructureDiagram({ lesson }: { lesson: TreeLesson }) {
    return (
        <svg
            aria-labelledby="lesson-diagram-title lesson-diagram-description"
            className="block h-auto w-full"
            viewBox="0 0 680 410"
            role="img"
        >
            <title id="lesson-diagram-title">{lesson.title} example</title>
            <desc id="lesson-diagram-description">{lesson.exampleNote}</desc>
            <g fill="none" stroke="#737871" strokeOpacity="0.8" strokeWidth="1.5">
                {lesson.edges.map(([x1, y1, x2, y2]) => (
                    <line key={`${x1}-${y1}-${x2}-${y2}`} x1={x1} y1={y1} x2={x2} y2={y2} />
                ))}
            </g>
            {lesson.nodes.map((node) => (
                <g key={`${node.value}-${node.x}-${node.y}`}>
                    <circle
                        cx={node.x}
                        cy={node.y}
                        r={node.root ? 24 : 21}
                        fill={node.root ? '#c4ff68' : '#171918'}
                        stroke={node.root ? '#c4ff68' : '#555a53'}
                        strokeWidth="1.5"
                    />
                    <text
                        x={node.x}
                        y={node.y + 5}
                        fill={node.root ? '#080909' : '#f2f3ee'}
                        fontFamily="ui-monospace, monospace"
                        fontSize="13"
                        fontWeight="600"
                        textAnchor="middle"
                    >
                        {node.value}
                    </text>
                </g>
            ))}
        </svg>
    );
}

export function TreeLessonPage() {
    const { treeType } = useParams<{ treeType: string }>();
    const lesson = getTreeLesson(treeType);
    const position = lesson ? getLessonPosition(lesson.id) : undefined;

    if (!lesson || !position) return <Navigate to="/learn" replace />;

    return (
        <div className="min-h-screen bg-main-bg text-text-primary">
            <SeoHead
                title={`${lesson.title}: Rules, Traversals & Complexity | TreeForge`}
                description={`${lesson.subtitle} Learn the key invariant, follow an operation walkthrough, and review time and space complexity.`}
                path={`/learn/${lesson.id}`}
            />
            <SiteHeader />

            <main className="mx-auto max-w-[1120px] px-[var(--page-gutter)] pb-16">
                <LessonProgress position={position} />
                <article>
                    <header className="grid gap-8 border-b border-border-main py-14 md:grid-cols-[1.1fr_0.9fr] md:items-end md:py-20">
                        <div>
                            <p className="tf-eyebrow text-accent-lime">TREE STRUCTURES / CHAPTER</p>
                            <h1 className="mt-4 text-5xl tracking-[-0.06em] md:text-7xl">{lesson.title}</h1>
                        </div>
                        <p className="max-w-lg text-base leading-7 text-text-secondary md:text-lg">{lesson.subtitle}</p>
                    </header>

                    <section id="idea" aria-labelledby="idea-title" className="scroll-mt-24 grid gap-10 border-b border-border-main py-12 md:grid-cols-[0.85fr_1.15fr] md:py-16">
                        <div>
                            <p className="tf-eyebrow text-accent-lime">STEP 1 · THE CORE IDEA</p>
                            <h2 id="idea-title" className="mt-3 text-3xl tracking-[-0.045em]">What defines this structure?</h2>
                        </div>
                        <div>
                            <p className="text-base leading-7 text-text-secondary">{lesson.concept}</p>
                            <p className="mt-6 border-l-2 border-accent-lime pl-4 text-base font-medium leading-7 text-text-primary">
                                {lesson.rule}
                            </p>
                        </div>
                    </section>

                    <section id="example" aria-labelledby="example-title" className="scroll-mt-24 border-b border-border-main py-12 md:py-16">
                        <p className="tf-eyebrow text-accent-lime">STEP 2 · SEE AN EXAMPLE</p>
                        <h2 id="example-title" className="mt-3 text-3xl tracking-[-0.045em]">Read the branches, then follow one operation.</h2>
                        <div className="mt-8 grid gap-8 md:grid-cols-[0.72fr_1.28fr]">
                            <div>
                                <p className="tf-eyebrow">STRUCTURE / EXAMPLE</p>
                                <p className="mt-4 text-sm leading-6 text-text-secondary">{lesson.exampleNote}</p>
                            </div>
                            <div className="border border-border-main bg-[#0d0f0e] p-3 sm:p-5">
                                <StructureDiagram lesson={lesson} />
                            </div>
                        </div>

                        <div className="mt-12 grid gap-10 md:grid-cols-[0.72fr_1.28fr]">
                            <div>
                                <p className="tf-eyebrow">OPERATION WALKTHROUGH</p>
                                <h3 className="mt-3 text-2xl tracking-[-0.04em]">Follow one operation.</h3>
                            </div>
                            <ol aria-label={`${lesson.title} walkthrough`} className="divide-y divide-border-main">
                                {lesson.walkthrough.map((step) => (
                                    <li key={step.step} className="grid gap-3 py-4 sm:grid-cols-[3rem_1fr] sm:gap-5">
                                        <span className="font-mono text-xs text-accent-lime">{step.step}</span>
                                        <div>
                                            <h4 className="text-lg font-medium">{step.title}</h4>
                                            <p className="mt-1 text-sm leading-6 text-text-secondary">{step.detail}</p>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </div>

                        <div className="mt-12 grid gap-10 md:grid-cols-[0.72fr_1.28fr]">
                            <div>
                                <p className="tf-eyebrow">COST MODEL</p>
                                <h3 className="mt-3 text-2xl tracking-[-0.04em]">Time and space.</h3>
                                <p className="mt-4 text-sm leading-6 text-text-muted">Complexity depends on the operation and the shape of the structure.</p>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[420px] border-collapse text-left text-sm">
                                    <thead>
                                        <tr className="border-b border-border-main text-xs text-text-muted">
                                            <th scope="col" className="py-3 pr-4 font-medium">Operation</th>
                                            <th scope="col" className="py-3 pr-4 font-medium">Typical</th>
                                            <th scope="col" className="py-3 font-medium">Worst case</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {lesson.complexity.map((row) => (
                                            <tr key={row.operation} className="border-b border-border-main/70">
                                                <th scope="row" className="py-3 pr-4 font-medium text-text-primary">{row.operation}</th>
                                                <td className="py-3 pr-4 font-mono text-text-secondary">{row.typical}</td>
                                                <td className="py-3 font-mono text-text-secondary">{row.worst}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </section>

                    <TryItSection
                        key={lesson.id}
                        workspacePath={lesson.tryIt.workspacePath}
                        workspaceLabel={lesson.tryIt.workspaceLabel}
                        setup={lesson.tryIt.setup}
                        steps={lesson.tryIt.steps}
                        practice={lesson.practice}
                        practiceAnswer={lesson.practiceAnswer}
                    />

                    <TakeawaysSection takeaways={lesson.takeaways} misconception={lesson.misconception} />
                </article>

                <LessonPager position={position} />
            </main>
            <SiteFooter />
        </div>
    );
}
