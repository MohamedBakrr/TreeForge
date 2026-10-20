import { ArrowLeft } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RepositoryLink } from '../../../app/RepositoryLink';
import { SeoHead } from '../../../app/SeoHead';
import { runAlphaBeta } from '../../../graphs/algorithms/alpha-beta';
import { runAstar } from '../../../graphs/algorithms/astar';
import { runBfs } from '../../../graphs/algorithms/bfs';
import { runDfs } from '../../../graphs/algorithms/dfs';
import { runDijkstra } from '../../../graphs/algorithms/dijkstra';
import { runMinimax } from '../../../graphs/algorithms/minimax';
import { runUcs } from '../../../graphs/algorithms/ucs';
import {
    ALGORITHM_REQUIREMENTS,
    AlgorithmEvent,
    AlgorithmId,
    GameNodeId,
    GameRun,
    GameTreeModel,
    GraphNodeId,
    SearchRun,
    isSearchAlgorithm,
} from '../../../graphs/core/types';
import { buildGameExample, gameExamples } from '../../../graphs/examples/game-examples';
import { buildExampleGraph, getSearchExample, searchExamples } from '../../../graphs/examples/search-examples';
import { validateRunConfig } from '../../../graphs/validation';
import { PlaybackControls } from '../playback/PlaybackControls';
import { usePlayback } from '../playback/usePlayback';
import { GameTreeCanvas } from './GameTreeCanvas';
import { GraphCanvas } from './GraphCanvas';
import { OccurrenceTreeCanvas } from './OccurrenceTreeCanvas';
import { formatMetric } from './statusStyles';

/**
 * Interactive workspace for the graph-search and game-tree algorithms.
 *
 * Everything renders from one event list: pick a built-in example and an
 * algorithm, run it, and the playback fold drives the graph canvas, the
 * derived occurrence tree, the game tree, the frontier readout, and the
 * event trace together. The result summary stays sealed until playback
 * reaches the final event, so stepping never spoils the answer.
 */

/** Stable empty timeline: a fresh `[]` per render would reset playback forever. */
const EMPTY_EVENTS: AlgorithmEvent[] = [];

const ALGORITHM_LABELS: Record<AlgorithmId, string> = {
    dfs: 'DFS',
    bfs: 'BFS',
    ucs: 'UCS',
    dijkstra: 'Dijkstra',
    astar: 'A*',
    minimax: 'Minimax',
    'alpha-beta': 'Alpha-beta',
};

const ALL_ALGORITHMS: AlgorithmId[] = ['dfs', 'bfs', 'ucs', 'dijkstra', 'astar', 'minimax', 'alpha-beta'];

const DEFAULT_SEARCH_EXAMPLE_ID = 'dfs-vs-bfs';
const DEFAULT_GAME_EXAMPLE_ID = 'minimax-workhorse';

function isGameRun(run: SearchRun | GameRun): run is GameRun {
    return run.result.kind === 'game';
}

const SELECT_CLASS = 'mt-1 block min-h-10 w-full border border-border-main bg-main-bg px-3 text-sm text-text-primary';

const PICK_PRESSED = 'border-accent-lime text-accent-lime';
const PICK_IDLE = 'text-text-muted';

export function GraphWorkspacePage() {
    const [algorithm, setAlgorithm] = useState<AlgorithmId>('dfs');
    const [exampleId, setExampleId] = useState(DEFAULT_SEARCH_EXAMPLE_ID);
    const [startLabel, setStartLabel] = useState('A');
    const [goalLabel, setGoalLabel] = useState('E');
    const [run, setRun] = useState<SearchRun | GameRun | null>(null);
    const [error, setError] = useState<string | null>(null);

    const searchMode = isSearchAlgorithm(algorithm);
    const searchExample = searchMode ? getSearchExample(exampleId) : undefined;
    const gameExample = !searchMode ? gameExamples.find((example) => example.id === exampleId) : undefined;
    const exampleTitle = searchExample?.title ?? gameExample?.title ?? 'Example';

    const builtGraph = useMemo(
        () => (searchExample ? buildExampleGraph(searchExample) : null),
        [searchExample],
    );
    const gameTree = useMemo(
        () => (gameExample ? buildGameExample(gameExample).tree : null),
        [gameExample],
    );

    const labelMap = useMemo(() => {
        const map = new Map<GraphNodeId, string>();
        if (builtGraph) {
            for (const [label, id] of Object.entries(builtGraph.idByLabel)) map.set(id, label);
        }
        return map;
    }, [builtGraph]);

    const events = run?.events ?? EMPTY_EVENTS;
    const playback = usePlayback(events, { autoPlay: true });
    const playbackState = playback.state;
    const done = playbackState.phase === 'done';

    const searchRun = run && !isGameRun(run) ? run : null;
    const gameRun = run && isGameRun(run) ? run : null;
    const startOptions = searchExample?.nodes.map((node) => node.label) ?? [];
    const startId = builtGraph ? builtGraph.idByLabel[startLabel] ?? null : null;
    const goalId = builtGraph && goalLabel ? builtGraph.idByLabel[goalLabel] ?? null : null;

    const applyExample = (id: string) => {
        setExampleId(id);
        const example = getSearchExample(id);
        if (example) {
            setStartLabel(example.defaultConfig.startLabel);
            setGoalLabel(example.defaultConfig.goalLabel ?? '');
        }
        setRun(null);
        setError(null);
    };

    const switchAlgorithm = (next: AlgorithmId) => {
        const familyChanged = isSearchAlgorithm(next) !== searchMode;
        setAlgorithm(next);
        if (familyChanged) {
            applyExample(isSearchAlgorithm(next) ? DEFAULT_SEARCH_EXAMPLE_ID : DEFAULT_GAME_EXAMPLE_ID);
            return;
        }
        // A* needs heuristics; an unweighted example cannot teach it.
        if (next === 'astar' && !getSearchExample(exampleId)?.nodes.some((node) => node.heuristic !== undefined)) {
            applyExample('weighted-shortcuts');
            return;
        }
        setRun(null);
        setError(null);
    };

    const handleRun = () => {
        setError(null);

        if (!isSearchAlgorithm(algorithm)) {
            if (!gameTree) {
                setError('Select an example game tree to run.');
                return;
            }
            setRun(algorithm === 'minimax' ? runMinimax(gameTree) : runAlphaBeta(gameTree));
            return;
        }

        if (!builtGraph) {
            setError('Select an example graph to run.');
            return;
        }
        const { model, idByLabel } = builtGraph;
        const runStartId = idByLabel[startLabel] ?? null;
        const runGoalId = goalLabel ? idByLabel[goalLabel] ?? null : null;

        const issues = validateRunConfig(model, { algorithm, startId: runStartId, goalId: runGoalId });
        if (issues.length > 0) {
            setRun(null);
            setError(issues.map((issue) => issue.message).join(' '));
            return;
        }
        if (!runStartId) return;

        switch (algorithm) {
            case 'dfs':
                setRun(runDfs(model, runStartId, runGoalId));
                break;
            case 'bfs':
                setRun(runBfs(model, runStartId, runGoalId));
                break;
            case 'ucs':
                if (runGoalId) setRun(runUcs(model, runStartId, runGoalId));
                break;
            case 'dijkstra':
                setRun(runDijkstra(model, runStartId, runGoalId));
                break;
            case 'astar':
                if (runGoalId) setRun(runAstar(model, runStartId, runGoalId));
                break;
        }
    };

    const needsGoal = searchMode && ALGORITHM_REQUIREMENTS[algorithm].needsGoal;

    return (
        <div className="min-h-screen bg-main-bg text-text-primary">
            <SeoHead
                title="Graph & Game Tree Algorithm Workspace | TreeForge"
                description="Run DFS, BFS, UCS, Dijkstra, A*, minimax, and alpha-beta on built-in examples and step through every event."
                path="/workspace/graphs"
            />
            <header className="mx-auto max-w-[1280px] px-[var(--page-gutter)]">
                <div className="flex h-[76px] items-center justify-between border-b border-border-main">
                    <Link to="/" className="text-xs font-semibold tracking-[0.2em]">TREEFORGE</Link>
                    <nav aria-label="Main navigation" className="flex items-center gap-3 sm:gap-5">
                        <Link to="/learn" className="inline-flex items-center gap-2 text-sm text-text-secondary transition-colors hover:text-text-primary">
                            <ArrowLeft aria-hidden="true" size={15} /> All concepts
                        </Link>
                        <RepositoryLink />
                    </nav>
                </div>
            </header>

            <main className="mx-auto max-w-[1280px] px-[var(--page-gutter)] pb-20">
                <header className="flex flex-wrap items-end justify-between gap-5 border-b border-border-main py-10 md:py-14">
                    <div>
                        <p className="tf-eyebrow text-accent-lime">GRAPH WORKSPACE</p>
                        <h1 className="mt-3 text-4xl tracking-[-0.055em] md:text-6xl">Watch the frontier move.</h1>
                    </div>
                    <p className="max-w-md text-sm leading-6 text-text-secondary">
                        Pick an algorithm and an example, then step through the event trace — the graph, the derived
                        search tree, and the game tree all update from the same events.
                    </p>
                </header>

                <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
                    <div className="flex flex-col gap-6">
                        <section aria-labelledby="run-setup-title" className="border border-border-main bg-surface p-4 sm:p-5">
                            <p id="run-setup-title" className="tf-eyebrow">RUN SETUP</p>

                            <fieldset className="mt-4">
                                <legend className="text-sm text-text-secondary">Algorithm</legend>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    {ALL_ALGORITHMS.map((id) => (
                                        <button
                                            key={id}
                                            type="button"
                                            aria-pressed={algorithm === id}
                                            onClick={() => switchAlgorithm(id)}
                                            className={`tf-button tf-button-secondary min-h-9 px-3 ${algorithm === id ? PICK_PRESSED : PICK_IDLE}`}
                                        >
                                            {ALGORITHM_LABELS[id]}
                                        </button>
                                    ))}
                                </div>
                            </fieldset>

                            <fieldset className="mt-5">
                                <legend className="text-sm text-text-secondary">{searchMode ? 'Example graph' : 'Example tree'}</legend>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    {(searchMode ? searchExamples : gameExamples).map((example) => (
                                        <button
                                            key={example.id}
                                            type="button"
                                            aria-pressed={exampleId === example.id}
                                            onClick={() => applyExample(example.id)}
                                            className={`tf-button tf-button-secondary min-h-9 px-3 text-xs ${exampleId === example.id ? PICK_PRESSED : PICK_IDLE}`}
                                        >
                                            {example.title}
                                        </button>
                                    ))}
                                </div>
                            </fieldset>

                            {searchMode && startOptions.length > 0 && (
                                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                                    <label className="text-sm text-text-secondary">
                                        Start
                                        <select
                                            aria-label="Start"
                                            value={startLabel}
                                            onChange={(event) => {
                                                setStartLabel(event.target.value);
                                                setRun(null);
                                                setError(null);
                                            }}
                                            className={SELECT_CLASS}
                                        >
                                            {startOptions.map((label) => (
                                                <option key={label} value={label}>{label}</option>
                                            ))}
                                        </select>
                                    </label>
                                    <label className="text-sm text-text-secondary">
                                        Goal
                                        <select
                                            aria-label="Goal"
                                            value={goalLabel}
                                            onChange={(event) => {
                                                setGoalLabel(event.target.value);
                                                setRun(null);
                                                setError(null);
                                            }}
                                            className={SELECT_CLASS}
                                        >
                                            <option value="">— no goal —</option>
                                            {startOptions.map((label) => (
                                                <option key={label} value={label}>{label}</option>
                                            ))}
                                        </select>
                                        {needsGoal && goalLabel === '' && (
                                            <span className="mt-1 block text-xs text-warning">
                                                Required by {ALGORITHM_LABELS[algorithm]}.
                                            </span>
                                        )}
                                    </label>
                                </div>
                            )}

                            {error && (
                                <p role="alert" className="mt-4 text-sm leading-6 text-error">{error}</p>
                            )}

                            <button type="button" onClick={handleRun} className="tf-button tf-button-primary mt-5">
                                Run algorithm
                            </button>
                        </section>

                        <section aria-labelledby="playback-title" className="border border-border-main bg-surface p-4 sm:p-5">
                            <p id="playback-title" className="tf-eyebrow">PLAYBACK</p>
                            <PlaybackControls playback={playback} className="mt-3" />
                            {searchMode && (
                                <div className="mt-5">
                                    <p className="tf-eyebrow">FRONTIER</p>
                                    {playbackState.frontier.length === 0 ? (
                                        <p className="mt-2 text-sm leading-6 text-text-muted">
                                            Empty — nothing is waiting to expand.
                                        </p>
                                    ) : (
                                        <ul className="mt-2 flex flex-wrap gap-2">
                                            {playbackState.frontier.map((nodeId, position) => (
                                                <li
                                                    key={`${nodeId}-${position}`}
                                                    className="border border-border-main px-2 py-0.5 font-mono text-xs text-text-secondary"
                                                >
                                                    {labelMap.get(nodeId) ?? nodeId}
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            )}
                        </section>

                        <section aria-labelledby="result-title" className="border border-border-main bg-surface p-4 sm:p-5">
                            <p id="result-title" className="tf-eyebrow">RESULT</p>
                            {!run && (
                                <p className="mt-2 text-sm leading-6 text-text-muted">
                                    No run yet — the summary appears once you press Run algorithm.
                                </p>
                            )}
                            {searchRun && <SearchResultSummary run={searchRun} labels={labelMap} done={done} />}
                            {gameRun && <GameResultSummary run={gameRun} tree={gameTree} done={done} />}
                        </section>
                    </div>

                    <div className="flex flex-col gap-6">
                        <section aria-labelledby="canvas-title" className="border border-border-main bg-surface p-4 sm:p-5">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <p id="canvas-title" className="tf-eyebrow">LIVE CANVAS</p>
                                <p className="font-mono text-xs text-text-muted">{exampleTitle}</p>
                            </div>

                            {searchMode && builtGraph && (
                                <div className="mt-4 grid gap-4 xl:grid-cols-2">
                                    <figure className="border border-border-main bg-[#0d0f0e] p-3">
                                        <GraphCanvas
                                            model={builtGraph.model}
                                            labels={labelMap}
                                            startId={startId}
                                            goalId={goalId}
                                            title={exampleTitle}
                                            state={playbackState}
                                        />
                                        <figcaption className="mt-3 font-mono text-[11px] leading-5 text-text-muted">
                                            filled = start · dashed ring = goal · lime = current / relaxed · thick = final path
                                        </figcaption>
                                    </figure>
                                    <figure className="border border-border-main bg-[#0d0f0e] p-3">
                                        <OccurrenceTreeCanvas
                                            tree={playback.timeline.treeAt(playback.index)}
                                            labels={labelMap}
                                            state={playbackState}
                                        />
                                        <figcaption className="mt-3 font-mono text-[11px] leading-5 text-text-muted">
                                            one node per discovery event — skips never appear in this tree
                                        </figcaption>
                                    </figure>
                                </div>
                            )}
                            {!searchMode && gameTree && (
                                <figure className="mt-4 border border-border-main bg-[#0d0f0e] p-3">
                                    <GameTreeCanvas tree={gameTree} title={exampleTitle} state={playbackState} />
                                    <figcaption className="mt-3 font-mono text-[11px] leading-5 text-text-muted">
                                        v = utility or propagated value · α β = moving bounds · dashed = pruned or unread
                                    </figcaption>
                                </figure>
                            )}
                            {searchMode && !builtGraph && (
                                <p className="mt-4 text-sm text-text-muted">Select an example graph to draw it.</p>
                            )}
                            {!searchMode && !gameTree && (
                                <p className="mt-4 text-sm text-text-muted">Select an example tree to draw it.</p>
                            )}
                        </section>

                        <section aria-labelledby="trace-title" className="border border-border-main bg-surface p-4 sm:p-5">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <p id="trace-title" className="tf-eyebrow">EVENT TRACE</p>
                                <p className="font-mono text-xs text-text-muted">{events.length} events</p>
                            </div>
                            {events.length === 0 ? (
                                <p className="mt-3 text-sm leading-6 text-text-muted">
                                    No run yet — press Run algorithm to record a trace.
                                </p>
                            ) : (
                                <ol className="mt-3 max-h-80 divide-y divide-border-main overflow-y-auto">
                                    {events.map((event, position) => {
                                        const isCurrent = position === playback.index;
                                        return (
                                            <li
                                                key={position}
                                                aria-current={isCurrent ? 'step' : undefined}
                                                className={`flex gap-3 px-1 py-2 text-xs ${isCurrent
                                                    ? 'bg-[#1d201e] text-text-primary'
                                                    : position < playback.index
                                                        ? 'text-text-muted'
                                                        : 'text-text-muted opacity-60'}`}
                                            >
                                                <span className="font-mono">{String(position + 1).padStart(2, '0')}</span>
                                                <span className={`shrink-0 font-mono ${isCurrent ? 'text-accent-lime' : ''}`}>
                                                    {event.type}
                                                </span>
                                                <span className="min-w-0 flex-1 leading-5">{event.message}</span>
                                            </li>
                                        );
                                    })}
                                </ol>
                            )}
                        </section>

                        <p className="text-sm leading-6 text-text-secondary">
                            Want the rules behind what you are watching?
                            <Link to="/learn" className="ml-1 font-medium text-accent-lime hover:text-accent-lime-hover">
                                Read the algorithm chapters in the learning guide
                            </Link>.
                        </p>
                    </div>
                </div>
            </main>
        </div>
    );
}

function SearchResultSummary({
    run,
    labels,
    done,
}: {
    run: SearchRun;
    labels: ReadonlyMap<GraphNodeId, string>;
    done: boolean;
}) {
    const label = (id: GraphNodeId) => labels.get(id) ?? id;
    const warnings = run.warnings ?? [];

    return (
        <div>
            {warnings.length > 0 && (
                <ul className="mt-2 space-y-1">
                    {warnings.map((warning) => (
                        <li key={warning} className="text-xs leading-5 text-warning">{warning}</li>
                    ))}
                </ul>
            )}
            {!done ? (
                <p className="mt-3 text-sm leading-6 text-text-muted">
                    Playback will report the result when the run completes.
                </p>
            ) : (
                <div className="mt-3 space-y-3">
                    {run.result.kind === 'path' && (
                        <div>
                            <p className="wrap-break-word font-mono text-sm leading-6 text-accent-lime">
                                {run.result.path.map(label).join(' → ')}
                            </p>
                            <p className="mt-1 text-sm text-text-secondary">
                                Cost {formatMetric(run.result.cost)} · {run.result.costMetric === 'edges' ? 'edge count' : 'weight sum'}
                            </p>
                        </div>
                    )}
                    {run.result.kind === 'traversal' && (
                        <p className="wrap-break-word font-mono text-xs leading-6 text-accent-lime">
                            {run.result.order.map(label).join(' → ')}
                        </p>
                    )}
                    {run.result.kind === 'distances' && (
                        <ul className="flex flex-wrap gap-2">
                            {Array.from(run.result.distances.entries()).map(([id, distance]) => (
                                <li key={id} className="border border-border-main px-2 py-0.5 font-mono text-xs text-text-secondary">
                                    {label(id)} {distance === Number.POSITIVE_INFINITY ? '\u221E' : formatMetric(distance)}
                                </li>
                            ))}
                        </ul>
                    )}
                    {run.result.kind === 'failure' && (
                        <p className="text-sm leading-6 text-text-secondary">
                            No path. The frontier emptied after {run.result.explored.length} expansions.
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}

function GameResultSummary({
    run,
    tree,
    done,
}: {
    run: GameRun;
    tree: GameTreeModel | null;
    done: boolean;
}) {
    const label = (id: GameNodeId) => tree?.nodes.find((node) => node.id === id)?.label ?? id;
    const warnings = run.warnings ?? [];
    const leafCount = tree ? tree.nodes.filter((node) => node.childrenIds.length === 0).length : 0;

    return (
        <div>
            {warnings.length > 0 && (
                <ul className="mt-2 space-y-1">
                    {warnings.map((warning) => (
                        <li key={warning} className="text-xs leading-5 text-warning">{warning}</li>
                    ))}
                </ul>
            )}
            {!done ? (
                <p className="mt-3 text-sm leading-6 text-text-muted">
                    Playback will report the result when the run completes.
                </p>
            ) : (
                <div className="mt-3 space-y-2">
                    <p className="font-mono text-sm leading-6 text-accent-lime">Root value {run.result.rootValue}</p>
                    <p className="wrap-break-word font-mono text-sm leading-6 text-accent-lime">
                        {run.result.bestPath.map(label).join(' → ')}
                    </p>
                    <p className="text-sm leading-6 text-text-secondary">
                        {run.result.evaluatedLeaves} of {leafCount} leaves evaluated · {run.result.prunedBranches} branches pruned
                    </p>
                </div>
            )}
        </div>
    );
}
