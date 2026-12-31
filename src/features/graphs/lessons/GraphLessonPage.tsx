import { Navigate, useParams } from 'react-router-dom';
import { SeoHead } from '../../../app/SeoHead';
import { SiteFooter, SiteHeader } from '../../../app/SiteChrome';
import { buildGameExample, gameExamples } from '../../../graphs/examples/game-examples';
import { buildExampleGraph, getSearchExample } from '../../../graphs/examples/search-examples';
import { calculateGameTreeLayout } from '../../../visualization/layout/general-tree-layout';
import { LessonPager, LessonProgress, TakeawaysSection, TryItSection } from '../../learning/components/LessonFlow';
import { getLessonPosition } from '../../learning/curriculum';
import { getGraphLesson } from './graphLessons';

/**
 * Lesson page for one graph/game-tree algorithm, following the guide’s flow:
 * the idea → a worked example → try it yourself in the workspace → key
 * takeaways.
 *
 * Diagrams are derived from the same built-in example fixtures the algorithms
 * are tested against, so the drawing, the walkthrough numbers, and the
 * interactive demo all describe one graph — never a hand-maintained copy.
 */

function GraphDiagram({ exampleId }: { exampleId: string }) {
    const example = getSearchExample(exampleId);
    if (!example) return null;

    const { model, idByLabel } = buildExampleGraph(example);
    const startId = idByLabel[example.defaultConfig.startLabel] ?? null;
    const goalLabel = example.defaultConfig.goalLabel;
    const goalId = goalLabel ? idByLabel[goalLabel] ?? null : null;
    const nodeById = new Map(model.nodes.map((node) => [node.id, node]));
    const showWeights = model.edges.some((edge) => edge.weight !== 1);
    const showHeuristics = model.nodes.some((node) => node.heuristic !== undefined);
    const directed = model.direction === 'directed';

    const xs = model.nodes.map((node) => node.x);
    const ys = model.nodes.map((node) => node.y);
    const minX = Math.min(...xs) - 55;
    const maxX = Math.max(...xs) + 55;
    const minY = Math.min(...ys) - 55;
    const maxY = Math.max(...ys) + 70;

    return (
        <div>
            <svg
                viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
                className="h-auto w-full"
                role="img"
                aria-label={`${example.title} example graph`}
            >
                {directed && (
                    <defs>
                        <marker
                            id="graph-lesson-arrow"
                            viewBox="0 0 10 10"
                            refX="9"
                            refY="5"
                            markerWidth="6"
                            markerHeight="6"
                            orient="auto-start-reverse"
                        >
                            <path d="M 0 0 L 10 5 L 0 10 z" fill="#555a53" />
                        </marker>
                    </defs>
                )}
                {model.edges.map((edge) => {
                    const source = nodeById.get(edge.source);
                    const target = nodeById.get(edge.target);
                    if (!source || !target) return null;

                    let x1 = source.x;
                    let y1 = source.y;
                    let x2 = target.x;
                    let y2 = target.y;
                    if (directed) {
                        const dx = x2 - x1;
                        const dy = y2 - y1;
                        const length = Math.hypot(dx, dy) || 1;
                        x1 += (dx / length) * 25;
                        y1 += (dy / length) * 25;
                        x2 -= (dx / length) * 27;
                        y2 -= (dy / length) * 27;
                    }

                    return (
                        <g key={edge.id}>
                            <line
                                x1={x1}
                                y1={y1}
                                x2={x2}
                                y2={y2}
                                stroke="#555a53"
                                strokeWidth="1.5"
                                markerEnd={directed ? 'url(#graph-lesson-arrow)' : undefined}
                            />
                            {showWeights && (
                                <text
                                    x={(source.x + target.x) / 2}
                                    y={(source.y + target.y) / 2 - 8}
                                    fill="#a0a49d"
                                    fontFamily="ui-monospace, monospace"
                                    fontSize="12"
                                    textAnchor="middle"
                                    paintOrder="stroke"
                                    stroke="#0d0f0e"
                                    strokeWidth="4"
                                    strokeLinejoin="round"
                                >
                                    {edge.weight}
                                </text>
                            )}
                        </g>
                    );
                })}
                {model.nodes.map((node) => {
                    const isStart = node.id === startId;
                    const isGoal = node.id === goalId;
                    return (
                        <g key={node.id}>
                            {isGoal && !isStart && (
                                <circle
                                    cx={node.x}
                                    cy={node.y}
                                    r={29}
                                    fill="none"
                                    stroke="#c4ff68"
                                    strokeWidth="1.5"
                                    strokeDasharray="4 4"
                                />
                            )}
                            <circle
                                cx={node.x}
                                cy={node.y}
                                r={isStart ? 24 : 21}
                                fill={isStart ? '#c4ff68' : '#171918'}
                                stroke={isStart ? '#c4ff68' : '#555a53'}
                                strokeWidth="1.5"
                            />
                            <text
                                x={node.x}
                                y={node.y + 5}
                                fill={isStart ? '#080909' : '#f2f3ee'}
                                fontFamily="ui-monospace, monospace"
                                fontSize="13"
                                fontWeight="600"
                                textAnchor="middle"
                            >
                                {node.label}
                            </text>
                            {node.heuristic !== undefined && (
                                <text
                                    x={node.x}
                                    y={node.y + 44}
                                    fill="#858a82"
                                    fontFamily="ui-monospace, monospace"
                                    fontSize="12"
                                    textAnchor="middle"
                                >
                                    h={node.heuristic}
                                </text>
                            )}
                        </g>
                    );
                })}
            </svg>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] text-text-muted">
                {startId && <span>filled = start</span>}
                {goalId && <span>dashed ring = goal</span>}
                {showWeights && <span>number on edge = weight</span>}
                {showHeuristics && <span>h = estimate to goal</span>}
            </div>
        </div>
    );
}

function GameTreeDiagram({ exampleId }: { exampleId: string }) {
    const example = gameExamples.find((entry) => entry.id === exampleId);
    if (!example) return null;

    const { tree } = buildGameExample(example);
    const { positions, width, height } = calculateGameTreeLayout(tree);

    return (
        <div>
            <svg
                viewBox={`0 0 ${width} ${height}`}
                className="h-auto w-full"
                preserveAspectRatio="xMidYMid meet"
                role="img"
                aria-label={`${example.title} game tree`}
            >
                {tree.nodes.map((node) =>
                    node.childrenIds.map((childId) => {
                        const from = positions.get(node.id);
                        const to = positions.get(childId);
                        if (!from || !to) return null;
                        return (
                            <line
                                key={`${node.id}-${childId}`}
                                x1={from.x}
                                y1={from.y + 22}
                                x2={to.x}
                                y2={to.y - 24}
                                stroke="#555a53"
                                strokeWidth="1.5"
                            />
                        );
                    }),
                )}
                {tree.nodes.map((node) => {
                    const position = positions.get(node.id);
                    if (!position) return null;
                    const isRoot = node.id === tree.rootId;
                    const isLeaf = node.childrenIds.length === 0;
                    const playerColor = node.player === 'max' ? '#c4ff68' : '#555a53';
                    return (
                        <g key={node.id}>
                            {!isLeaf && (
                                <text
                                    x={position.x - 30}
                                    y={position.y + 4}
                                    fill={node.player === 'max' ? '#c4ff68' : '#858a82'}
                                    fontFamily="ui-monospace, monospace"
                                    fontSize="10"
                                    textAnchor="end"
                                >
                                    {node.player === 'max' ? 'MAX' : 'MIN'}
                                </text>
                            )}
                            <circle
                                cx={position.x}
                                cy={position.y}
                                r={isRoot ? 24 : 22}
                                fill={isRoot ? '#c4ff68' : '#171918'}
                                stroke={isRoot ? '#c4ff68' : playerColor}
                                strokeWidth="1.5"
                            />
                            <text
                                x={position.x}
                                y={position.y + 5}
                                fill={isRoot ? '#080909' : '#f2f3ee'}
                                fontFamily="ui-monospace, monospace"
                                fontSize="13"
                                fontWeight="600"
                                textAnchor="middle"
                            >
                                {node.label}
                            </text>
                            {isLeaf && node.utility !== undefined && (
                                <text
                                    x={position.x}
                                    y={position.y + 40}
                                    fill="#c4ff68"
                                    fontFamily="ui-monospace, monospace"
                                    fontSize="12"
                                    fontWeight="600"
                                    textAnchor="middle"
                                >
                                    v={node.utility}
                                </text>
                            )}
                        </g>
                    );
                })}
            </svg>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] text-text-muted">
                <span>MAX / MIN beside node = evaluating player</span>
                <span>v = leaf utility</span>
                <span>value ties resolve leftmost</span>
            </div>
        </div>
    );
}

export function GraphLessonPage() {
    const { algoId } = useParams<{ algoId: string }>();
    const lesson = getGraphLesson(algoId);
    const position = lesson ? getLessonPosition(lesson.id) : undefined;

    if (!lesson || !position) return <Navigate to="/learn" replace />;

    const familyEyebrow = lesson.family === 'search' ? 'GRAPH SEARCH / CHAPTER' : 'GAME TREES / CHAPTER';

    return (
        <div className="min-h-screen bg-main-bg text-text-primary">
            <SeoHead
                title={`${lesson.title}: Rules, Guarantees & Complexity | TreeForge`}
                description={`${lesson.subtitle} ${lesson.guarantee}`}
                path={`/learn/graphs/${lesson.id}`}
            />
            <SiteHeader />

            <main className="mx-auto max-w-[1120px] px-[var(--page-gutter)] pb-16">
                <LessonProgress position={position} />
                <article>
                    <header className="grid gap-8 border-b border-border-main py-14 md:grid-cols-[1.1fr_0.9fr] md:items-end md:py-20">
                        <div>
                            <p className="tf-eyebrow text-accent-lime">{familyEyebrow}</p>
                            <h1 className="mt-4 text-5xl tracking-[-0.06em] md:text-7xl">{lesson.title}</h1>
                        </div>
                        <p className="max-w-lg text-base leading-7 text-text-secondary md:text-lg">{lesson.subtitle}</p>
                    </header>

                    <section id="idea" aria-labelledby="idea-title" className="scroll-mt-24 grid gap-10 border-b border-border-main py-12 md:grid-cols-[0.85fr_1.15fr] md:py-16">
                        <div>
                            <p className="tf-eyebrow text-accent-lime">STEP 1 · THE CORE IDEA</p>
                            <h2 id="idea-title" className="mt-3 text-3xl tracking-[-0.045em]">What defines this algorithm?</h2>
                        </div>
                        <div>
                            <p className="text-base leading-7 text-text-secondary">{lesson.concept}</p>
                            <p className="mt-6 border-l-2 border-accent-lime pl-4 text-base font-medium leading-7 text-text-primary">
                                {lesson.rule}
                            </p>
                            <div className="mt-6 border-l-2 border-border-main pl-4">
                                <p className="tf-eyebrow">WHAT IT GUARANTEES</p>
                                <p className="mt-2 text-sm leading-6 text-text-secondary">{lesson.guarantee}</p>
                            </div>
                        </div>
                    </section>

                    <section id="example" aria-labelledby="example-title" className="scroll-mt-24 border-b border-border-main py-12 md:py-16">
                        <p className="tf-eyebrow text-accent-lime">STEP 2 · SEE AN EXAMPLE</p>
                        <h2 id="example-title" className="mt-3 text-3xl tracking-[-0.045em]">Read the example, then follow one run.</h2>
                        <div className="mt-8 grid gap-8 md:grid-cols-[0.72fr_1.28fr]">
                            <div>
                                <p className="tf-eyebrow">EXAMPLE / DIAGRAM</p>
                                <p className="mt-4 text-sm leading-6 text-text-secondary">{lesson.exampleNote}</p>
                            </div>
                            <div className="border border-border-main bg-[#0d0f0e] p-3 sm:p-5">
                                {lesson.family === 'search'
                                    ? <GraphDiagram exampleId={lesson.exampleId} />
                                    : <GameTreeDiagram exampleId={lesson.exampleId} />}
                            </div>
                        </div>

                        <div className="mt-12 grid gap-10 md:grid-cols-[0.72fr_1.28fr]">
                            <div>
                                <p className="tf-eyebrow">OPERATION WALKTHROUGH</p>
                                <h3 className="mt-3 text-2xl tracking-[-0.04em]">Follow one run.</h3>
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
                                <p className="mt-4 text-sm leading-6 text-text-muted">
                                    {lesson.family === 'search'
                                        ? 'V counts vertices, E counts edges; b is branching factor and d is search depth.'
                                        : 'b is the branching factor and d is the game length in plies.'}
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
                        workspacePath="/workspace/graphs"
                        workspaceLabel={lesson.tryIt.workspaceLabel}
                        setup={lesson.tryIt.setup}
                        steps={lesson.tryIt.steps}
                        practice={lesson.practice}
                    />

                    <TakeawaysSection takeaways={lesson.takeaways} misconception={lesson.misconception} />
                </article>

                <LessonPager position={position} />
            </main>
            <SiteFooter />
        </div>
    );
}
