import { Navigate } from 'react-router-dom';
import { SeoHead } from '../../app/SeoHead';
import { SiteFooter, SiteHeader } from '../../app/SiteChrome';
import { getCspExample } from '../../csp/examples';
import {
    LessonPager,
    LessonProgress,
    TakeawaysSection,
    TryItSection,
} from '../learning/components/LessonFlow';
import { getLessonPosition } from '../learning/curriculum';
import { cspLesson } from './cspLesson';
import { valueColour } from '../../csp/colours';

/**
 * CSP chapter page, same flow as every guide lesson: the idea, the book's
 * worked colouring example with a constraint-graph diagram drawn from the
 * same fixture the workspace solves, a hands-on checklist, takeaways.
 */

function ConstraintGraphDiagram() {
    const { problem } = getCspExample('book-arc-consistency');
    const byId = new Map(problem.variables.map((variable) => [variable.id, variable]));
    return (
        <div>
            <svg
                viewBox="40 30 520 400"
                className="h-auto w-full"
                role="img"
                aria-label="Constraint graph: V1 domain R G B, V2 domain R G, V3 domain G, every pair constrained to differ"
            >
                {problem.constraints.map((constraint) => {
                    const a = byId.get(constraint.a);
                    const b = byId.get(constraint.b);
                    if (!a || !b) return null;
                    return (
                        <g key={constraint.id}>
                            <line
                                x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                                stroke="#555a53" strokeWidth="1.5"
                            />
                            <text
                                x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 8}
                                fill="#a0a49d" fontFamily="ui-monospace, monospace"
                                fontSize="17" textAnchor="middle"
                                paintOrder="stroke" stroke="#0d0f0e" strokeWidth="4"
                            >
                                ≠
                            </text>
                        </g>
                    );
                })}
                {problem.variables.map((variable) => (
                    <g key={variable.id}>
                        <circle
                            cx={variable.x} cy={variable.y} r={30}
                            fill="#171918" stroke="#555a53" strokeWidth="1.5"
                        />
                        <text
                            x={variable.x} y={variable.y + 6}
                            fill="#f2f3ee" fontFamily="ui-monospace, monospace"
                            fontSize="16" fontWeight="600" textAnchor="middle"
                        >
                            {variable.label}
                        </text>
                        <text
                            x={variable.x} y={variable.y + 52}
                            fill="#858a82" fontFamily="ui-monospace, monospace"
                            fontSize="14" textAnchor="middle"
                        >
                            {'{'}{variable.domain.join(', ')}{'}'}
                        </text>
                        {variable.domain.map((value, index) => (
                            <circle
                                key={value}
                                cx={variable.x + (index - (variable.domain.length - 1) / 2) * 20}
                                cy={variable.y - 44}
                                r={7}
                                fill={valueColour(value)}
                            />
                        ))}
                    </g>
                ))}
            </svg>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] text-text-muted">
                <span>node = variable</span>
                <span>{'{…}'} = domain</span>
                <span>edge ≠ = values must differ</span>
                <span>dots = domain colours</span>
            </div>
        </div>
    );
}

export function CspLessonPage() {
    const position = getLessonPosition(cspLesson.id);
    if (!position) return <Navigate to="/learn" replace />;

    return (
        <div className="min-h-screen bg-main-bg text-text-primary">
            <SeoHead
                title="Constraint Satisfaction (CSP): Arc Consistency, Backtracking & Forward Checking | TreeForge"
                description="Learn CSPs visually: variables, domains, constraint graphs, AC-3 arc consistency, backtracking, forward checking and MAC on graph colouring and N-Queens."
                path="/learn/csp"
            />
            <SiteHeader />
            <main className="mx-auto max-w-[1120px] px-[var(--page-gutter)] pb-16">
                <LessonProgress position={position} />
                <article>
                    <header className="grid gap-8 border-b border-border-main py-14 md:grid-cols-[1.1fr_0.9fr] md:items-end md:py-20">
                        <div>
                            <p className="tf-eyebrow text-accent-lime">CONSTRAINT SATISFACTION / CHAPTER</p>
                            <h1 className="mt-4 text-5xl tracking-[-0.06em] md:text-7xl">{cspLesson.title}</h1>
                        </div>
                        <p className="max-w-lg text-base leading-7 text-text-secondary md:text-lg">
                            {cspLesson.subtitle}
                        </p>
                    </header>

                    <section id="idea" aria-labelledby="idea-title" className="scroll-mt-24 grid gap-10 border-b border-border-main py-12 md:grid-cols-[0.85fr_1.15fr] md:py-16">
                        <div>
                            <p className="tf-eyebrow text-accent-lime">STEP 1 · THE CORE IDEA</p>
                            <h2 id="idea-title" className="mt-3 text-3xl tracking-[-0.045em]">What defines a CSP?</h2>
                        </div>
                        <div>
                            <p className="text-base leading-7 text-text-secondary">{cspLesson.concept}</p>
                            <p className="mt-6 border-l-2 border-accent-lime pl-4 text-base font-medium leading-7 text-text-primary">
                                {cspLesson.rule}
                            </p>
                            <div className="mt-6 border-l-2 border-border-main pl-4">
                                <p className="tf-eyebrow">WHAT IT GUARANTEES</p>
                                <p className="mt-2 text-sm leading-6 text-text-secondary">{cspLesson.guarantee}</p>
                            </div>
                        </div>
                    </section>

                    <section id="example" aria-labelledby="example-title" className="scroll-mt-24 border-b border-border-main py-12 md:py-16">
                        <p className="tf-eyebrow text-accent-lime">STEP 2 · SEE AN EXAMPLE</p>
                        <h2 id="example-title" className="mt-3 text-3xl tracking-[-0.045em]">Read the example, then follow one run.</h2>
                        <div className="mt-8 grid gap-8 md:grid-cols-[0.72fr_1.28fr]">
                            <div>
                                <p className="tf-eyebrow">EXAMPLE / DIAGRAM</p>
                                <p className="mt-4 text-sm leading-6 text-text-secondary">{cspLesson.exampleNote}</p>
                            </div>
                            <div className="border border-border-main bg-[#0d0f0e] p-3 sm:p-5">
                                <ConstraintGraphDiagram />
                            </div>
                        </div>

                        <div className="mt-12 grid gap-10 md:grid-cols-[0.72fr_1.28fr]">
                            <div>
                                <p className="tf-eyebrow">OPERATION WALKTHROUGH</p>
                                <h3 className="mt-3 text-2xl tracking-[-0.04em]">Follow one run.</h3>
                            </div>
                            <ol aria-label="Constraint satisfaction walkthrough" className="divide-y divide-border-main">
                                {cspLesson.walkthrough.map((step) => (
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
                                <p className="mt-4 text-sm leading-6 text-text-muted">
                                    n counts variables, d the largest domain, e the constraints.
                                    Worst cases stay exponential — ordering and propagation are
                                    what make real instances tractable.
                                </p>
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
                                        {cspLesson.complexity.map((row) => (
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
                        workspacePath="/workspace/csp"
                        workspaceLabel={cspLesson.tryIt.workspaceLabel}
                        setup={cspLesson.tryIt.setup}
                        steps={[...cspLesson.tryIt.steps]}
                        practice={cspLesson.practice}
                        practiceAnswer={cspLesson.practiceAnswer}
                    />

                    <TakeawaysSection
                        takeaways={[...cspLesson.takeaways]}
                        misconception={cspLesson.misconception}
                    />
                </article>
                <LessonPager position={position} />
            </main>
            <SiteFooter />
        </div>
    );
}
