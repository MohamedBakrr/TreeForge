import { ArrowLeft, Eraser, MousePointer2, Plus, RotateCcw, Spline, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RepositoryLink } from '../../../app/RepositoryLink';
import { SettingsPanel, SettingsPanelToggle } from '../../../app/SettingsPanel';
import { defaultSettingsOpen, isMobileViewport } from '../../../app/settingsPanelUtils';
import {
    GRAPH_TO_TREE_LABELS,
    GraphToTreeMethod,
    GraphToTreeResult,
    NON_TREE_EDGE_LABELS,
    convertGraphToTree,
} from '../../../graphs/convert/graphToTree';
import {
    addEdge,
    addNode,
    createGraph,
    importGraph,
    moveNode,
    removeEdge,
    removeNode,
    setDirection,
    setEdgeWeight,
    setNodeHeuristic,
    setNodeLabel,
} from '../../../graphs/core/model';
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
    GraphEdgeId,
    GraphModel,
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
import { EditorTool, GraphEditorCanvas } from './GraphEditorCanvas';
import { readCustomGraph, starterGraph, writeCustomGraph } from './customGraphStorage';
import { GraphTreeCanvas } from './GraphTreeCanvas';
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

const SELECT_CLASS = 'tf-select mt-1';

const PICK_PRESSED = 'border-accent-lime text-accent-lime';
const PICK_IDLE = 'text-text-muted';

export function GraphWorkspacePage() {
    const [algorithm, setAlgorithm] = useState<AlgorithmId>('dfs');
    const [exampleId, setExampleId] = useState(DEFAULT_SEARCH_EXAMPLE_ID);
    const [startLabel, setStartLabel] = useState('A');
    const [goalLabel, setGoalLabel] = useState('E');
    const [run, setRun] = useState<SearchRun | GameRun | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [source, setSource] = useState<'example' | 'custom'>('example');
    const [customModel, setCustomModel] = useState<GraphModel>(() => readCustomGraph());
    const [tool, setTool] = useState<EditorTool>('move');
    const [customStartId, setCustomStartId] = useState<GraphNodeId | null>(null);
    const [customGoalId, setCustomGoalId] = useState<GraphNodeId | null>(null);
    const [selectedNodeId, setSelectedNodeId] = useState<GraphNodeId | null>(null);
    const [selectedEdgeId, setSelectedEdgeId] = useState<GraphEdgeId | null>(null);
    const [connectFromId, setConnectFromId] = useState<GraphNodeId | null>(null);
    const [editorNotice, setEditorNotice] = useState<string | null>(null);
    const [settingsOpen, setSettingsOpen] = useState(defaultSettingsOpen);
    const [convertMethod, setConvertMethod] = useState<GraphToTreeMethod>('bfs');
    const [showNonTreeEdges, setShowNonTreeEdges] = useState(true);
    // Snapshot of the model/start the conversion was computed from: editing
    // the graph or changing the start invalidates it instead of showing a
    // stale tree. The original graph model is never mutated by converting.
    const [conversion, setConversion] = useState<{
        result: GraphToTreeResult;
        model: GraphModel;
        startId: GraphNodeId | null;
    } | null>(null);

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

    const customMode = searchMode && source === 'custom';
    const activeModel = customMode ? customModel : builtGraph?.model ?? null;

    const labelMap = useMemo(() => {
        const map = new Map<GraphNodeId, string>();
        if (activeModel) {
            for (const node of activeModel.nodes) map.set(node.id, node.label);
        }
        return map;
    }, [activeModel]);

    useEffect(() => {
        writeCustomGraph(customModel);
    }, [customModel]);

    const events = run?.events ?? EMPTY_EVENTS;
    const playback = usePlayback(events, { autoPlay: true });
    const playbackState = playback.state;
    const done = playbackState.phase === 'done';

    const searchRun = run && !isGameRun(run) ? run : null;
    const gameRun = run && isGameRun(run) ? run : null;
    const startOptions = searchExample?.nodes.map((node) => node.label) ?? [];
    const effectiveCustomStartId = customStartId && customModel.nodes.some((n) => n.id === customStartId) ? customStartId : customModel.nodes[0]?.id ?? null;
    const effectiveCustomGoalId = customGoalId && customModel.nodes.some((n) => n.id === customGoalId) ? customGoalId : null;
    const startId = customMode ? effectiveCustomStartId : builtGraph ? builtGraph.idByLabel[startLabel] ?? null : null;
    const goalId = customMode ? effectiveCustomGoalId : builtGraph && goalLabel ? builtGraph.idByLabel[goalLabel] ?? null : null;

    const applyExample = (id: string) => {
        setExampleId(id);
        const example = getSearchExample(id);
        if (example) {
            setStartLabel(example.defaultConfig.startLabel);
            setGoalLabel(example.defaultConfig.goalLabel ?? '');
        }
        setRun(null);
        setError(null);
        setConversion(null);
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

    const editCustomModel = (next: GraphModel) => {
        setCustomModel(next);
        setRun(null);
        setError(null);
        setConversion(null);
    };

    const handleAddNode = (x: number, y: number) => {
        const result = addNode(customModel, { x, y });
        if (!result.ok) {
            setEditorNotice(result.error);
            return;
        }
        editCustomModel(result.model);
        setSelectedNodeId(result.nodeId);
        setSelectedEdgeId(null);
        setEditorNotice(null);
    };

    const handleNodeActivate = (nodeId: GraphNodeId) => {
        if (tool === 'delete') {
            editCustomModel(removeNode(customModel, nodeId));
            if (selectedNodeId === nodeId) setSelectedNodeId(null);
            if (connectFromId === nodeId) setConnectFromId(null);
            return;
        }
        if (tool === 'add-edge') {
            if (!connectFromId) {
                setConnectFromId(nodeId);
                setSelectedNodeId(nodeId);
                setEditorNotice('Now click the second node to connect them.');
                return;
            }
            if (connectFromId === nodeId) {
                setConnectFromId(null);
                setEditorNotice(null);
                return;
            }
            const result = addEdge(customModel, connectFromId, nodeId, 1);
            setConnectFromId(null);
            if (!result.ok) {
                setEditorNotice(result.error);
                return;
            }
            editCustomModel(result.model);
            setSelectedEdgeId(result.edgeId);
            setSelectedNodeId(null);
            setEditorNotice('Edge added. Select it to change its weight.');
            return;
        }
        setSelectedNodeId(nodeId);
        setSelectedEdgeId(null);
    };

    const handleEdgeActivate = (edgeId: GraphEdgeId) => {
        if (tool === 'delete') {
            editCustomModel(removeEdge(customModel, edgeId));
            if (selectedEdgeId === edgeId) setSelectedEdgeId(null);
            return;
        }
        setSelectedEdgeId(edgeId);
        setSelectedNodeId(null);
    };

    const selectedNode = customModel.nodes.find((node) => node.id === selectedNodeId) ?? null;
    const selectedEdge = customModel.edges.find((edge) => edge.id === selectedEdgeId) ?? null;

    const activeConversion = conversion && searchMode && activeModel
        && conversion.model === activeModel && conversion.startId === startId
        ? conversion.result
        : null;

    const handleConvert = () => {
        if (!activeModel || activeModel.nodes.length === 0) return;
        setConversion({
            result: convertGraphToTree(activeModel, convertMethod, startId),
            model: activeModel,
            startId,
        });
        setError(null);
        if (isMobileViewport()) setSettingsOpen(false);
    };

    const handleRun = () => {
        setConversion(null);
        if (isMobileViewport()) setSettingsOpen(false);
        setError(null);

        if (!isSearchAlgorithm(algorithm)) {
            if (!gameTree) {
                setError('Select an example game tree to run.');
                return;
            }
            setRun(algorithm === 'minimax' ? runMinimax(gameTree) : runAlphaBeta(gameTree));
            return;
        }

        if (!activeModel) {
            setError(customMode ? 'Add at least one node to your graph first.' : 'Select an example graph to run.');
            return;
        }
        const model = activeModel;
        const runStartId = startId;
        const runGoalId = goalId;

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
        <div className="tf-app-shell text-text-primary">
            <SeoHead
                title="Graph & Game Tree Algorithm Workspace | TreeForge"
                description="Run DFS, BFS, UCS, Dijkstra, A*, minimax, and alpha-beta on built-in examples and step through every event."
                path="/workspace/graphs"
            />
            <header className="tf-app-header">
                <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                    <Link to="/" aria-label="Back to TreeForge home" className="tf-tool-btn h-9 w-9 shrink-0 !p-0">
                        <ArrowLeft aria-hidden="true" size={16} />
                    </Link>
                    <span className="hidden text-xs font-semibold tracking-[0.18em] sm:inline">TREEFORGE</span>
                    <span className="h-5 w-px bg-white/10" />
                    <div className="min-w-0">
                        <h1 className="truncate text-sm font-medium tracking-tight sm:text-base">Watch the frontier move.</h1>
                        <p className="hidden truncate text-xs text-text-muted md:block">
                            Graph workspace · run an algorithm, build your own graph, or convert it to a tree
                        </p>
                    </div>
                </div>
                <nav aria-label="Main navigation" className="flex shrink-0 items-center gap-1 sm:gap-2">
                    <Link to="/learn" className="tf-nav-link hidden sm:inline-block">Learn</Link>
                    <Link to="/workspace/bst" className="tf-nav-link hidden md:inline-block">Tree workspace</Link>
                    <Link to="/workspace/custom" className="tf-nav-link hidden md:inline-block">My own tree</Link>
                    <RepositoryLink />
                </nav>
            </header>

            <main className="flex min-h-0 flex-1 flex-col">

                <div
                    className={`tf-workspace-grid ${settingsOpen
                        ? 'lg:grid-cols-[340px_minmax(0,1fr)]'
                        : 'lg:grid-cols-[minmax(0,1fr)]'}`}
                >
                    <SettingsPanel
                        id="graph-workspace-settings"
                        open={settingsOpen}
                        onClose={() => setSettingsOpen(false)}
                        label="Graph workspace settings"
                        className="tf-settings border-r border-white/10 p-4 lg:p-5"
                    >
                        <section aria-labelledby="run-setup-title">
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

                            {searchMode && (
                                <fieldset className="mt-5">
                                    <legend className="text-sm text-text-secondary">Graph source</legend>
                                    <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="Graph source">
                                        <button
                                            type="button"
                                            aria-pressed={source === 'example'}
                                            onClick={() => { setSource('example'); setRun(null); setError(null); setConversion(null); }}
                                            className={`tf-button tf-button-secondary min-h-10 px-3 ${source === 'example' ? PICK_PRESSED : PICK_IDLE}`}
                                        >
                                            Examples
                                        </button>
                                        <button
                                            type="button"
                                            aria-pressed={source === 'custom'}
                                            onClick={() => { setSource('custom'); setRun(null); setError(null); setConversion(null); }}
                                            className={`tf-button tf-button-secondary min-h-10 px-3 ${source === 'custom' ? PICK_PRESSED : PICK_IDLE}`}
                                        >
                                            Build your own
                                        </button>
                                    </div>
                                </fieldset>
                            )}

                            {!customMode && (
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
                                    {searchMode && builtGraph && (
                                        <button
                                            type="button"
                                            className="mt-3 text-sm font-medium text-accent-lime hover:text-accent-lime-hover"
                                            onClick={() => {
                                                editCustomModel(importGraph(builtGraph.model));
                                                setSource('custom');
                                                setEditorNotice('Example copied into your graph — edit it freely.');
                                            }}
                                        >
                                            Copy this example into my graph
                                        </button>
                                    )}
                                </fieldset>
                            )}

                            {customMode && (
                                <div className="mt-5">
                                    <p className="text-sm text-text-secondary">Editor tools</p>
                                    <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="Editor tools">
                                        {([
                                            ['move', 'Move / select', MousePointer2],
                                            ['add-node', 'Add node', Plus],
                                            ['add-edge', 'Add edge', Spline],
                                            ['delete', 'Delete', Trash2],
                                        ] as const).map(([id, label, Icon]) => (
                                            <button
                                                key={id}
                                                type="button"
                                                aria-pressed={tool === id}
                                                onClick={() => { setTool(id); setConnectFromId(null); setEditorNotice(null); }}
                                                className={`tf-button tf-button-secondary min-h-10 px-3 text-xs ${tool === id ? PICK_PRESSED : PICK_IDLE}`}
                                            >
                                                <Icon aria-hidden="true" size={14} /> {label}
                                            </button>
                                        ))}
                                    </div>
                                    <p className="mt-3 text-xs leading-5 text-text-muted">
                                        {tool === 'add-node' && 'Click anywhere on the canvas to place a node.'}
                                        {tool === 'add-edge' && 'Click one node, then another, to connect them.'}
                                        {tool === 'move' && 'Drag nodes to arrange them. Click a node or edge to edit it.'}
                                        {tool === 'delete' && 'Click a node or edge to remove it.'}
                                    </p>
                                    {editorNotice && (
                                        <p role="status" className="mt-2 text-xs leading-5 text-accent-cyan">{editorNotice}</p>
                                    )}

                                    <div className="mt-4 grid grid-cols-2 gap-2">
                                        <button
                                            type="button"
                                            aria-pressed={customModel.direction === 'undirected'}
                                            onClick={() => editCustomModel(setDirection(customModel, 'undirected'))}
                                            className={`tf-button tf-button-secondary min-h-9 px-3 text-xs ${customModel.direction === 'undirected' ? PICK_PRESSED : PICK_IDLE}`}
                                        >
                                            Undirected
                                        </button>
                                        <button
                                            type="button"
                                            aria-pressed={customModel.direction === 'directed'}
                                            onClick={() => editCustomModel(setDirection(customModel, 'directed'))}
                                            className={`tf-button tf-button-secondary min-h-9 px-3 text-xs ${customModel.direction === 'directed' ? PICK_PRESSED : PICK_IDLE}`}
                                        >
                                            Directed →
                                        </button>
                                    </div>

                                    <div className="mt-3 flex flex-wrap gap-2">
                                        <button
                                            type="button"
                                            className="tf-button tf-button-secondary min-h-9 px-3 text-xs"
                                            onClick={() => {
                                                editCustomModel(starterGraph());
                                                setSelectedNodeId(null);
                                                setSelectedEdgeId(null);
                                                setEditorNotice('Starter graph restored.');
                                            }}
                                        >
                                            <RotateCcw aria-hidden="true" size={13} /> Starter graph
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-button tf-button-secondary min-h-9 px-3 text-xs"
                                            onClick={() => {
                                                editCustomModel(createGraph(customModel.direction));
                                                setSelectedNodeId(null);
                                                setSelectedEdgeId(null);
                                                setEditorNotice('Canvas cleared. Add your first node.');
                                            }}
                                        >
                                            <Eraser aria-hidden="true" size={13} /> Clear
                                        </button>
                                    </div>
                                    <p className="mt-3 font-mono text-xs text-text-muted">
                                        {customModel.nodes.length} nodes · {customModel.edges.length} edges · saved on this device
                                    </p>

                                    {selectedNode && (
                                        <div className="mt-4 rounded-2xl border border-border-main bg-main-bg/60 p-4">
                                            <p className="tf-eyebrow">NODE {selectedNode.label}</p>
                                            <label className="mt-3 block text-sm text-text-secondary">
                                                Label
                                                <input
                                                    aria-label="Node label"
                                                    className="tf-input mt-1"
                                                    value={selectedNode.label}
                                                    maxLength={3}
                                                    onChange={(event) => {
                                                        const result = setNodeLabel(customModel, selectedNode.id, event.target.value.toUpperCase());
                                                        if (result.ok) editCustomModel(result.model);
                                                        else setEditorNotice(result.error);
                                                    }}
                                                />
                                            </label>
                                            <label className="mt-3 block text-sm text-text-secondary">
                                                Heuristic h(n) for A*
                                                <input
                                                    aria-label="Node heuristic"
                                                    className="tf-input mt-1"
                                                    type="number"
                                                    step="any"
                                                    value={selectedNode.heuristic ?? ''}
                                                    placeholder="none"
                                                    onChange={(event) => {
                                                        const raw = event.target.value;
                                                        const result = setNodeHeuristic(
                                                            customModel,
                                                            selectedNode.id,
                                                            raw === '' ? undefined : Number(raw),
                                                        );
                                                        if (result.ok) editCustomModel(result.model);
                                                    }}
                                                />
                                            </label>
                                            <div className="mt-3 flex flex-wrap gap-2">
                                                <button type="button" className="tf-button tf-button-secondary min-h-9 px-3 text-xs" onClick={() => { setCustomStartId(selectedNode.id); setRun(null); }}>
                                                    Set as start
                                                </button>
                                                <button type="button" className="tf-button tf-button-secondary min-h-9 px-3 text-xs" onClick={() => { setCustomGoalId(selectedNode.id); setRun(null); }}>
                                                    Set as goal
                                                </button>
                                                <button
                                                    type="button"
                                                    className="tf-button min-h-9 border border-border-main px-3 text-xs text-text-secondary hover:border-error hover:text-error"
                                                    onClick={() => { editCustomModel(removeNode(customModel, selectedNode.id)); setSelectedNodeId(null); }}
                                                >
                                                    <Trash2 aria-hidden="true" size={13} /> Delete node
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {selectedEdge && (
                                        <div className="mt-4 rounded-2xl border border-border-main bg-main-bg/60 p-4">
                                            <p className="tf-eyebrow">
                                                EDGE {labelMap.get(selectedEdge.source)} {customModel.direction === 'directed' ? '→' : '—'} {labelMap.get(selectedEdge.target)}
                                            </p>
                                            <label className="mt-3 block text-sm text-text-secondary">
                                                Weight
                                                <input
                                                    aria-label="Edge weight"
                                                    className="tf-input mt-1"
                                                    type="number"
                                                    step="any"
                                                    value={selectedEdge.weight}
                                                    onChange={(event) => {
                                                        const result = setEdgeWeight(customModel, selectedEdge.id, Number(event.target.value));
                                                        if (result.ok) editCustomModel(result.model);
                                                    }}
                                                />
                                            </label>
                                            <button
                                                type="button"
                                                className="tf-button mt-3 min-h-9 border border-border-main px-3 text-xs text-text-secondary hover:border-error hover:text-error"
                                                onClick={() => { editCustomModel(removeEdge(customModel, selectedEdge.id)); setSelectedEdgeId(null); }}
                                            >
                                                <Trash2 aria-hidden="true" size={13} /> Delete edge
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}

                            {searchMode && !customMode && startOptions.length > 0 && (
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

                            {customMode && customModel.nodes.length > 0 && (
                                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                                    <label className="text-sm text-text-secondary">
                                        Start
                                        <select
                                            aria-label="Start"
                                            value={effectiveCustomStartId ?? ''}
                                            onChange={(event) => { setCustomStartId(event.target.value || null); setRun(null); setError(null); }}
                                            className={SELECT_CLASS}
                                        >
                                            {customModel.nodes.map((node) => (
                                                <option key={node.id} value={node.id}>{node.label}</option>
                                            ))}
                                        </select>
                                    </label>
                                    <label className="text-sm text-text-secondary">
                                        Goal
                                        <select
                                            aria-label="Goal"
                                            value={effectiveCustomGoalId ?? ''}
                                            onChange={(event) => { setCustomGoalId(event.target.value || null); setRun(null); setError(null); }}
                                            className={SELECT_CLASS}
                                        >
                                            <option value="">— no goal —</option>
                                            {customModel.nodes.map((node) => (
                                                <option key={node.id} value={node.id}>{node.label}</option>
                                            ))}
                                        </select>
                                        {needsGoal && !effectiveCustomGoalId && (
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


                        {searchMode && (
                            <section aria-labelledby="convert-title" className="mt-7 border-t border-border-main pt-5">
                                <p id="convert-title" className="tf-eyebrow">CONVERT TO TREE</p>
                                <p className="mt-2 text-sm leading-5 text-text-secondary">
                                    Turn this graph into a spanning tree or forest, rooted at the
                                    Start node. Unreached components become extra trees.
                                </p>
                                <fieldset className="mt-4">
                                    <legend className="text-sm text-text-secondary">Method</legend>
                                    <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Conversion method">
                                        {([
                                            ['bfs', 'BFS tree'],
                                            ['dfs', 'DFS tree'],
                                            ['mst', 'MST · Kruskal'],
                                        ] as const).map(([id, label]) => (
                                            <button
                                                key={id}
                                                type="button"
                                                aria-pressed={convertMethod === id}
                                                onClick={() => setConvertMethod(id)}
                                                className={`tf-button tf-button-secondary min-h-9 px-3 text-xs ${convertMethod === id ? PICK_PRESSED : PICK_IDLE}`}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                </fieldset>
                                {activeModel?.direction === 'directed' && (
                                    <p className="mt-3 text-xs leading-5 text-warning">
                                        {convertMethod === 'mst'
                                            ? 'MST is an undirected notion: directed edges are treated as undirected for Kruskal.'
                                            : 'BFS/DFS follow edge direction; nodes unreachable from Start root their own trees.'}
                                    </p>
                                )}
                                <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-text-secondary">
                                    <input
                                        type="checkbox"
                                        aria-label="Show non-tree edges"
                                        checked={showNonTreeEdges}
                                        onChange={(event) => setShowNonTreeEdges(event.target.checked)}
                                        className="h-4 w-4 accent-[#c4ff68]"
                                    />
                                    Show non-tree edges (dashed)
                                </label>
                                <button
                                    type="button"
                                    onClick={handleConvert}
                                    disabled={!activeModel || activeModel.nodes.length === 0}
                                    className="tf-button tf-button-primary mt-4 w-full disabled:opacity-50"
                                >
                                    {activeConversion ? 'Re-run conversion' : 'Convert to tree'}
                                </button>
                                <p className="mt-2 text-xs leading-5 text-text-muted">
                                    Works on the example and on your own graph. Converting never
                                    changes the graph — go back any time. Editing the graph or
                                    changing Start clears the conversion.
                                </p>
                            </section>
                        )}
                    </SettingsPanel>

                    <div className="tf-stage">
                        <div className="tf-float tf-float-toolbar">
                            <SettingsPanelToggle
                                open={settingsOpen}
                                onToggle={() => setSettingsOpen((open) => !open)}
                                panelId="graph-workspace-settings"
                            />
                            <span className="hidden border-l border-white/10 pl-3 font-mono text-[11px] uppercase text-text-muted lg:block">
                                {customMode ? 'Your graph' : exampleTitle}
                            </span>
                        </div>
                        {customMode && !activeConversion && (
                            <div className="tf-float tf-vtoolbar" role="group" aria-label="Canvas editor tools">
                                {([
                                    ['move', 'Move / select', MousePointer2],
                                    ['add-node', 'Add node', Plus],
                                    ['add-edge', 'Add edge', Spline],
                                    ['delete', 'Delete', Trash2],
                                ] as const).map(([id, label, Icon]) => (
                                    <button
                                        key={id}
                                        type="button"
                                        title={label}
                                        aria-label={label}
                                        aria-pressed={tool === id}
                                        onClick={() => { setTool(id); setConnectFromId(null); setEditorNotice(null); }}
                                        className="tf-tool-btn"
                                    >
                                        <Icon aria-hidden="true" size={17} />
                                    </button>
                                ))}
                            </div>
                        )}
                        {activeConversion ? (
                            <section aria-labelledby="converted-title" className="absolute inset-0 overflow-y-auto p-3 pt-20 sm:p-5 sm:pt-20">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <p id="converted-title" className="tf-eyebrow">CONVERTED TREE</p>
                                        <h2 className="mt-2 text-lg font-medium">
                                            {GRAPH_TO_TREE_LABELS[activeConversion.method]}
                                            {activeConversion.roots.length > 1 ? ` · forest of ${activeConversion.roots.length} trees` : ''}
                                        </h2>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setConversion(null)}
                                        className="tf-button tf-button-secondary min-h-10 px-3 text-sm"
                                    >
                                        <ArrowLeft aria-hidden="true" size={15} /> Back to graph
                                    </button>
                                </div>

                                <figure className="mt-4 h-[52dvh] min-h-72">
                                    <GraphTreeCanvas
                                        conversion={activeConversion}
                                        labels={labelMap}
                                        showNonTreeEdges={showNonTreeEdges}
                                    />
                                    <figcaption className="tf-legend">
                                        solid lime = tree edge (weight beside it) · dashed violet = non-tree edge with its classification
                                    </figcaption>
                                </figure>

                                <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-text-secondary">
                                    <input
                                        type="checkbox"
                                        aria-label="Show non-tree edges in tree view"
                                        checked={showNonTreeEdges}
                                        onChange={(event) => setShowNonTreeEdges(event.target.checked)}
                                        className="h-4 w-4 accent-[#c4ff68]"
                                    />
                                    Show non-tree edges (dashed)
                                </label>

                                <dl className="mt-4 grid grid-cols-2 gap-px border border-border-main bg-border-main text-sm sm:grid-cols-3">
                                    {[
                                        ['Method', GRAPH_TO_TREE_LABELS[activeConversion.method]],
                                        [activeConversion.roots.length === 1 ? 'Root' : 'Roots', activeConversion.roots.map((rootId) => labelMap.get(rootId) ?? rootId).join(', ')],
                                        ['Nodes', String(activeConversion.nodeCount)],
                                        ['Tree edges', String(activeConversion.treeEdges.length)],
                                        ['Non-tree edges', String(activeConversion.nonTreeEdges.length)],
                                        [activeConversion.method === 'mst' ? 'MST cost' : 'Tree weight', formatMetric(activeConversion.totalWeight)],
                                    ].map(([term, value]) => (
                                        <div key={term} className="bg-[#0c0e0d] px-3 py-2">
                                            <dt className="text-xs text-text-muted">{term}</dt>
                                            <dd className="mt-0.5 font-mono text-text-primary">{value}</dd>
                                        </div>
                                    ))}
                                </dl>

                                {activeConversion.directedTreatedAsUndirected && (
                                    <p className="mt-3 text-xs leading-5 text-warning">
                                        This graph is directed; Kruskal treated every edge as undirected.
                                    </p>
                                )}
                                {activeConversion.roots.length > 1 && (
                                    <p className="mt-3 text-xs leading-5 text-text-muted">
                                        The graph is not fully connected from Start, so each unreached
                                        component is shown as its own tree in the forest.
                                    </p>
                                )}
                                {showNonTreeEdges && activeConversion.nonTreeEdges.length > 0 && (
                                    <div className="mt-4">
                                        <p className="tf-eyebrow">NON-TREE EDGES</p>
                                        <ul aria-label="Non-tree edges" className="mt-2 flex flex-wrap gap-2">
                                            {activeConversion.nonTreeEdges.map((edge) => (
                                                <li key={edge.edgeId} className="tf-chip">
                                                    {labelMap.get(edge.sourceId) ?? edge.sourceId}
                                                    {' — '}
                                                    {labelMap.get(edge.targetId) ?? edge.targetId}
                                                    {' · '}{NON_TREE_EDGE_LABELS[edge.kind]}
                                                    {' · w '}{formatMetric(edge.weight)}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                                {!showNonTreeEdges && activeConversion.nonTreeEdges.length > 0 && (
                                    <p className="mt-3 text-xs text-text-muted">
                                        {activeConversion.nonTreeEdges.length} non-tree edge{activeConversion.nonTreeEdges.length === 1 ? ' is' : 's are'} hidden.
                                    </p>
                                )}
                            </section>
                        ) : (
                            <>
                        <section aria-labelledby="canvas-title" className="absolute inset-0">
                            <p id="canvas-title" className="sr-only">Live canvas</p>

                            {searchMode && activeModel && (
                                <div className="absolute inset-0 flex">
                                    <figure className="relative min-w-0 flex-1">
                                        {customMode ? (
                                            <GraphEditorCanvas
                                                model={customModel}
                                                tool={tool}
                                                startId={startId}
                                                goalId={goalId}
                                                selectedNodeId={selectedNodeId}
                                                selectedEdgeId={selectedEdgeId}
                                                connectFromId={connectFromId}
                                                state={playbackState}
                                                onAddNode={handleAddNode}
                                                onMoveNode={(nodeId, x, y) => setCustomModel((model) => moveNode(model, nodeId, x, y))}
                                                onNodeActivate={handleNodeActivate}
                                                onEdgeActivate={handleEdgeActivate}
                                                onBackgroundActivate={() => {
                                                    setSelectedNodeId(null);
                                                    setSelectedEdgeId(null);
                                                    setConnectFromId(null);
                                                }}
                                            />
                                        ) : (
                                            <GraphCanvas
                                                model={activeModel}
                                                labels={labelMap}
                                                startId={startId}
                                                goalId={goalId}
                                                title={exampleTitle}
                                                state={playbackState}
                                            />
                                        )}
                                        <figcaption className="tf-legend">
                                            {customMode
                                                ? 'lime = start / current · dashed ring = goal · cyan = selected · thick lime = final path'
                                                : 'filled = start · dashed ring = goal · lime = current / relaxed · thick = final path'}
                                        </figcaption>
                                    </figure>
                                    <figure className="relative hidden w-[300px] shrink-0 border-l border-white/10 bg-[#0b0f0c]/80 backdrop-blur-md md:block xl:w-[340px]">
                                        <p className="tf-eyebrow absolute left-3 top-3 z-10">DISCOVERY TREE</p>
                                        <OccurrenceTreeCanvas
                                            tree={playback.timeline.treeAt(playback.index)}
                                            labels={labelMap}
                                            state={playbackState}
                                        />
                                        <figcaption className="tf-legend">
                                            one node per discovery event — skips never appear in this tree
                                        </figcaption>
                                    </figure>
                                </div>
                            )}
                            {!searchMode && gameTree && (
                                <figure className="absolute inset-0">
                                    <GameTreeCanvas tree={gameTree} title={exampleTitle} state={playbackState} />
                                    <figcaption className="tf-legend">
                                        v = utility or propagated value · α β = moving bounds · dashed = pruned or unread
                                    </figcaption>
                                </figure>
                            )}
                            {searchMode && !activeModel && (
                                <p className="mt-4 text-sm text-text-muted">Select an example graph to draw it.</p>
                            )}
                            {!searchMode && !gameTree && (
                                <p className="mt-4 text-sm text-text-muted">Select an example tree to draw it.</p>
                            )}
                        </section>

                        <div className="tf-float tf-dock !max-h-[38dvh]"><div className="grid items-start gap-5 xl:grid-cols-[1.15fr_1fr_1.2fr]">
                        <section aria-labelledby="playback-title">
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

                        <section aria-labelledby="result-title">
                            <p id="result-title" className="tf-eyebrow">RESULT</p>
                            {!run && (
                                <p className="mt-2 text-sm leading-6 text-text-muted">
                                    No run yet — the summary appears once you press Run algorithm.
                                </p>
                            )}
                            {searchRun && <SearchResultSummary run={searchRun} labels={labelMap} done={done} />}
                            {gameRun && <GameResultSummary run={gameRun} tree={gameTree} done={done} />}
                        </section>

                        <section aria-labelledby="trace-title">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <p id="trace-title" className="tf-eyebrow">EVENT TRACE</p>
                                <p className="font-mono text-xs text-text-muted">{events.length} events</p>
                            </div>
                            {events.length === 0 ? (
                                <p className="mt-3 text-sm leading-6 text-text-muted">
                                    No run yet — press Run algorithm to record a trace.
                                </p>
                            ) : (
                                <ol className="mt-3 max-h-44 divide-y divide-white/5 overflow-y-auto">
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
                        </div></div>

                            </>
                        )}

                        <p className="tf-float tf-float-chip hidden xl:block">
                            <Link to="/learn" className="font-medium text-accent-lime hover:text-accent-lime-hover">
                                Algorithm chapters →
                            </Link>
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
    const visitedOrder: GraphNodeId[] = [];
    for (const event of run.events) {
        if (event.type === 'node-discovered' && !visitedOrder.includes(event.nodeId)) {
            visitedOrder.push(event.nodeId);
        }
    }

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
                    <div className="border-t border-border-main pt-3">
                        <p className="tf-eyebrow">VISIT ORDER · {visitedOrder.length} NODES · {run.events.length} STEPS</p>
                        <ol aria-label="Visit order" className="mt-2 flex flex-wrap items-center gap-1.5">
                            {visitedOrder.map((id, index) => (
                                <li key={`${id}-${index}`} className="tf-chip">
                                    <span className="text-text-muted">{index + 1}</span> {label(id)}
                                </li>
                            ))}
                        </ol>
                    </div>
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
