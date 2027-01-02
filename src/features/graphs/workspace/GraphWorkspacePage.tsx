import { ArrowLeft, BookOpen, Copy, Eraser, Flag, Hand, ListTree, MousePointer2, Network, Play, Plus, RotateCcw, Shapes, Spline, Trash2, TreeDeciduous, Waypoints } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { RepositoryLink } from '../../../app/RepositoryLink';
import { SettingsPanel, SettingsPanelToggle, SettingsSection } from '../../../app/SettingsPanel';
import { OutputPanel, OutputPanelToggle, OutputSection, TraceList } from '../../../app/OutputPanel';
import { OUTPUT_PANEL_WIDTH, SETTINGS_PANEL_WIDTH, useResizablePanel, workspaceGridStyle } from '../../../app/panelResize';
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
    setNodeGValue,
    setNodeHeuristic,
    setNodeLabel,
    setNodeValues,
} from '../../../graphs/core/model';
import { SeoHead } from '../../../app/SeoHead';
import { CanvasLegend } from '../../../visualization/canvasChrome';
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
import { euclideanHeuristics, fillMissingHeuristics, missingHeuristicNodes } from '../../../graphs/weights';
import { PlaybackControls } from '../playback/PlaybackControls';
import { usePlayback } from '../playback/usePlayback';
import { GameTreeCanvas } from './GameTreeCanvas';
import { GraphCanvas } from './GraphCanvas';
import { EditorTool, GraphEditorCanvas } from './GraphEditorCanvas';
import { readCustomGraph, starterGraph, writeCustomGraph } from './customGraphStorage';
import { GraphTreeCanvas } from './GraphTreeCanvas';
import { OccurrenceTreeCanvas } from './OccurrenceTreeCanvas';
import { formatMetric } from './statusStyles';
import {
    boolOr,
    isRecord,
    oneOf,
    readWorkspaceState,
    stringArray,
    stringOrNull,
    writeWorkspaceState,
} from '../../../app/workspaceState';
import {
    SavedIndicator,
    ShortcutsHelpButton,
    ShortcutsHelpDialog,
    UndoRedoButtons,
    WorkspaceToast,
    type SaveStatus,
    type ToastState,
} from '../../../app/workspaceUx';
import { useModelHistory, useWorkspaceShortcuts } from '../../../app/workspaceHooks';
import {
    copyGraphSelection,
    pasteGraphClipboard,
    type GraphClipboard,
} from '../../../graphs/clipboard';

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

const SELECT_CLASS = 'tf-select';

const GRAPH_UI_KEY = 'treeforge:ui:graph:v1';
const EDITOR_TOOLS: EditorTool[] = ['move', 'pan', 'add-node', 'add-edge', 'delete'];

interface GraphUiState {
    algorithm: AlgorithmId;
    exampleId: string;
    startLabel: string;
    goalLabel: string;
    source: 'example' | 'custom';
    tool: EditorTool;
    customStartId: GraphNodeId | null;
    customGoalId: GraphNodeId | null;
    selectedNodeIds: GraphNodeId[];
    selectedNodeId: GraphNodeId | null;
    settingsOpen: boolean;
    outputOpen: boolean;
    outputTab: 'trace' | 'discovery';
    convertMethod: GraphToTreeMethod;
    showNonTreeEdges: boolean;
}

/**
 * Restore exactly where the user left the graph workspace: Build your own
 * vs a named example, algorithm, start/goal, tool, selection and panels.
 * Anything that no longer resolves (deleted node, unknown example) falls
 * back to that field's default instead of breaking the page.
 */
function readGraphUi(customModel: GraphModel): GraphUiState {
    const fallback: GraphUiState = {
        algorithm: 'dfs',
        exampleId: DEFAULT_SEARCH_EXAMPLE_ID,
        startLabel: 'A',
        goalLabel: 'E',
        source: 'example',
        tool: 'move',
        customStartId: null,
        customGoalId: null,
        selectedNodeIds: [],
        selectedNodeId: null,
        settingsOpen: defaultSettingsOpen(),
        outputOpen: false,
        outputTab: 'trace',
        convertMethod: 'bfs',
        showNonTreeEdges: true,
    };
    const { data } = readWorkspaceState<GraphUiState>(GRAPH_UI_KEY, (value) => {
        if (!isRecord(value)) return null;
        const algorithm = oneOf(value.algorithm, ALL_ALGORITHMS) ?? fallback.algorithm;
        const search = isSearchAlgorithm(algorithm);
        const wantedExample = typeof value.exampleId === 'string' ? value.exampleId : '';
        const exampleId = search
            ? (getSearchExample(wantedExample) ? wantedExample : DEFAULT_SEARCH_EXAMPLE_ID)
            : (gameExamples.some((example) => example.id === wantedExample)
                ? wantedExample
                : DEFAULT_GAME_EXAMPLE_ID);
        const example = search ? getSearchExample(exampleId) : undefined;
        const labels = new Set(example?.nodes.map((node) => node.label) ?? []);
        const customIds = new Set(customModel.nodes.map((node) => node.id));
        const selectedNodeIds = stringArray(value.selectedNodeIds).filter((id) => customIds.has(id));
        const selectedNodeId = stringOrNull(value.selectedNodeId);
        const customStartId = stringOrNull(value.customStartId);
        const customGoalId = stringOrNull(value.customGoalId);
        return {
            algorithm,
            exampleId,
            startLabel: typeof value.startLabel === 'string' && labels.has(value.startLabel)
                ? value.startLabel
                : example?.defaultConfig.startLabel ?? fallback.startLabel,
            goalLabel: typeof value.goalLabel === 'string'
                && (value.goalLabel === '' || labels.has(value.goalLabel))
                ? value.goalLabel
                : example?.defaultConfig.goalLabel ?? fallback.goalLabel,
            source: oneOf(value.source, ['example', 'custom'] as const) ?? fallback.source,
            tool: oneOf(value.tool, EDITOR_TOOLS) ?? fallback.tool,
            customStartId: customStartId && customIds.has(customStartId) ? customStartId : null,
            customGoalId: customGoalId && customIds.has(customGoalId) ? customGoalId : null,
            selectedNodeIds,
            selectedNodeId: selectedNodeId && customIds.has(selectedNodeId) ? selectedNodeId : null,
            settingsOpen: boolOr(value.settingsOpen, fallback.settingsOpen),
            outputOpen: boolOr(value.outputOpen, fallback.outputOpen),
            outputTab: oneOf(value.outputTab, ['trace', 'discovery'] as const) ?? fallback.outputTab,
            convertMethod: oneOf(value.convertMethod, ['bfs', 'dfs', 'mst'] as const) ?? fallback.convertMethod,
            showNonTreeEdges: boolOr(value.showNonTreeEdges, fallback.showNonTreeEdges),
        };
    });
    return data ?? fallback;
}


export function GraphWorkspacePage() {
    const [customModel, setCustomModel] = useState<GraphModel>(() => readCustomGraph());
    const [initialUi] = useState(() => readGraphUi(customModel));
    const [algorithm, setAlgorithm] = useState<AlgorithmId>(initialUi.algorithm);
    const [exampleId, setExampleId] = useState(initialUi.exampleId);
    const [startLabel, setStartLabel] = useState(initialUi.startLabel);
    const [goalLabel, setGoalLabel] = useState(initialUi.goalLabel);
    const [run, setRun] = useState<SearchRun | GameRun | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [source, setSource] = useState<'example' | 'custom'>(initialUi.source);
    const [tool, setTool] = useState<EditorTool>(initialUi.tool);
    const [customStartId, setCustomStartId] = useState<GraphNodeId | null>(initialUi.customStartId);
    const [customGoalId, setCustomGoalId] = useState<GraphNodeId | null>(initialUi.customGoalId);
    const [selectedNodeId, setSelectedNodeId] = useState<GraphNodeId | null>(initialUi.selectedNodeId);
    const [selectedNodeIds, setSelectedNodeIds] = useState<Set<GraphNodeId>>(
        () => new Set(initialUi.selectedNodeIds),
    );
    const [selectedEdgeId, setSelectedEdgeId] = useState<GraphEdgeId | null>(null);
    const [connectFromId, setConnectFromId] = useState<GraphNodeId | null>(null);
    const [editorNotice, setEditorNotice] = useState<string | null>(null);
    const [settingsOpen, setSettingsOpen] = useState(initialUi.settingsOpen);
    const [outputOpen, setOutputOpen] = useState(initialUi.outputOpen);
    const [toast, setToast] = useState<ToastState | null>(null);
    const [helpOpen, setHelpOpen] = useState(false);
    const [modelSaveStatus, setModelSaveStatus] = useState<SaveStatus>('saved');
    const [uiSaveStatus, setUiSaveStatus] = useState<SaveStatus>('saved');
    const clipboardRef = useRef<GraphClipboard | null>(null);
    const pasteCountRef = useRef(0);

    const showToast = useCallback((message: string, onUndo?: () => void) => {
        setToast({
            id: Date.now(),
            message,
            ...(onUndo ? { actionLabel: 'Undo', onAction: onUndo } : {}),
        });
    }, []);
    const settingsPanel = useResizablePanel(SETTINGS_PANEL_WIDTH);
    const outputPanel = useResizablePanel(OUTPUT_PANEL_WIDTH);
    const [outputTab, setOutputTab] = useState<'trace' | 'discovery'>(initialUi.outputTab);

    // The output sidebar auto-opens on every successful run; on mobile it
    // is a drawer, so it replaces the settings drawer instead of stacking.
    const openOutput = () => {
        setOutputOpen(true);
        if (isMobileViewport()) setSettingsOpen(false);
    };
    const toggleOutput = () => {
        if (outputOpen) setOutputOpen(false);
        else openOutput();
    };
    const toggleSettings = () => {
        if (!settingsOpen && isMobileViewport()) setOutputOpen(false);
        setSettingsOpen((open) => !open);
    };
    const [convertMethod, setConvertMethod] = useState<GraphToTreeMethod>(initialUi.convertMethod);
    const [showNonTreeEdges, setShowNonTreeEdges] = useState(initialUi.showNonTreeEdges);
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

    // Autosave the model and the current place, so a refresh returns
    // here, not to the default example. Writes are refused (stale) if
    // another tab saved a newer state meanwhile.
    useEffect(() => {
        setModelSaveStatus(writeCustomGraph(customModel));
        setUiSaveStatus(writeWorkspaceState<GraphUiState>(GRAPH_UI_KEY, {
            algorithm,
            exampleId,
            startLabel,
            goalLabel,
            source,
            tool,
            customStartId,
            customGoalId,
            selectedNodeIds: Array.from(selectedNodeIds),
            selectedNodeId,
            settingsOpen,
            outputOpen,
            outputTab,
            convertMethod,
            showNonTreeEdges,
        }));
    }, [
        customModel, algorithm, exampleId, startLabel, goalLabel, source, tool,
        customStartId, customGoalId, selectedNodeIds, selectedNodeId,
        settingsOpen, outputOpen, outputTab, convertMethod, showNonTreeEdges,
    ]);

    const saveStatus: SaveStatus = modelSaveStatus === 'stale' || uiSaveStatus === 'stale'
        ? 'stale'
        : modelSaveStatus === 'error' || uiSaveStatus === 'error'
            ? 'error'
            : 'saved';

    const events = run?.events ?? EMPTY_EVENTS;
    const playback = usePlayback(events, { autoPlay: true });
    const playbackState = playback.state;
    const done = playbackState.phase === 'done';

    const effectiveOutputTab = searchMode ? outputTab : 'trace';
    const visitedSoFar = useMemo(() => {
        const order: GraphNodeId[] = [];
        for (const event of events.slice(0, playback.index + 1)) {
            if (event.type === 'node-discovered' && !order.includes(event.nodeId)) {
                order.push(event.nodeId);
            }
        }
        return order;
    }, [events, playback.index]);

    const handleOutputTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (!searchMode) return;
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft'
            && event.key !== 'Home' && event.key !== 'End') return;
        event.preventDefault();
        const next = event.key === 'Home'
            ? 'trace'
            : event.key === 'End'
                ? 'discovery'
                : effectiveOutputTab === 'trace' ? 'discovery' : 'trace';
        setOutputTab(next);
        document.getElementById(`graph-output-tab-${next}`)?.focus();
    };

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

    // Undo/redo over custom-graph snapshots: every edit (add, delete,
    // move, connect, rename, weight, g/h, clear) is one step; drags and
    // typing collapse into a single step.
    const applyHistoryModel = useCallback((next: GraphModel) => {
        setCustomModel(next);
        setRun(null);
        setError(null);
        setConversion(null);
        setConnectFromId(null);
        const ids = new Set(next.nodes.map((node) => node.id));
        setSelectedNodeIds((current) => new Set(Array.from(current).filter((id) => ids.has(id))));
        setSelectedNodeId((current) => (current && ids.has(current) ? current : null));
        setSelectedEdgeId((current) => (
            current && next.edges.some((edge) => edge.id === current) ? current : null
        ));
    }, []);
    const history = useModelHistory(customModel, applyHistoryModel);

    const pasteClipboard = useCallback((clipboard: GraphClipboard) => {
        pasteCountRef.current += 1;
        const step = 40 * ((pasteCountRef.current - 1) % 4 + 1);
        setCustomModel((current) => {
            const result = pasteGraphClipboard(
                current,
                clipboard,
                { x: step, y: step },
                { width: 900, height: 560, margin: 30 },
            );
            setSelectedNodeIds(new Set(result.newNodeIds));
            setSelectedNodeId(result.newNodeIds[0] ?? null);
            return result.model;
        });
        setSelectedEdgeId(null);
        setRun(null);
        setError(null);
        setConversion(null);
    }, []);

    const copySelection = useCallback((): GraphClipboard | null => {
        const clipboard = copyGraphSelection(customModel, selectedNodeIds);
        if (clipboard) {
            clipboardRef.current = clipboard;
            pasteCountRef.current = 0;
        }
        return clipboard;
    }, [customModel, selectedNodeIds]);

    const handleCopy = useCallback(() => {
        if (!customMode) return;
        const clipboard = copySelection();
        showToast(clipboard
            ? `Copied ${clipboard.nodes.length} node${clipboard.nodes.length === 1 ? '' : 's'} — Ctrl+V pastes.`
            : 'Select a node first, then copy.');
    }, [customMode, copySelection, showToast]);

    const handlePaste = useCallback(() => {
        if (!customMode) return;
        if (!clipboardRef.current) {
            showToast('Nothing copied yet — select nodes and press Ctrl+C.');
            return;
        }
        pasteClipboard(clipboardRef.current);
        showToast('Pasted. Names were made unique; weights and g/h came along.');
    }, [customMode, pasteClipboard, showToast]);

    const handleDuplicate = useCallback(() => {
        if (!customMode) return;
        const clipboard = copySelection();
        if (!clipboard) {
            showToast('Select a node first, then duplicate.');
            return;
        }
        pasteClipboard(clipboard);
        showToast(`Duplicated ${clipboard.nodes.length} node${clipboard.nodes.length === 1 ? '' : 's'}.`);
    }, [customMode, copySelection, pasteClipboard, showToast]);

    const handleSelectAll = useCallback(() => {
        if (!customMode) return;
        setSelectedNodeIds(new Set(customModel.nodes.map((node) => node.id)));
        setSelectedNodeId(customModel.nodes[0]?.id ?? null);
        setSelectedEdgeId(null);
    }, [customMode, customModel]);

    const handleRenameShortcut = useCallback(() => {
        if (!customMode || !selectedNodeId) return;
        setSettingsOpen(true);
        window.requestAnimationFrame(() => {
            const input = document.getElementById('graph-node-label') as HTMLInputElement | null;
            input?.focus();
            input?.select();
        });
    }, [customMode, selectedNodeId]);

    useWorkspaceShortcuts({
        onUndo: customMode ? history.undo : undefined,
        onRedo: customMode ? history.redo : undefined,
        onCopy: customMode ? handleCopy : undefined,
        onPaste: customMode ? handlePaste : undefined,
        onDuplicate: customMode ? handleDuplicate : undefined,
        onSelectAll: customMode ? handleSelectAll : undefined,
        onRename: customMode ? handleRenameShortcut : undefined,
        onToggleHelp: () => setHelpOpen((open) => !open),
    });

    const handleAddNode = (x: number, y: number) => {
        const result = addNode(customModel, { x, y });
        if (!result.ok) {
            setEditorNotice(result.error);
            return;
        }
        editCustomModel(result.model);
        setSelectedNodeId(result.nodeId);
        setSelectedNodeIds(new Set([result.nodeId]));
        setSelectedEdgeId(null);
        setEditorNotice(null);
    };

    const handleNodeActivate = (nodeId: GraphNodeId) => {
        if (tool === 'delete') {
            editCustomModel(removeNode(customModel, nodeId));
            if (selectedNodeId === nodeId) setSelectedNodeId(null);
            setSelectedNodeIds((current) => {
                const next = new Set(current);
                next.delete(nodeId);
                return next;
            });
            if (connectFromId === nodeId) setConnectFromId(null);
            return;
        }
        if (tool === 'add-edge') {
            if (!connectFromId) {
                setConnectFromId(nodeId);
                setSelectedNodeId(nodeId);
                setSelectedNodeIds(new Set([nodeId]));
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
            setSelectedNodeIds(new Set());
            setEditorNotice('Edge added. Select it to change its weight.');
            return;
        }
        setSelectedNodeId(nodeId);
        setSelectedNodeIds(new Set([nodeId]));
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
        setSelectedNodeIds(new Set());
    };

    const handleSelectionChange = (ids: Set<GraphNodeId>, primaryId: GraphNodeId | null) => {
        setSelectedNodeIds(ids);
        setSelectedNodeId(primaryId);
        setSelectedEdgeId(null);
        if (ids.size === 0) setConnectFromId(null);
    };

    /** Bulk delete for a marquee/Shift selection (edges go with their nodes). */
    const handleDeleteSelected = () => {
        if (selectedNodeIds.size === 0) return;
        let next = customModel;
        for (const nodeId of selectedNodeIds) {
            next = removeNode(next, nodeId);
        }
        editCustomModel(next);
        if (connectFromId && selectedNodeIds.has(connectFromId)) setConnectFromId(null);
        setSelectedNodeId(null);
        setSelectedNodeIds(new Set());
        setSelectedEdgeId(null);
        setEditorNotice(`Deleted ${selectedNodeIds.size} node${selectedNodeIds.size === 1 ? '' : 's'}.`);
        showToast(
            `Deleted ${selectedNodeIds.size} node${selectedNodeIds.size === 1 ? '' : 's'}.`,
            history.undo,
        );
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
        // The conversion summary lives in the right output sidebar, so
        // converting opens it (on mobile it replaces the settings drawer).
        openOutput();
    };

    const handleRun = () => {
        setConversion(null);
        setError(null);

        if (!isSearchAlgorithm(algorithm)) {
            if (!gameTree) {
                setError('Select an example game tree to run.');
                return;
            }
            setRun(algorithm === 'minimax' ? runMinimax(gameTree) : runAlphaBeta(gameTree));
            openOutput();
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

        openOutput();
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
                    <h1 className="truncate text-sm font-medium tracking-tight">Graph workspace</h1>
                </div>
                <nav aria-label="Main navigation" className="flex shrink-0 items-center gap-1 sm:gap-2">
                    <Link to="/learn" aria-label="Learn" data-tip="Learn" data-tip-pos="bottom" className="tf-tip tf-icon-btn hidden sm:inline-flex"><BookOpen aria-hidden="true" size={17} /></Link>
                    <Link to="/workspace/bst" aria-label="Tree workspace" data-tip="Tree workspace" data-tip-pos="bottom" className="tf-tip tf-icon-btn hidden md:inline-flex"><TreeDeciduous aria-hidden="true" size={17} /></Link>
                    <Link to="/workspace/custom" aria-label="My own tree" data-tip="My own tree" data-tip-pos="bottom" className="tf-tip tf-icon-btn hidden md:inline-flex"><Shapes aria-hidden="true" size={17} /></Link>
                    <ShortcutsHelpButton onClick={() => setHelpOpen(true)} />
                    <RepositoryLink />
                </nav>
            </header>

            <main className="flex min-h-0 flex-1 flex-col">

                <div
                    className="tf-workspace-grid"
                data-settings-open={settingsOpen}
                data-output-open={outputOpen}
                style={workspaceGridStyle(settingsPanel.width, outputPanel.width)}
                >
                    <SettingsPanel
                        id="graph-workspace-settings"
                        open={settingsOpen}
                        onClose={() => setSettingsOpen(false)}
                        label="Graph workspace settings"
                        className="tf-settings border-r border-white/10 p-3"
                        resize={settingsPanel.resize}
                    >
                        <SettingsSection icon={Play} title="Run" name="graph-settings" defaultOpen>
                            <div className="flex flex-col gap-2">
                                <label className="tf-field">
                                    <span><Network aria-hidden="true" size={14} /> Algorithm</span>
                                    <select
                                        aria-label="Algorithm"
                                        value={algorithm}
                                        onChange={(event) => switchAlgorithm(event.target.value as AlgorithmId)}
                                        className={SELECT_CLASS}
                                    >
                                        {ALL_ALGORITHMS.map((id) => (
                                            <option key={id} value={id}>{ALGORITHM_LABELS[id]}</option>
                                        ))}
                                    </select>
                                </label>

                                {searchMode && (
                                    <label className="tf-field">
                                        <span><Waypoints aria-hidden="true" size={14} /> Source</span>
                                        <select
                                            aria-label="Graph source"
                                            value={source}
                                            onChange={(event) => { setSource(event.target.value as 'example' | 'custom'); setRun(null); setError(null); setConversion(null); }}
                                            className={SELECT_CLASS}
                                        >
                                            <option value="example">Examples</option>
                                            <option value="custom">Build your own</option>
                                        </select>
                                    </label>
                                )}

                                {!customMode && (
                                    <label className="tf-field">
                                        <span><ListTree aria-hidden="true" size={14} /> {searchMode ? 'Example' : 'Tree'}</span>
                                        <select
                                            aria-label={searchMode ? 'Example graph' : 'Example tree'}
                                            value={exampleId}
                                            onChange={(event) => applyExample(event.target.value)}
                                            className={SELECT_CLASS}
                                        >
                                            {(searchMode ? searchExamples : gameExamples).map((example) => (
                                                <option key={example.id} value={example.id}>{example.title}</option>
                                            ))}
                                        </select>
                                    </label>
                                )}
                                {searchMode && !customMode && builtGraph && (
                                    <button
                                        type="button"
                                        title="Copy this example into my graph"
                                        aria-label="Copy this example into my graph"
                                        className="tf-icon-btn self-end"
                                        onClick={() => {
                                            editCustomModel(importGraph(builtGraph.model));
                                            setSource('custom');
                                            setEditorNotice('Example copied — edit it freely.');
                                            showToast('Example copied into your graph.', history.undo);
                                        }}
                                    >
                                        <Copy aria-hidden="true" size={16} />
                                    </button>
                                )}

                                {searchMode && !customMode && startOptions.length > 0 && (
                                    <div className="grid grid-cols-2 gap-2">
                                        <label className="tf-field !gap-1.5">
                                            <span className="!w-auto"><Play aria-hidden="true" size={13} /> Start</span>
                                            <select aria-label="Start" value={startLabel} onChange={(event) => { setStartLabel(event.target.value); setRun(null); setError(null); }} className={SELECT_CLASS}>
                                                {startOptions.map((label) => <option key={label} value={label}>{label}</option>)}
                                            </select>
                                        </label>
                                        <label className="tf-field !gap-1.5">
                                            <span className="!w-auto"><Flag aria-hidden="true" size={13} /> Goal</span>
                                            <select aria-label="Goal" value={goalLabel} onChange={(event) => { setGoalLabel(event.target.value); setRun(null); setError(null); }} className={SELECT_CLASS}>
                                                <option value="">—</option>
                                                {startOptions.map((label) => <option key={label} value={label}>{label}</option>)}
                                            </select>
                                        </label>
                                        {needsGoal && goalLabel === '' && (
                                            <span className="col-span-2 text-xs text-warning">Goal required by {ALGORITHM_LABELS[algorithm]}.</span>
                                        )}
                                    </div>
                                )}

                                {customMode && customModel.nodes.length > 0 && (
                                    <div className="grid grid-cols-2 gap-2">
                                        <label className="tf-field !gap-1.5">
                                            <span className="!w-auto"><Play aria-hidden="true" size={13} /> Start</span>
                                            <select aria-label="Start" value={effectiveCustomStartId ?? ''} onChange={(event) => { setCustomStartId(event.target.value || null); setRun(null); setError(null); }} className={SELECT_CLASS}>
                                                {customModel.nodes.map((node) => <option key={node.id} value={node.id}>{node.label}</option>)}
                                            </select>
                                        </label>
                                        <label className="tf-field !gap-1.5">
                                            <span className="!w-auto"><Flag aria-hidden="true" size={13} /> Goal</span>
                                            <select aria-label="Goal" value={effectiveCustomGoalId ?? ''} onChange={(event) => { setCustomGoalId(event.target.value || null); setRun(null); setError(null); }} className={SELECT_CLASS}>
                                                <option value="">—</option>
                                                {customModel.nodes.map((node) => <option key={node.id} value={node.id}>{node.label}</option>)}
                                            </select>
                                        </label>
                                        {needsGoal && !effectiveCustomGoalId && (
                                            <span className="col-span-2 text-xs text-warning">Goal required by {ALGORITHM_LABELS[algorithm]}.</span>
                                        )}
                                    </div>
                                )}

                                {error && <p role="alert" className="text-[13px] leading-5 text-error">{error}</p>}
                                {customMode && algorithm === 'astar' && missingHeuristicNodes(customModel).length > 0 && (
                                    <div className="flex flex-col gap-1.5 rounded-lg border border-white/10 p-2">
                                        <p className="text-xs leading-5 text-text-secondary">
                                            Missing h(n) on {missingHeuristicNodes(customModel).map((node) => node.label).join(', ')}.
                                            Double-click a node to set it, use the Editor list, or:
                                        </p>
                                        <div className="flex flex-wrap gap-1.5">
                                            <button type="button" className="tf-button tf-button-secondary min-h-9 flex-[1_1_8.5rem] whitespace-nowrap px-2 text-xs" onClick={() => { editCustomModel(fillMissingHeuristics(customModel, 0)); setEditorNotice('Missing h(n) filled with 0 — A* now behaves like UCS there.'); }}>
                                                Fill missing with 0
                                            </button>
                                            <button
                                                type="button"
                                                className="tf-button tf-button-secondary min-h-9 flex-[1_1_8.5rem] whitespace-nowrap px-2 text-xs disabled:opacity-50"
                                                disabled={!effectiveCustomGoalId}
                                                title={effectiveCustomGoalId ? 'h(n) = straight-line distance to the goal, scaled to edge weights' : 'Pick a goal first'}
                                                onClick={() => { if (effectiveCustomGoalId) { editCustomModel(euclideanHeuristics(customModel, effectiveCustomGoalId)); setEditorNotice('h(n) computed from straight-line distance to the goal, scaled to your edge weights.'); } }}
                                            >
                                                Auto h(n) from goal
                                            </button>
                                        </div>
                                    </div>
                                )}
                                {customMode && (algorithm === 'ucs' || algorithm === 'dijkstra' || algorithm === 'astar')
                                    && customModel.nodes.some((node) => node.gValue !== undefined) && (
                                    <p className="text-xs leading-5 text-text-muted">
                                        Your g(n) values show on the nodes{algorithm === 'astar' ? ' with f = g + h' : ''} for
                                        comparison — the run computes its own g from Start and the edge weights.
                                    </p>
                                )}
                            </div>
                        </SettingsSection>

                        {customMode && (
                            <SettingsSection icon={MousePointer2} title="Editor" name="graph-settings">
                                <div className="flex flex-col gap-2">
                                    <p className="truncate text-xs text-text-muted" title={editorNotice ?? undefined}>
                                        {editorNotice
                                            ?? (tool === 'add-node' ? 'Click the canvas to place a node.'
                                                : tool === 'add-edge' ? 'Click two nodes to connect them.'
                                                    : tool === 'delete' ? 'Click a node or edge to remove it.'
                                                        : tool === 'pan' ? 'Drag to pan. V returns to select; wheel zooms.'
                                                            : 'Drag nodes or marquee-select; Shift+click adds.')}
                                    </p>
                                    <label className="tf-field">
                                        <span><Spline aria-hidden="true" size={14} /> Edges</span>
                                        <select
                                            aria-label="Edge direction"
                                            value={customModel.direction}
                                            onChange={(event) => editCustomModel(setDirection(customModel, event.target.value as 'undirected' | 'directed'))}
                                            className={SELECT_CLASS}
                                        >
                                            <option value="undirected">Undirected</option>
                                            <option value="directed">Directed →</option>
                                        </select>
                                    </label>
                                    <div className="flex items-center gap-1">
                                        <button type="button" title="Starter graph" aria-label="Starter graph" className="tf-icon-btn" onClick={() => { editCustomModel(starterGraph()); setSelectedNodeId(null); setSelectedNodeIds(new Set()); setSelectedEdgeId(null); setEditorNotice('Starter graph restored.'); showToast('Starter graph restored.', history.undo); }}>
                                            <RotateCcw aria-hidden="true" size={16} />
                                        </button>
                                        <button type="button" title="Clear canvas" aria-label="Clear canvas" className="tf-icon-btn" onClick={() => { editCustomModel(createGraph(customModel.direction)); setSelectedNodeId(null); setSelectedNodeIds(new Set()); setSelectedEdgeId(null); setEditorNotice('Canvas cleared.'); showToast('Canvas cleared.', history.undo); }}>
                                            <Eraser aria-hidden="true" size={16} />
                                        </button>
                                        <span className="ml-auto flex items-center gap-2 text-right font-mono text-[11px] leading-4 text-text-muted">
                                            {customModel.nodes.length} nodes · {customModel.edges.length} edges
                                            <SavedIndicator status={saveStatus} />
                                        </span>
                                    </div>

                                    {selectedNode && (
                                        <div className="flex flex-col gap-2 border-t border-white/10 pt-2">
                                            <p className="tf-eyebrow truncate">Node {selectedNode.label} · name / g(n) / h(n)</p>
                                            <div className="grid grid-cols-3 gap-2">
                                                <input
                                                    key={`${selectedNode.id}:${selectedNode.label}`}
                                                    id="graph-node-label"
                                                    aria-label="Node name"
                                                    title="Node name (Enter saves, Esc cancels)"
                                                    className="tf-input min-w-0"
                                                    defaultValue={selectedNode.label}
                                                    maxLength={12}
                                                    autoComplete="off"
                                                    spellCheck={false}
                                                    onBlur={(event) => {
                                                        if (event.target.value.trim() === selectedNode.label) return;
                                                        const result = setNodeLabel(customModel, selectedNode.id, event.target.value);
                                                        if (result.ok) {
                                                            editCustomModel(result.model);
                                                            setEditorNotice(`Renamed to “${event.target.value.trim()}”.`);
                                                        } else {
                                                            setEditorNotice(result.error);
                                                            event.target.value = selectedNode.label;
                                                        }
                                                    }}
                                                    onKeyDown={(event) => {
                                                        if (event.key === 'Enter') event.currentTarget.blur();
                                                        if (event.key === 'Escape') {
                                                            event.currentTarget.value = selectedNode.label;
                                                            event.currentTarget.blur();
                                                        }
                                                    }}
                                                />
                                                <input aria-label="Node g(n)" title="Your g(n) value for this node (display/comparison; runs compute their own g)" className="tf-input min-w-0" type="number" step="any" min={0} value={selectedNode.gValue ?? ''} placeholder="g(n)" onChange={(event) => { const raw = event.target.value; const result = setNodeGValue(customModel, selectedNode.id, raw === '' ? undefined : Number(raw)); if (result.ok) editCustomModel(result.model); else setEditorNotice(result.error); }} />
                                                <input aria-label="Node heuristic" title="Heuristic h(n) for A*" className="tf-input min-w-0" type="number" step="any" value={selectedNode.heuristic ?? ''} placeholder="h(n)" onChange={(event) => { const raw = event.target.value; const result = setNodeHeuristic(customModel, selectedNode.id, raw === '' ? undefined : Number(raw)); if (result.ok) editCustomModel(result.model); }} />
                                            </div>
                                            <div className="flex items-center gap-1">
                                                <button type="button" title="Set as start" aria-label="Set as start" className="tf-icon-btn" onClick={() => { setCustomStartId(selectedNode.id); setRun(null); }}><Play aria-hidden="true" size={15} /></button>
                                                <button type="button" title="Set as goal" aria-label="Set as goal" className="tf-icon-btn" onClick={() => { setCustomGoalId(selectedNode.id); setRun(null); }}><Flag aria-hidden="true" size={15} /></button>
                                                <button type="button" title="Delete node" aria-label="Delete node" className="tf-icon-btn ml-auto hover:!text-error" onClick={() => { editCustomModel(removeNode(customModel, selectedNode.id)); setSelectedNodeId(null); setSelectedNodeIds(new Set()); }}><Trash2 aria-hidden="true" size={15} /></button>
                                            </div>
                                        </div>
                                    )}
                                    {(customModel.nodes.length > 0 || customModel.edges.length > 0) && (
                                        <details className="border-t border-white/10 pt-2">
                                            <summary className="cursor-pointer text-[13px] text-text-secondary">All weights, g(n) &amp; h(n)</summary>
                                            <p className="mt-1 text-xs leading-5 text-text-muted">Tip: click an edge weight, or double-click a node for its g(n) / h(n). Empty clears a value.</p>
                                            <div className="tf-scroll mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto pr-1">
                                                {customModel.nodes.map((node) => (
                                                    <div key={node.id} className="flex items-center gap-2 text-[13px]">
                                                        <span className="w-8 shrink-0 truncate font-mono">{node.label}</span>
                                                        <input
                                                            aria-label={`g(n) for node ${node.label}`}
                                                            title={`Your g(n) for ${node.label}`}
                                                            className="tf-input min-w-0 flex-1"
                                                            type="number" step="any" min={0}
                                                            value={node.gValue ?? ''}
                                                            placeholder="g(n)"
                                                            onChange={(event) => { const raw = event.target.value; const result = setNodeGValue(customModel, node.id, raw === '' ? undefined : Number(raw)); if (result.ok) editCustomModel(result.model); else setEditorNotice(result.error); }}
                                                        />
                                                        <input
                                                            aria-label={`Heuristic for node ${node.label}`}
                                                            title={`h(n) for ${node.label}`}
                                                            className="tf-input min-w-0 flex-1"
                                                            type="number" step="any" min={0}
                                                            value={node.heuristic ?? ''}
                                                            placeholder="h(n)"
                                                            onChange={(event) => { const raw = event.target.value; const result = setNodeHeuristic(customModel, node.id, raw === '' ? undefined : Number(raw)); if (result.ok) editCustomModel(result.model); else setEditorNotice(result.error); }}
                                                        />
                                                    </div>
                                                ))}
                                                {customModel.edges.map((edge) => (
                                                    <label key={edge.id} className="flex items-center gap-2 text-[13px]">
                                                        <span className="w-16 shrink-0 truncate font-mono">{labelMap.get(edge.source)}{customModel.direction === 'directed' ? '→' : '—'}{labelMap.get(edge.target)}</span>
                                                        <input
                                                            aria-label={`Weight of edge ${labelMap.get(edge.source)} to ${labelMap.get(edge.target)}`}
                                                            className="tf-input min-w-0 flex-1"
                                                            type="number" step="any"
                                                            value={edge.weight}
                                                            onChange={(event) => { if (event.target.value === '') return; const result = setEdgeWeight(customModel, edge.id, Number(event.target.value)); if (result.ok) editCustomModel(result.model); else setEditorNotice(result.error); }}
                                                        />
                                                    </label>
                                                ))}
                                            </div>
                                        </details>
                                    )}
                                    {selectedEdge && (
                                        <div className="flex flex-col gap-2 border-t border-white/10 pt-2">
                                            <p className="tf-eyebrow">Edge {labelMap.get(selectedEdge.source)} {customModel.direction === 'directed' ? '→' : '—'} {labelMap.get(selectedEdge.target)}</p>
                                            <div className="flex items-center gap-1">
                                                <input aria-label="Edge weight" title="Weight" className="tf-input" type="number" step="any" value={selectedEdge.weight} onChange={(event) => { if (event.target.value === '') return; const result = setEdgeWeight(customModel, selectedEdge.id, Number(event.target.value)); if (result.ok) editCustomModel(result.model); else setEditorNotice(result.error); }} />
                                                <button type="button" title="Delete edge" aria-label="Delete edge" className="tf-icon-btn hover:!text-error" onClick={() => { editCustomModel(removeEdge(customModel, selectedEdge.id)); setSelectedEdgeId(null); }}><Trash2 aria-hidden="true" size={15} /></button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </SettingsSection>
                        )}

                        {searchMode && (
                            <SettingsSection icon={TreeDeciduous} title="Convert to tree" name="graph-settings">
                                <div className="flex flex-col gap-2">
                                    <label className="tf-field">
                                        <span><ListTree aria-hidden="true" size={14} /> Method</span>
                                        <select aria-label="Conversion method" value={convertMethod} onChange={(event) => setConvertMethod(event.target.value as GraphToTreeMethod)} className={SELECT_CLASS}>
                                            <option value="bfs">BFS tree</option>
                                            <option value="dfs">DFS tree</option>
                                            <option value="mst">MST · Kruskal</option>
                                        </select>
                                    </label>
                                    {activeModel?.direction === 'directed' && (
                                        <p className="text-xs leading-5 text-warning" title={convertMethod === 'mst' ? 'MST is undirected: directed edges are treated as undirected.' : 'BFS/DFS follow edge direction.'}>
                                            {convertMethod === 'mst' ? 'Directed edges treated as undirected.' : 'Follows edge direction.'}
                                        </p>
                                    )}
                                    <label className="flex cursor-pointer items-center gap-2 text-[13px] text-text-secondary">
                                        <input type="checkbox" aria-label="Show non-tree edges" checked={showNonTreeEdges} onChange={(event) => setShowNonTreeEdges(event.target.checked)} className="h-4 w-4 accent-[#c4ff68]" />
                                        Non-tree edges (dashed)
                                    </label>
                                    <button type="button" onClick={handleConvert} disabled={!activeModel || activeModel.nodes.length === 0} className="tf-button tf-button-secondary min-h-10 w-full disabled:opacity-50">
                                        <TreeDeciduous aria-hidden="true" size={15} /> {activeConversion ? 'Re-run conversion' : 'Convert to tree'}
                                    </button>
                                </div>
                            </SettingsSection>
                        )}

                        <button type="button" onClick={handleRun} className="tf-button tf-button-primary mt-auto min-h-11 w-full shrink-0">
                            <Play aria-hidden="true" size={16} /> Run algorithm
                        </button>
                    </SettingsPanel>

                    <div className="tf-stage">
                        <div className="tf-float tf-float-toolbar max-w-[calc(100%-10rem)]">
                            <SettingsPanelToggle
                                open={settingsOpen}
                                onToggle={toggleSettings}
                                panelId="graph-workspace-settings"
                            />
                            <span className="tf-toolbar-words">
                                <span className="min-w-0 truncate border-l border-white/10 pl-3 font-mono text-[11px] uppercase text-text-muted">
                                    {customMode ? 'Your graph' : exampleTitle}
                                </span>
                            </span>
                            {customMode && <UndoRedoButtons history={history} />}
                            <span className="hidden pr-1 md:inline-flex">
                                <SavedIndicator status={saveStatus} />
                            </span>
                        </div>
                        <div className="tf-float right-3 top-3 p-1.5">
                            <OutputPanelToggle
                                open={outputOpen}
                                onToggle={toggleOutput}
                                panelId="graph-workspace-output"
                                hasRun={run !== null || activeConversion !== null}
                            />
                        </div>
                        {customMode && !activeConversion && (
                            <div className="tf-float tf-vtoolbar" role="group" aria-label="Canvas editor tools">
                                {([
                                    ['move', 'Move / select (V)', MousePointer2],
                                    ['pan', 'Pan canvas (H)', Hand],
                                    ['add-node', 'Add node', Plus],
                                    ['add-edge', 'Add edge', Spline],
                                    ['delete', 'Delete', Trash2],
                                ] as const).map(([id, label, Icon]) => (
                                    <button
                                        key={id}
                                        type="button"
                                        data-tip={label}
                                        data-tip-pos="right"
                                        aria-label={label}
                                        aria-pressed={tool === id}
                                        onClick={() => { setTool(id); setConnectFromId(null); setEditorNotice(null); }}
                                        className="tf-tip tf-tool-btn"
                                    >
                                        <Icon aria-hidden="true" size={17} />
                                    </button>
                                ))}
                            </div>
                        )}
                        {activeConversion ? (
                            <section
                                aria-labelledby="converted-title"
                                className="absolute inset-0 flex min-w-0 flex-col overflow-hidden px-3 pb-3 pt-[4.75rem] sm:px-5 sm:pb-5"
                            >
                                {/* Header sits below the floating toolbars, so the
                                    title and Back button never slide under them. */}
                                <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
                                    <div className="min-w-0">
                                        <p id="converted-title" className="tf-eyebrow">CONVERTED TREE</p>
                                        <h2 className="mt-1 wrap-break-word text-lg font-medium">
                                            {GRAPH_TO_TREE_LABELS[activeConversion.method]}
                                            {activeConversion.roots.length > 1 ? ` · forest of ${activeConversion.roots.length} trees` : ''}
                                        </h2>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setConversion(null)}
                                        aria-label="Back to graph"
                                        className="tf-expand tf-button tf-button-secondary min-h-10 shrink-0 px-3 text-sm"
                                    >
                                        <ArrowLeft aria-hidden="true" size={15} />
                                        <span aria-hidden="true" className="tf-expand-label">Back to graph</span>
                                    </button>
                                </div>

                                <figure className="relative mt-2 min-h-0 min-w-0 flex-1">
                                    <GraphTreeCanvas
                                        conversion={activeConversion}
                                        labels={labelMap}
                                        showNonTreeEdges={showNonTreeEdges}
                                    />
                                    <CanvasLegend text="solid tree edge · dashed non-tree" />
                                </figure>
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
                                                selectedNodeIds={selectedNodeIds}
                                                selectedEdgeId={selectedEdgeId}
                                                connectFromId={connectFromId}
                                                state={playbackState}
                                                onAddNode={handleAddNode}
                                                onMoveNode={(nodeId, x, y) => setCustomModel((model) => moveNode(model, nodeId, x, y))}
                                                onMoveNodes={(moves) => setCustomModel((model) => moves.reduce(
                                                    (next, move) => moveNode(next, move.nodeId, move.x, move.y),
                                                    model,
                                                ))}
                                                onSelectionChange={handleSelectionChange}
                                                onDeleteSelected={handleDeleteSelected}
                                                onCopySelected={handleCopy}
                                                onDuplicateSelected={handleDuplicate}
                                                onToolChange={(nextTool) => { setTool(nextTool); setConnectFromId(null); }}
                                                onNodeActivate={handleNodeActivate}
                                                onEdgeActivate={handleEdgeActivate}
                                                showHeuristics={algorithm === 'astar'}
                                                onSetEdgeWeight={(edgeId, weight) => { const result = setEdgeWeight(customModel, edgeId, weight); if (result.ok) { editCustomModel(result.model); setEditorNotice('Edge weight updated.'); } else setEditorNotice(result.error); }}
                                                onSetNodeValues={(nodeId, values) => {
                                                    const renamed = setNodeLabel(customModel, nodeId, values.label);
                                                    if (!renamed.ok) return renamed.error;
                                                    const result = setNodeValues(renamed.model, nodeId, values);
                                                    if (!result.ok) return result.error;
                                                    editCustomModel(result.model);
                                                    setEditorNotice(`Node “${values.label.trim()}” updated.`);
                                                    return null;
                                                }}
                                                onBackgroundActivate={() => {
                                                    setSelectedNodeId(null);
                                                    setSelectedNodeIds(new Set());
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
                                        <CanvasLegend text={customMode
                                            ? 'double-click node to rename / g(n) / h(n) · click edge weight · Ctrl+C/V copy-paste · ? shortcuts'
                                            : 'filled start · dashed goal · thick path'} />
                                    </figure>
                                </div>
                            )}
                            {!searchMode && gameTree && (
                                <figure className="absolute inset-0">
                                    <GameTreeCanvas tree={gameTree} title={exampleTitle} state={playbackState} />
                                    <CanvasLegend text="v value · α β bounds · dashed pruned" />
                                </figure>
                            )}
                            {searchMode && !activeModel && (
                                <p className="mt-4 text-sm text-text-muted">Select an example graph to draw it.</p>
                            )}
                            {!searchMode && !gameTree && (
                                <p className="mt-4 text-sm text-text-muted">Select an example tree to draw it.</p>
                            )}
                        </section>

                            </>
                        )}
                    </div>

                    <OutputPanel
                        id="graph-workspace-output"
                        open={outputOpen}
                        onClose={() => setOutputOpen(false)}
                        label="Graph output and trace"
                        meta={run ? `${playback.index + 1} / ${events.length}` : 'No run'}
                        resize={outputPanel.resize}
                    >
                        <div className="shrink-0 border-b border-white/10 pb-3">
                            <PlaybackControls playback={playback} />
                            {searchMode && run && (
                                <ul aria-label="Frontier" className="mt-2 flex flex-wrap items-center gap-1.5">
                                    <li className="tf-eyebrow">Frontier</li>
                                    {playbackState.frontier.length === 0 ? (
                                        <li className="text-xs text-text-muted">empty</li>
                                    ) : playbackState.frontier.map((nodeId, position) => (
                                        <li key={`${nodeId}-${position}`} className="tf-chip !px-2 !py-0">
                                            {labelMap.get(nodeId) ?? nodeId}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                        {activeConversion && (
                            <ConversionSummary
                                conversion={activeConversion}
                                labels={labelMap}
                                showNonTreeEdges={showNonTreeEdges}
                                onShowNonTreeEdgesChange={setShowNonTreeEdges}
                            />
                        )}
                        <OutputSection
                            title="Output"
                            className="tf-scroll max-h-[38%] shrink-0 overflow-y-auto border-b border-white/10 py-3 pr-1"
                        >
                            {!run && (
                                <p className="text-[13px] text-text-muted">
                                    No run yet. Run an algorithm and its output lands here.
                                </p>
                            )}
                            {searchRun && visitedSoFar.length > 0 && (
                                <>
                                    <p className="tf-eyebrow">VISITED SO FAR</p>
                                    <ol aria-label="Visited so far" className="mt-2 flex flex-wrap items-center gap-1.5">
                                        {visitedSoFar.map((nodeId, position) => (
                                            <li key={`${nodeId}-${position}`} className="tf-chip">
                                                <span className="text-text-muted">{position + 1}</span>
                                                {labelMap.get(nodeId) ?? nodeId}
                                            </li>
                                        ))}
                                    </ol>
                                </>
                            )}
                            {searchRun && <SearchResultSummary run={searchRun} labels={labelMap} done={done} />}
                            {gameRun && <GameResultSummary run={gameRun} tree={gameTree} done={done} />}
                        </OutputSection>
                        {searchMode ? (
                            <>
                                <div
                                    role="tablist"
                                    aria-label="Trace and discovery tree"
                                    onKeyDown={handleOutputTabKeyDown}
                                    className="mt-3 flex shrink-0 gap-1 border-b border-white/10"
                                >
                                    {([
                                        ['trace', `Trace · ${events.length}`],
                                        ['discovery', 'Discovery'],
                                    ] as const).map(([tab, label]) => (
                                        <button
                                            key={tab}
                                            id={`graph-output-tab-${tab}`}
                                            type="button"
                                            role="tab"
                                            aria-selected={effectiveOutputTab === tab}
                                            aria-controls={`graph-output-panel-${tab}`}
                                            tabIndex={effectiveOutputTab === tab ? 0 : -1}
                                            onClick={() => setOutputTab(tab)}
                                            className={`-mb-px border-b-2 px-2.5 py-2 text-[13px] font-medium transition-colors ${effectiveOutputTab === tab
                                                ? 'border-accent-lime text-text-primary'
                                                : 'border-transparent text-text-muted hover:text-text-primary'
                                                }`}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                                {effectiveOutputTab === 'trace' ? (
                                    <div
                                        id="graph-output-panel-trace"
                                        role="tabpanel"
                                        aria-labelledby="graph-output-tab-trace"
                                        className="flex min-h-0 flex-1 flex-col pt-2"
                                    >
                                        <TraceList
                                            items={events}
                                            currentIndex={playback.index}
                                            label="Event trace"
                                            emptyText="No run yet."
                                        />
                                    </div>
                                ) : (
                                    <figure
                                        id="graph-output-panel-discovery"
                                        role="tabpanel"
                                        aria-labelledby="graph-output-tab-discovery"
                                        className="flex min-h-0 flex-1 flex-col pt-3"
                                    >
                                        <p className="tf-eyebrow">DISCOVERY TREE</p>
                                        <div className="tf-scroll min-h-0 flex-1 overflow-y-auto">
                                            <OccurrenceTreeCanvas
                                                tree={playback.timeline.treeAt(playback.index)}
                                                labels={labelMap}
                                                state={playbackState}
                                            />
                                        </div>
                                        <figcaption className="shrink-0 pt-2 font-mono text-[11px] text-text-muted">
                                            one node per discovery
                                        </figcaption>
                                    </figure>
                                )}
                            </>
                        ) : (
                            <OutputSection title="Trace" className="flex min-h-0 flex-1 flex-col pt-3">
                                <TraceList
                                    items={events}
                                    currentIndex={playback.index}
                                    label="Event trace"
                                    emptyText="No run yet."
                                />
                            </OutputSection>
                        )}
                    </OutputPanel>
                </div>
            </main>
            <WorkspaceToast toast={toast} onDismiss={() => setToast(null)} />
            <ShortcutsHelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
        </div>
    );
}

/**
 * Conversion readout for the right output sidebar: method/root/counts,
 * the non-tree edge toggle + classified chips, and conversion notes.
 * It used to sit under the canvas, where it overflowed the stage and
 * collided with the legend; the sidebar scrolls it instead.
 */
function ConversionSummary({
    conversion,
    labels,
    showNonTreeEdges,
    onShowNonTreeEdgesChange,
}: {
    conversion: GraphToTreeResult;
    labels: ReadonlyMap<GraphNodeId, string>;
    showNonTreeEdges: boolean;
    onShowNonTreeEdgesChange: (show: boolean) => void;
}) {
    return (
        <OutputSection
            title="Converted tree"
            className="tf-scroll max-h-[46%] shrink-0 overflow-x-hidden overflow-y-auto border-b border-white/10 py-3 pr-1"
        >
            <dl className="grid grid-cols-2 gap-px border border-border-main bg-border-main text-sm">
                {[
                    ['Method', GRAPH_TO_TREE_LABELS[conversion.method]],
                    [conversion.roots.length === 1 ? 'Root' : 'Roots', conversion.roots.map((rootId) => labels.get(rootId) ?? rootId).join(', ')],
                    ['Nodes', String(conversion.nodeCount)],
                    ['Tree edges', String(conversion.treeEdges.length)],
                    ['Non-tree edges', String(conversion.nonTreeEdges.length)],
                    [conversion.method === 'mst' ? 'MST cost' : 'Tree weight', formatMetric(conversion.totalWeight)],
                ].map(([term, value]) => (
                    <div key={term} className="min-w-0 bg-[#0c0e0d] px-3 py-2">
                        <dt className="text-xs text-text-muted">{term}</dt>
                        <dd className="mt-0.5 wrap-break-word font-mono text-text-primary">{value}</dd>
                    </div>
                ))}
            </dl>

            <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm text-text-secondary">
                <input
                    type="checkbox"
                    aria-label="Show non-tree edges in tree view"
                    checked={showNonTreeEdges}
                    onChange={(event) => onShowNonTreeEdgesChange(event.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#c4ff68]"
                />
                <span className="min-w-0">Show non-tree edges (dashed)</span>
            </label>

            {conversion.directedTreatedAsUndirected && (
                <p className="mt-3 text-xs leading-5 text-warning">
                    This graph is directed; Kruskal treated every edge as undirected.
                </p>
            )}
            {conversion.roots.length > 1 && (
                <p className="mt-3 text-xs leading-5 text-text-muted">
                    The graph is not fully connected from Start, so each unreached
                    component is shown as its own tree in the forest.
                </p>
            )}
            {showNonTreeEdges && conversion.nonTreeEdges.length > 0 && (
                <div className="mt-4">
                    <p className="tf-eyebrow">NON-TREE EDGES</p>
                    <ul aria-label="Non-tree edges" className="mt-2 flex flex-wrap gap-2">
                        {conversion.nonTreeEdges.map((edge) => (
                            <li key={edge.edgeId} className="tf-chip">
                                {labels.get(edge.sourceId) ?? edge.sourceId}
                                {' — '}
                                {labels.get(edge.targetId) ?? edge.targetId}
                                {' · '}{NON_TREE_EDGE_LABELS[edge.kind]}
                                {' · w '}{formatMetric(edge.weight)}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {!showNonTreeEdges && conversion.nonTreeEdges.length > 0 && (
                <p className="mt-3 text-xs text-text-muted">
                    {conversion.nonTreeEdges.length} non-tree edge{conversion.nonTreeEdges.length === 1 ? ' is' : 's are'} hidden.
                </p>
            )}
        </OutputSection>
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
                <p className="pt-2 text-[13px] text-text-muted">
                    Result at the final step.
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
                <p className="pt-2 text-[13px] text-text-muted">
                    Result at the final step.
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
