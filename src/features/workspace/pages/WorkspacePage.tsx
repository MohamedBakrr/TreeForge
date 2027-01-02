import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, Info, ListTree, Network, Play, Plus, RotateCcw, Search, Shapes, Trash2, X } from 'lucide-react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { SeoHead } from '../../../app/SeoHead';
import { RepositoryLink } from '../../../app/RepositoryLink';
import { SettingsPanel, SettingsPanelToggle, SettingsSection } from '../../../app/SettingsPanel';
import { OutputPanel, OutputPanelToggle, OutputSection, TraceList, TracePlaybackControls } from '../../../app/OutputPanel';
import { OUTPUT_PANEL_WIDTH, SETTINGS_PANEL_WIDTH, useResizablePanel, workspaceGridStyle } from '../../../app/panelResize';
import { defaultSettingsOpen, isMobileViewport } from '../../../app/settingsPanelUtils';
import { AVLEngine } from '../../../trees/avl/engine';
import { BSTEngine } from '../../../trees/bst/engine';
import { BinaryTreeNode, NodeId } from '../../../trees/core/types';
import { TraceBuilder, TraceEvent } from '../../../trees/trace/events';
import { TreeCanvas } from '../../../visualization/TreeCanvas';
import { searchTreeByMethod, traverseTree, TREE_SEARCH_METHOD_LABELS, TraversalOrder, TreeSearchMethod, TreeSearchResult } from '../../../trees/search/treeSearch';
import { readWorkspaceSnapshot, writeWorkspaceSnapshot } from '../workspaceStorage';
import {
    boolOr,
    isRecord,
    numberInRange,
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

type WorkspaceEngine = BSTEngine | AVLEngine;

function createEngine(treeType: 'bst' | 'avl'): WorkspaceEngine {
    return treeType === 'avl' ? new AVLEngine() : new BSTEngine();
}

function createSeededEngine(treeType: 'bst' | 'avl'): WorkspaceEngine {
    const engine = createEngine(treeType);
    const values = treeType === 'avl'
        ? [30, 20, 40, 10, 25, 35, 50, 15, 27]
        : [50, 30, 70, 20, 40, 60, 80, 10, 25, 35, 65, 75];

    values.forEach((value) => engine.insert(value, new TraceBuilder()));
    return engine;
}

function restoreEngine(treeType: 'bst' | 'avl') {
    const restored = readWorkspaceSnapshot(treeType);
    const engine = createEngine(treeType);

    if (restored.snapshot) {
        engine.load(restored.snapshot.nodes, restored.snapshot.rootId);
    } else {
        const seededEngine = createSeededEngine(treeType);
        engine.load(Array.from(seededEngine.nodes.values()), seededEngine.rootId);
    }

    return { engine, error: restored.error };
}

const TRAVERSAL_ORDERS: TraversalOrder[] = [
    'bfs', 'dfs', 'inorder', 'preorder', 'postorder', 'levelorder',
];
const SEARCH_METHODS: TreeSearchMethod[] = ['bst', 'bfs', 'dfs', 'inorder', 'preorder', 'postorder', 'levelorder'];

interface TreeUiState {
    traversalOrder: TraversalOrder;
    searchMethod: TreeSearchMethod;
    searchValue: string;
    selectedNodeId: NodeId | null;
    selectedNodeIds: NodeId[];
    settingsOpen: boolean;
    outputOpen: boolean;
    speedMs: number;
}

/** Restore the exact place: traversal/search choices, selection, panels. */
function readTreeUi(
    treeType: 'bst' | 'avl',
    validIds: ReadonlySet<NodeId>,
): TreeUiState {
    const fallback: TreeUiState = {
        traversalOrder: 'inorder',
        searchMethod: 'bst',
        searchValue: '',
        selectedNodeId: null,
        selectedNodeIds: [],
        settingsOpen: defaultSettingsOpen(),
        outputOpen: false,
        speedMs: 650,
    };
    const { data } = readWorkspaceState<TreeUiState>(`treeforge:ui:${treeType}:v1`, (value) => {
        if (!isRecord(value)) return null;
        const selectedNodeId = stringOrNull(value.selectedNodeId);
        return {
            traversalOrder: oneOf(value.traversalOrder, TRAVERSAL_ORDERS) ?? fallback.traversalOrder,
            searchMethod: oneOf(value.searchMethod, SEARCH_METHODS) ?? fallback.searchMethod,
            searchValue: typeof value.searchValue === 'string' ? value.searchValue.slice(0, 32) : '',
            selectedNodeId: selectedNodeId && validIds.has(selectedNodeId) ? selectedNodeId : null,
            selectedNodeIds: stringArray(value.selectedNodeIds).filter((id) => validIds.has(id)),
            settingsOpen: boolOr(value.settingsOpen, fallback.settingsOpen),
            outputOpen: boolOr(value.outputOpen, fallback.outputOpen),
            speedMs: numberInRange(value.speedMs, 100, 5000) ?? fallback.speedMs,
        };
    });
    return data ?? fallback;
}

function WorkspaceEditor({ treeType }: { treeType: 'bst' | 'avl' }) {
    const [initialWorkspace] = useState(() => restoreEngine(treeType));
    const [engine, setEngine] = useState<WorkspaceEngine>(() => initialWorkspace.engine);
    const [nodes, setNodes] = useState<Map<NodeId, BinaryTreeNode<number>>>(() => new Map(engine.nodes));
    const [rootId, setRootId] = useState<NodeId | null>(engine.rootId);
    const [initialUi] = useState(() => readTreeUi(treeType, new Set(engine.nodes.keys())));
    const [toast, setToast] = useState<ToastState | null>(null);
    const [helpOpen, setHelpOpen] = useState(false);
    const [modelSaveStatus, setModelSaveStatus] = useState<SaveStatus>('saved');
    const [uiSaveStatus, setUiSaveStatus] = useState<SaveStatus>('saved');
    const clipboardRef = useRef<number[]>([]);

    const showToast = useCallback((message: string, onUndo?: () => void) => {
        setToast({
            id: Date.now(),
            message,
            ...(onUndo ? { actionLabel: 'Undo', onAction: onUndo } : {}),
        });
    }, []);
    const [inputValue, setInputValue] = useState('');
    const [inputError, setInputError] = useState('');
    const [editValue, setEditValue] = useState(
        () => (initialUi.selectedNodeId
            ? String(engine.nodes.get(initialUi.selectedNodeId)?.value ?? '')
            : ''),
    );
    const [nodeError, setNodeError] = useState('');
    const [traversalOrder, setTraversalOrder] = useState<TraversalOrder>(initialUi.traversalOrder);
    const [activeTrace, setActiveTrace] = useState<TraceEvent[]>([]);
    const [currentStepIndex, setCurrentStepIndex] = useState(-1);
    const [selectedNodeId, setSelectedNodeId] = useState<NodeId | null>(initialUi.selectedNodeId);
    const [selectedNodeIds, setSelectedNodeIds] = useState<Set<NodeId>>(
        () => new Set(initialUi.selectedNodeIds),
    );
    const [traversalResult, setTraversalResult] = useState<number[] | null>(null);
    const [isTraversalPlaying, setIsTraversalPlaying] = useState(false);
    const [searchValue, setSearchValue] = useState(initialUi.searchValue);
    const [searchError, setSearchError] = useState('');
    const [searchResult, setSearchResult] = useState<(TreeSearchResult & { method: TreeSearchMethod }) | null>(null);
    const [searchMethod, setSearchMethod] = useState<TreeSearchMethod>(initialUi.searchMethod);
    const [speedMs, setSpeedMs] = useState(initialUi.speedMs);
    const [resultNotice, setResultNotice] = useState<string | null>(null);
    const [persistenceError] = useState<string | null>(initialWorkspace.error);
    const [settingsOpen, setSettingsOpen] = useState(initialUi.settingsOpen);
    const [outputOpen, setOutputOpen] = useState(initialUi.outputOpen);
    const settingsPanel = useResizablePanel(SETTINGS_PANEL_WIDTH);
    const outputPanel = useResizablePanel(OUTPUT_PANEL_WIDTH);

    // The output sidebar auto-opens on every run; on mobile it is a drawer,
    // so it replaces the settings drawer instead of stacking over it.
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
    const traversalResultRef = useRef<HTMLDivElement>(null);
    const attachTraversalResult = useCallback((element: HTMLDivElement | null) => {
        traversalResultRef.current = element;
        if (!element || traversalResult === null) return;

        window.requestAnimationFrame(() => {
            element.scrollIntoView?.({
                behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
                block: 'nearest',
            });
        });
    }, [traversalResult]);

    // Autosave the tree and the current place so a refresh returns here.
    useEffect(() => {
        setModelSaveStatus(writeWorkspaceSnapshot(treeType, {
            nodes: Array.from(nodes.values()),
            rootId,
        }));
        setUiSaveStatus(writeWorkspaceState<TreeUiState>(`treeforge:ui:${treeType}:v1`, {
            traversalOrder,
            searchMethod,
            searchValue,
            selectedNodeId,
            selectedNodeIds: Array.from(selectedNodeIds),
            settingsOpen,
            outputOpen,
            speedMs,
        }));
    }, [
        treeType, nodes, rootId, traversalOrder, searchMethod, searchValue,
        selectedNodeId, selectedNodeIds, settingsOpen, outputOpen, speedMs,
    ]);

    const saveStatus: SaveStatus = modelSaveStatus === 'stale' || uiSaveStatus === 'stale'
        ? 'stale'
        : modelSaveStatus === 'error' || uiSaveStatus === 'error'
            ? 'error'
            : 'saved';

    const currentEvent = currentStepIndex >= 0 && currentStepIndex < activeTrace.length
        ? activeTrace[currentStepIndex]
        : null;
    const visitedNodes = useMemo(
        () => new Set(
            activeTrace
                .slice(0, currentStepIndex + 1)
                .filter((event) => event.type === 'visit' && event.nodeId)
                .map((event) => event.nodeId!)
        ),
        [activeTrace, currentStepIndex]
    );
    const visitedValues = useMemo(
        () => activeTrace
            .slice(0, currentStepIndex + 1)
            .filter((event) => event.type === 'visit')
            .map((event) => event.value ?? (event.nodeId ? nodes.get(event.nodeId)?.value : undefined))
            .filter((value): value is number => value !== undefined),
        [activeTrace, currentStepIndex, nodes]
    );
    const selectedNode = selectedNodeId ? nodes.get(selectedNodeId) ?? null : null;
    const traceNode = currentEvent?.nodeId
        ? nodes.get(currentEvent.nodeId) ?? null
        : selectedNode;
    const inspectedNode = selectedNode ?? traceNode;

    const treeDepth = useMemo(() => {
        if (!rootId) return 0;
        const stack: Array<{ id: NodeId; depth: number }> = [{ id: rootId, depth: 1 }];
        let maxDepth = 0;

        while (stack.length) {
            const current = stack.pop()!;
            const node = nodes.get(current.id);
            if (!node) continue;
            maxDepth = Math.max(maxDepth, current.depth);
            if (node.leftId) stack.push({ id: node.leftId, depth: current.depth + 1 });
            if (node.rightId) stack.push({ id: node.rightId, depth: current.depth + 1 });
        }

        return maxDepth;
    }, [nodes, rootId]);

    const inspectedDepth = useMemo(() => {
        if (!inspectedNode) return null;
        let depth = 0;
        let parentId = inspectedNode.parentId;
        const seen = new Set<NodeId>([inspectedNode.id]);

        while (parentId && !seen.has(parentId)) {
            seen.add(parentId);
            depth += 1;
            parentId = nodes.get(parentId)?.parentId ?? null;
        }

        return depth;
    }, [inspectedNode, nodes]);

    const resetTrace = () => {
        setActiveTrace([]);
        setCurrentStepIndex(-1);
        setTraversalResult(null);
        setSearchResult(null);
        setIsTraversalPlaying(false);
        setResultNotice(null);
    };

    const showTrace = (trace: TraceBuilder) => {
        openOutput();
        setActiveTrace(trace.getEvents());
        setCurrentStepIndex(0);
        setTraversalResult(null);
        setIsTraversalPlaying(false);
        setResultNotice(null);
    };

    useEffect(() => {
        if (!isTraversalPlaying || currentStepIndex >= activeTrace.length - 1) {
            if (isTraversalPlaying && currentStepIndex >= activeTrace.length - 1) {
                setIsTraversalPlaying(false);
            }
            return;
        }

        const timer = window.setTimeout(() => setCurrentStepIndex((index) => index + 1), speedMs);
        return () => window.clearTimeout(timer);
    }, [activeTrace.length, currentStepIndex, isTraversalPlaying, speedMs]);

    useEffect(() => {
        if (traversalResult === null || currentStepIndex !== activeTrace.length - 1) return;

        setResultNotice(`Traversal complete: [${traversalResult.join(', ')}]`);
        const noticeTimer = window.setTimeout(() => setResultNotice(null), 8000);
        return () => window.clearTimeout(noticeTimer);
    }, [activeTrace.length, currentStepIndex, traversalResult]);

    const handleInsert = () => {
        const value = Number(inputValue);
        if (!inputValue.trim() || !Number.isSafeInteger(value)) {
            setInputError('Enter a whole number to insert.');
            return;
        }

        if (Array.from(engine.nodes.values()).some((node) => node.value === value)) {
            setInputError(`Value ${value} is already in the tree.`);
            return;
        }

        const trace = new TraceBuilder();
        engine.insert(value, trace);
        setNodes(new Map(engine.nodes));
        setRootId(engine.rootId);
        setInputValue('');
        setInputError('');
        showTrace(trace);
        setSelectedNodeId(null);
        setSelectedNodeIds(new Set());
    };

    const handleReset = () => {
        const freshEngine = createEngine(treeType);
        setEngine(freshEngine);
        setNodes(new Map(freshEngine.nodes));
        setRootId(freshEngine.rootId);
        setInputValue('');
        setInputError('');
        setEditValue('');
        setNodeError('');
        resetTrace();
        setSelectedNodeId(null);
        setSelectedNodeIds(new Set());
        showToast('Tree cleared.', history.undo);
    };

    const findNodeIdByValue = (value: number): NodeId | null => {
        for (const [nodeId, node] of engine.nodes) {
            if (node.value === value) return nodeId;
        }
        return null;
    };

    const handleEditNode = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!selectedNode) return;

        const nextValue = Number(editValue);
        if (!editValue.trim() || !Number.isSafeInteger(nextValue)) {
            setNodeError('Enter a whole number for this node.');
            return;
        }
        if (nextValue !== selectedNode.value && Array.from(engine.nodes.values()).some((node) => node.value === nextValue)) {
            setNodeError(`Value ${nextValue} is already in the tree.`);
            return;
        }
        if (nextValue === selectedNode.value) {
            setNodeError('Enter a different value to reposition this node.');
            return;
        }

        const trace = new TraceBuilder();
        engine.remove(selectedNode.value, trace);
        engine.insert(nextValue, trace);
        const updatedNodes = new Map(engine.nodes);
        const updatedNodeId = findNodeIdByValue(nextValue);
        setNodes(updatedNodes);
        setRootId(engine.rootId);
        setSelectedNodeId(updatedNodeId);
        setSelectedNodeIds(updatedNodeId ? new Set([updatedNodeId]) : new Set());
        setEditValue(String(nextValue));
        setNodeError('');
        showTrace(trace);
    };

    const handleDeleteNode = () => {
        if (!selectedNode) return;

        const trace = new TraceBuilder();
        engine.remove(selectedNode.value, trace);
        setNodes(new Map(engine.nodes));
        setRootId(engine.rootId);
        setSelectedNodeId(null);
        setSelectedNodeIds(new Set());
        setEditValue('');
        setNodeError('');
        showTrace(trace);
    };

    /**
     * Bulk delete for a marquee/Shift selection. Values are removed one by
     * one through the same engine operation as single delete, so BST
     * ordering and AVL balancing are preserved at every step; the trace
     * accumulates each removal.
     */
    const handleDeleteSelected = () => {
        const values = Array.from(selectedNodeIds)
            .map((nodeId) => nodes.get(nodeId)?.value)
            .filter((value): value is number => value !== undefined);
        if (values.length === 0) return;
        const trace = new TraceBuilder();
        for (const value of values) {
            engine.remove(value, trace);
        }
        setNodes(new Map(engine.nodes));
        setRootId(engine.rootId);
        setSelectedNodeId(null);
        setSelectedNodeIds(new Set());
        setEditValue('');
        setNodeError('');
        showTrace(trace);
        showToast(`Deleted ${values.length} node${values.length === 1 ? '' : 's'}.`, history.undo);
    };

    const handleSearch = () => {
        const target = Number(searchValue);
        if (!searchValue.trim() || !Number.isSafeInteger(target)) {
            setSearchError('Enter a whole number to search for.');
            return;
        }
        const result = searchTreeByMethod(nodes, rootId, target, searchMethod);
        setSearchError('');
        setActiveTrace(result.events);
        setCurrentStepIndex(0);
        setTraversalResult(null);
        setSearchResult(result);
        setIsTraversalPlaying(true);
        setResultNotice(null);
        setSelectedNodeId(null);
        setSelectedNodeIds(new Set());
        openOutput();
    };

    const handleTraversal = () => {
        const result = traverseTree(nodes, rootId, traversalOrder);
        setActiveTrace(result.events);
        setCurrentStepIndex(0);
        setTraversalResult(result.values);
        setSearchResult(null);
        setIsTraversalPlaying(true);
        setResultNotice(null);
        setSelectedNodeId(null);
        setSelectedNodeIds(new Set());
        openOutput();
    };

    const moveTrace = (direction: -1 | 1) => {
        const nextIndex = Math.min(activeTrace.length - 1, Math.max(0, currentStepIndex + direction));
        if (nextIndex < 0) return;
        setCurrentStepIndex(nextIndex);
    };

    const getValue = (nodeId: NodeId | null) => {
        if (!nodeId) return '—';
        return String(nodes.get(nodeId)?.value ?? '—');
    };

    const handleSelectionChange = (ids: Set<NodeId>, primaryId: NodeId | null) => {
        setSelectedNodeIds(ids);
        setSelectedNodeId(primaryId);
        const primary = primaryId ? nodes.get(primaryId) : null;
        setEditValue(primary ? String(primary.value) : '');
        setNodeError('');
    };

    // Undo/redo over deep-cloned snapshots (the engine mutates nodes in
    // place, so snapshots must never alias live node objects).
    const snapshot = useMemo(() => ({
        nodes: Array.from(nodes.values()).map((node) => ({ ...node })),
        rootId,
    }), [nodes, rootId]);
    const applySnapshot = useCallback((next: typeof snapshot) => {
        engine.load(next.nodes, next.rootId);
        setNodes(new Map(engine.nodes));
        setRootId(engine.rootId);
        const ids = new Set(engine.nodes.keys());
        setSelectedNodeIds((current) => new Set(Array.from(current).filter((id) => ids.has(id))));
        setSelectedNodeId((current) => (current && ids.has(current) ? current : null));
        setEditValue('');
        setNodeError('');
        resetTrace();
    }, [engine]);
    const history = useModelHistory(snapshot, applySnapshot);

    const handleCopy = useCallback(() => {
        const values = Array.from(selectedNodeIds)
            .map((nodeId) => nodes.get(nodeId)?.value)
            .filter((value): value is number => value !== undefined);
        if (values.length === 0) {
            showToast('Select a node first, then copy.');
            return;
        }
        clipboardRef.current = values;
        showToast(`Copied value${values.length === 1 ? '' : 's'} ${values.join(', ')} — Ctrl+V inserts.`);
    }, [nodes, selectedNodeIds, showToast]);

    const handlePaste = useCallback(() => {
        if (clipboardRef.current.length === 0) {
            showToast('Nothing copied yet — select nodes and press Ctrl+C.');
            return;
        }
        const existing = new Set(Array.from(engine.nodes.values()).map((node) => node.value));
        const toInsert = clipboardRef.current.filter((value) => !existing.has(value));
        if (toInsert.length === 0) {
            showToast('Those values are already in the tree — BST/AVL values are unique.');
            return;
        }
        const trace = new TraceBuilder();
        for (const value of toInsert) engine.insert(value, trace);
        setNodes(new Map(engine.nodes));
        setRootId(engine.rootId);
        const pastedIds = toInsert
            .map((value) => findNodeIdByValue(value))
            .filter((id): id is NodeId => id !== null);
        setSelectedNodeIds(new Set(pastedIds));
        setSelectedNodeId(pastedIds[0] ?? null);
        showTrace(trace);
        showToast(`Inserted ${toInsert.join(', ')}.`);
    }, [engine, showToast, findNodeIdByValue, showTrace]);

    const handleDuplicate = useCallback(() => {
        showToast('BST/AVL values must be unique, so a node cannot be duplicated in place. Copy it, delete or rename the original, then paste.');
    }, [showToast]);

    const handleSelectAll = useCallback(() => {
        setSelectedNodeIds(new Set(nodes.keys()));
        setSelectedNodeId(rootId ?? nodes.keys().next().value ?? null);
    }, [nodes, rootId]);

    const focusValueEditor = useCallback(() => {
        setSettingsOpen(true);
        window.requestAnimationFrame(() => {
            const input = document.getElementById('edit-node-value') as HTMLInputElement | null;
            input?.focus();
            input?.select();
        });
    }, []);

    useWorkspaceShortcuts({
        onUndo: history.undo,
        onRedo: history.redo,
        onCopy: handleCopy,
        onPaste: handlePaste,
        onDuplicate: handleDuplicate,
        onSelectAll: handleSelectAll,
        onRename: selectedNodeId ? focusValueEditor : undefined,
        onToggleHelp: () => setHelpOpen((open) => !open),
    });

    return (
        <div className="tf-app-shell text-text-primary">
            {persistenceError && (
                <div role="alert" className="border-b border-warning/40 bg-[#17150f] px-4 py-2 text-center text-sm text-warning">
                    {persistenceError}
                </div>
            )}
            {resultNotice && (
                <div
                    role="status"
                    aria-live="polite"
                    className="fixed inset-x-3 top-3 z-50 mx-auto flex max-w-xl items-start gap-3 border border-accent-lime/50 bg-[#101310] p-4 shadow-[0_12px_40px_rgba(0,0,0,0.55)] sm:inset-x-auto sm:right-5 sm:top-5"
                >
                    <Check aria-hidden="true" className="mt-0.5 shrink-0 text-accent-lime" size={18} />
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-text-primary">Traversal finished</p>
                        <p className="mt-1 wrap-break-word font-mono text-xs leading-5 text-accent-lime">
                            {resultNotice}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setResultNotice(null)}
                        aria-label="Dismiss traversal result notification"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-text-secondary hover:text-text-primary"
                    >
                        <X aria-hidden="true" size={16} />
                    </button>
                </div>
            )}
            <SeoHead
                title={`Interactive ${treeType === 'bst' ? 'Binary Search Tree' : 'AVL Tree'} Workspace | TreeForge`}
                description={treeType === 'bst'
                    ? 'Build a binary search tree, edit and remove nodes, and visualize inorder, preorder, postorder, and level-order traversals.'
                    : 'Build a self-balancing AVL tree, edit and remove nodes, and visualize rotations and tree traversals.'}
                path={`/workspace/${treeType}`}
            />
            <header className="tf-app-header">
                <div className="flex min-w-0 items-center gap-3 sm:gap-5">
                    <Link to="/" aria-label="Back to TreeForge home" className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-border-main text-text-secondary transition-colors hover:text-text-primary">
                        <ArrowLeft aria-hidden="true" size={16} />
                    </Link>
                    <span className="hidden text-xs font-semibold tracking-[0.18em] sm:inline">TREEFORGE</span>
                    <span className="h-5 w-px bg-border-main" />
                    <h1 className="truncate text-sm font-medium tracking-tight sm:text-base">
                        {treeType === 'bst' ? 'BST workspace' : 'AVL workspace'}
                    </h1>
                    <span className="hidden shrink-0 border-l border-border-main pl-3 font-mono text-xs uppercase text-text-muted sm:inline">{treeType}</span>
                </div>
                <nav aria-label="Main navigation" className="flex shrink-0 items-center gap-3 sm:gap-5">
                    <Link to="/learn" aria-label="Learn" data-tip="Learn" data-tip-pos="bottom" className="tf-tip tf-icon-btn hidden sm:inline-flex"><BookOpen aria-hidden="true" size={17} /></Link>
                    <Link to="/workspace/custom" aria-label="My own tree" data-tip="My own tree" data-tip-pos="bottom" className="tf-tip tf-icon-btn hidden md:inline-flex"><Shapes aria-hidden="true" size={17} /></Link>
                    <Link to="/workspace/graphs" aria-label="Graph workspace" data-tip="Graph workspace" data-tip-pos="bottom" className="tf-tip tf-icon-btn hidden md:inline-flex"><Network aria-hidden="true" size={17} /></Link>
                    <ShortcutsHelpButton onClick={() => setHelpOpen(true)} />
                    <RepositoryLink />
                </nav>
            </header>

            <main
                className="tf-workspace-grid"
                data-settings-open={settingsOpen}
                data-output-open={outputOpen}
                style={workspaceGridStyle(settingsPanel.width, outputPanel.width)}
            >
                <SettingsPanel
                    id="tree-workspace-settings"
                    open={settingsOpen}
                    onClose={() => setSettingsOpen(false)}
                    label="Tree workspace settings"
                    className="tf-settings border-r border-white/10 p-3"
                    resize={settingsPanel.resize}
                >
                    <p className="flex shrink-0 flex-wrap items-center gap-2 px-1 font-mono text-[11px] text-text-muted">
                        {nodes.size} nodes · {treeDepth} levels
                        <SavedIndicator status={saveStatus} />
                    </p>
                    <SettingsSection icon={Plus} title="Build" name="tree-settings" defaultOpen>
                        <form
                            onSubmit={(event) => {
                                event.preventDefault();
                                handleInsert();
                            }}
                        >
                            <label htmlFor="node-value" className="sr-only">Node value</label>
                            <input
                                id="node-value"
                                type="number"
                                step="1"
                                value={inputValue}
                                onChange={(event) => {
                                    setInputValue(event.target.value);
                                    if (inputError) setInputError('');
                                }}
                                placeholder="e.g. 42"
                                aria-describedby={inputError ? 'node-value-error' : undefined}
                                aria-invalid={Boolean(inputError)}
                                className="tf-input"
                            />
                            {inputError && (
                                <p id="node-value-error" role="alert" className="mt-2 text-sm text-error">{inputError}</p>
                            )}
                            <div className="mt-2 flex items-center gap-1">
                                <button type="submit" aria-label="Insert node" title="Insert node" className="tf-button tf-button-primary min-h-10 flex-1 whitespace-nowrap px-3">
                                    <Plus aria-hidden="true" size={15} /> Insert
                                </button>
                                <button type="button" onClick={handleReset} aria-label="Reset tree" title="Reset tree" className="tf-icon-btn">
                                    <RotateCcw aria-hidden="true" size={16} />
                                </button>
                            </div>
                        </form>
                    </SettingsSection>

                    <SettingsSection icon={Search} title="Search" name="tree-settings">
                        <label htmlFor="search-method" className="sr-only">Choose search method</label>
                        <select
                            id="search-method"
                            value={searchMethod}
                            onChange={(event) => setSearchMethod(event.target.value as TreeSearchMethod)}
                            className="tf-select mb-2"
                        >
                            {(Object.keys(TREE_SEARCH_METHOD_LABELS) as TreeSearchMethod[]).map((method) => (
                                <option key={method} value={method}>{TREE_SEARCH_METHOD_LABELS[method]}</option>
                            ))}
                        </select>
                        <form
                            onSubmit={(event) => {
                                event.preventDefault();
                                handleSearch();
                            }}
                        >
                            <label htmlFor="search-value" className="sr-only">Value to find</label>
                            <input
                                id="search-value"
                                type="number"
                                step="1"
                                value={searchValue}
                                onChange={(event) => {
                                    setSearchValue(event.target.value);
                                    if (searchError) setSearchError('');
                                }}
                                placeholder="e.g. 40"
                                aria-describedby={searchError ? 'search-value-error' : undefined}
                                aria-invalid={Boolean(searchError)}
                                className="tf-input"
                            />
                            {searchError && (
                                <p id="search-value-error" role="alert" className="mt-2 text-sm text-error">{searchError}</p>
                            )}
                            <button type="submit" disabled={!rootId} aria-label="Run search" title="Search by the chosen method" className="tf-button tf-button-primary mt-2 min-h-10 w-full disabled:opacity-50">
                                <Search aria-hidden="true" size={15} /> Search
                            </button>
                        </form>
                    </SettingsSection>

                    <SettingsSection icon={ListTree} title="Traversal" name="tree-settings">
                        <label htmlFor="traversal-order" className="sr-only">Choose traversal order</label>
                        <select
                            id="traversal-order"
                            value={traversalOrder}
                            onChange={(event) => setTraversalOrder(event.target.value as TraversalOrder)}
                            className="tf-select"
                        >
                            <option value="bfs">BFS · breadth-first (queue)</option>
                            <option value="dfs">DFS · depth-first (stack)</option>
                            <option value="inorder">Inorder · left, node, right</option>
                            <option value="preorder">Preorder · node, left, right</option>
                            <option value="postorder">Postorder · left, right, node</option>
                            <option value="levelorder">Level order · same order as BFS</option>
                        </select>
                        <button
                            type="button"
                            onClick={handleTraversal}
                            disabled={!rootId}
                            aria-label="Run selected traversal"
                            className="tf-button tf-button-secondary mt-2 min-h-10 w-full disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <Play aria-hidden="true" size={15} /> Run
                        </button>
                    </SettingsSection>

                    <SettingsSection icon={Info} title="Node" name="tree-settings">

                    {inspectedNode ? (
                        <>
                            <p className="font-mono text-3xl tracking-tight text-text-primary">{inspectedNode.value}</p>
                            <p className="mt-1 text-sm text-text-secondary">
                                {selectedNode ? 'Selected node' : 'Current trace node'}
                                {selectedNodeIds.size > 1 && ` · ${selectedNodeIds.size} selected on canvas`}
                            </p>
                            {selectedNode && (
                                <div className="mt-3 border-b border-border-main pb-3">
                                    <form onSubmit={handleEditNode}>
                                        <label htmlFor="edit-node-value" className="sr-only">Change value</label>
                                        <input
                                            id="edit-node-value"
                                            type="number"
                                            step="1"
                                            value={editValue}
                                            onChange={(event) => {
                                                setEditValue(event.target.value);
                                                if (nodeError) setNodeError('');
                                            }}
                                            aria-describedby={nodeError ? 'edit-node-error' : undefined}
                                            aria-invalid={Boolean(nodeError)}
                                            className="tf-input"
                                        />
                                        {nodeError && (
                                            <p id="edit-node-error" role="alert" className="mt-2 text-sm text-error">{nodeError}</p>
                                        )}
                                        <div className="mt-2 flex items-center gap-1">
                                            <button type="submit" aria-label="Update and reposition" title="Update and reposition" className="tf-button tf-button-secondary min-h-10 flex-1 whitespace-nowrap px-3">
                                                <Check aria-hidden="true" size={15} /> Update
                                            </button>
                                            <button type="button" onClick={handleDeleteNode} aria-label="Delete node" title="Delete node" className="tf-icon-btn hover:!text-error">
                                                <Trash2 aria-hidden="true" size={16} />
                                            </button>
                                        </div>
                                    </form>
                                </div>
                            )}
                            <dl className="mt-3 divide-y divide-border-main border-y border-border-main text-[13px]">
                                <div className="flex justify-between gap-3 py-1.5">
                                    <dt className="text-text-secondary">Parent</dt>
                                    <dd className="font-mono">{getValue(inspectedNode.parentId)}</dd>
                                </div>
                                <div className="flex justify-between gap-3 py-1.5">
                                    <dt className="text-text-secondary">Left child</dt>
                                    <dd className="font-mono">{getValue(inspectedNode.leftId)}</dd>
                                </div>
                                <div className="flex justify-between gap-3 py-1.5">
                                    <dt className="text-text-secondary">Right child</dt>
                                    <dd className="font-mono">{getValue(inspectedNode.rightId)}</dd>
                                </div>
                                <div className="flex justify-between gap-3 py-1.5">
                                    <dt className="text-text-secondary">Depth</dt>
                                    <dd className="font-mono">{inspectedDepth}</dd>
                                </div>
                                {treeType === 'avl' && (
                                    <>
                                        <div className="flex justify-between gap-3 py-1.5">
                                            <dt className="text-text-secondary">Height</dt>
                                            <dd className="font-mono">{inspectedNode.height ?? 0}</dd>
                                        </div>
                                        <div className="flex justify-between gap-3 py-1.5">
                                            <dt className="text-text-secondary">Balance factor</dt>
                                            <dd className="font-mono">{inspectedNode.balanceFactor ?? 0}</dd>
                                        </div>
                                    </>
                                )}
                            </dl>
                        </>
                    ) : (
                        <p className="text-[13px] text-text-muted">Select a node on the canvas.</p>
                    )}
                    </SettingsSection>
                </SettingsPanel>

                <section aria-label="Tree visualization" className="tf-stage">
                    <div className="tf-float tf-float-toolbar max-w-[calc(100%-10rem)]">
                        <SettingsPanelToggle
                                open={settingsOpen}
                                onToggle={toggleSettings}
                                panelId="tree-workspace-settings"
                            />
                            <span className="tf-toolbar-words"><h2 className="truncate text-sm font-medium">{treeType === 'avl' ? 'AVL' : 'BST'}</h2></span>
                            <UndoRedoButtons history={history} />
                            <span className="hidden pr-1 md:inline-flex">
                                <SavedIndicator status={saveStatus} />
                            </span>
                        <span className="tf-toolbar-words"><span className="min-w-0 truncate border-l border-white/10 pl-3 font-mono text-[11px] text-text-muted">
                            {traversalOrder === 'bfs'
                                ? 'BFS / BREADTH-FIRST · QUEUE'
                                : traversalOrder === 'dfs'
                                    ? 'DFS / DEPTH-FIRST · STACK'
                                    : traversalOrder === 'inorder'
                                        ? 'INORDER / LEFT → NODE → RIGHT'
                                        : traversalOrder === 'preorder'
                                            ? 'PREORDER / NODE → LEFT → RIGHT'
                                            : traversalOrder === 'postorder'
                                                ? 'POSTORDER / LEFT → RIGHT → NODE'
                                                : 'LEVEL ORDER / BREADTH-FIRST'}
                        </span></span>
                    </div>

                    <div className="tf-float right-3 top-3 p-1.5">
                        <OutputPanelToggle
                            open={outputOpen}
                            onToggle={toggleOutput}
                            panelId="tree-workspace-output"
                            hasRun={activeTrace.length > 0}
                        />
                    </div>

                    <div className="absolute inset-0">
                        <div className="relative h-full w-full overflow-hidden">
                            <TreeCanvas
                                nodes={nodes}
                                rootId={rootId}
                                activeNodeId={currentEvent ? currentEvent.nodeId : selectedNodeId}
                                selectedNodeId={selectedNodeId}
                                selectedNodeIds={selectedNodeIds}
                                visitedNodes={visitedNodes}
                                onSelectionChange={handleSelectionChange}
                                onDeleteSelected={handleDeleteSelected}
                                onCopySelected={handleCopy}
                                onNodeDoubleClick={() => focusValueEditor()}
                                cameraPersistKey={`treeforge:camera:${treeType}:v1`}
                                width={1000}
                                height={650}
                            />
                            {selectedNode && !settingsOpen && (
                                <button
                                    type="button"
                                    onClick={() => setSettingsOpen(true)}
                                    aria-label={`Open settings for node ${selectedNode.value}`}
                                    className="tf-expand tf-float tf-tool-btn absolute left-3 top-20 z-20 max-w-[calc(100%-1.5rem)] text-xs"
                                >
                                    <Info aria-hidden="true" size={15} />
                                    <span aria-hidden="true" className="tf-expand-label">Node {selectedNode.value}</span>
                                </button>
                            )}
                        </div>
                    </div>

                </section>

                <OutputPanel
                    id="tree-workspace-output"
                    open={outputOpen}
                    onClose={() => setOutputOpen(false)}
                    label="Tree output and trace"
                    meta={activeTrace.length ? `${currentStepIndex + 1} / ${activeTrace.length}` : 'No run'}
                    resize={outputPanel.resize}
                >
                    <TracePlaybackControls
                        index={currentStepIndex}
                        length={activeTrace.length}
                        isPlaying={isTraversalPlaying}
                        message={currentEvent?.message}
                        status={currentEvent?.type ?? 'ready'}
                        speedMs={speedMs}
                        onRestart={() => {
                            setIsTraversalPlaying(false);
                            setCurrentStepIndex(0);
                        }}
                        onPrevious={() => moveTrace(-1)}
                        onNext={() => moveTrace(1)}
                        onTogglePlay={() => setIsTraversalPlaying((playing) => !playing)}
                        onSpeedChange={setSpeedMs}
                    />
                    <OutputSection
                        title="Output"
                        className="tf-scroll max-h-[42%] shrink-0 overflow-y-auto border-b border-white/10 py-3 pr-1"
                    >
                        {activeTrace.length === 0 ? (
                            <p className="text-[13px] text-text-muted">
                                No run yet. Insert, search, or run a traversal and its output lands here.
                            </p>
                        ) : (
                            <>
                                {visitedValues.length > 0 && (
                                    <>
                                        <p className="tf-eyebrow">VISITED SO FAR</p>
                                        <ol aria-label="Visited so far" className="mt-2 flex flex-wrap items-center gap-1.5">
                                            {visitedValues.map((value, index) => (
                                                <li key={`${value}-${index}`} className="flex items-center gap-1.5">
                                                    <span className={`tf-chip ${index === visitedValues.length - 1 && currentEvent?.type === 'visit' ? 'tf-chip-active' : ''}`}>
                                                        {value}
                                                    </span>
                                                    {index < visitedValues.length - 1 && (
                                                        <ArrowRight aria-hidden="true" size={12} className="text-text-muted" />
                                                    )}
                                                </li>
                                            ))}
                                        </ol>
                                    </>
                                )}
                                {searchResult !== null && currentStepIndex >= activeTrace.length - 1 && (
                                    <div className="mt-3" role="status">
                                        <p className="tf-eyebrow">SEARCH RESULT</p>
                                        <p className={`mt-2 text-base font-semibold ${searchResult.found ? 'text-accent-lime' : 'text-error'}`}>
                                            {searchResult.found
                                                ? `Found ${searchResult.target}`
                                                : `${searchResult.target} is not in this tree`}
                                        </p>
                                        <p className="mt-2 text-sm text-text-secondary">
                                            {searchResult.comparisons} comparison{searchResult.comparisons === 1 ? '' : 's'} via {TREE_SEARCH_METHOD_LABELS[searchResult.method]}:
                                        </p>
                                        <ol aria-label="Search path" className="mt-3 flex flex-wrap items-center gap-2">
                                            {searchResult.path.map((value, index) => (
                                                <li key={`${value}-${index}`} className="flex items-center gap-2">
                                                    <span className={`tf-chip ${searchResult.found && index === searchResult.path.length - 1 ? 'tf-chip-active' : ''}`}>
                                                        {value}
                                                    </span>
                                                    {index < searchResult.path.length - 1 && (
                                                        <ArrowRight aria-hidden="true" size={13} className="text-text-muted" />
                                                    )}
                                                </li>
                                            ))}
                                        </ol>
                                    </div>
                                )}
                                {traversalResult !== null && currentStepIndex >= activeTrace.length - 1 && (
                                    <div ref={attachTraversalResult} tabIndex={-1} className="mt-3">
                                        <p className="tf-eyebrow">TRAVERSAL RESULT</p>
                                        <p className="mt-2 wrap-break-word font-mono text-sm leading-6 text-accent-lime" aria-label="Traversal result">
                                            [{traversalResult.join(', ')}]
                                        </p>
                                    </div>
                                )}
                                            {(searchResult !== null || traversalResult !== null)
                                    && currentStepIndex < activeTrace.length - 1 && (
                                        <p className="mt-3 text-[13px] text-text-muted">
                                            Result at the final step.
                                        </p>
                                    )}
                            </>
                        )}
                    </OutputSection>
                    <OutputSection title="Trace" className="flex min-h-0 flex-1 flex-col pt-3">
                        <TraceList
                            items={activeTrace}
                            currentIndex={currentStepIndex}
                            label="Trace"
                            emptyText="No run yet."
                        />
                    </OutputSection>
                </OutputPanel>

            </main>
            <WorkspaceToast toast={toast} onDismiss={() => setToast(null)} />
            <ShortcutsHelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
        </div>
    );
}

export function WorkspacePage() {
    const { treeType } = useParams<{ treeType: string }>();

    if (treeType !== 'bst' && treeType !== 'avl') {
        return <Navigate to={treeType ? `/learn/${treeType}` : '/learn'} replace />;
    }

    return <WorkspaceEditor key={treeType} treeType={treeType} />;
}
