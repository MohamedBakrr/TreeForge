import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, Gauge, Info, ListTree, Network, Pause, Play, Plus, RotateCcw, Search, Shapes, Trash2, X } from 'lucide-react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { SeoHead } from '../../../app/SeoHead';
import { RepositoryLink } from '../../../app/RepositoryLink';
import { SettingsPanel, SettingsPanelToggle, SettingsSection } from '../../../app/SettingsPanel';
import { defaultSettingsOpen, isMobileViewport } from '../../../app/settingsPanelUtils';
import { AVLEngine } from '../../../trees/avl/engine';
import { BSTEngine } from '../../../trees/bst/engine';
import { BinaryTreeNode, NodeId } from '../../../trees/core/types';
import { TraceBuilder, TraceEvent } from '../../../trees/trace/events';
import { TreeCanvas } from '../../../visualization/TreeCanvas';
import { searchTreeValue, traverseTree, TraversalOrder, TreeSearchResult } from '../../../trees/search/treeSearch';
import { readWorkspaceSnapshot, writeWorkspaceSnapshot } from '../workspaceStorage';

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

function WorkspaceEditor({ treeType }: { treeType: 'bst' | 'avl' }) {
    const [initialWorkspace] = useState(() => restoreEngine(treeType));
    const [engine, setEngine] = useState<WorkspaceEngine>(() => initialWorkspace.engine);
    const [nodes, setNodes] = useState<Map<NodeId, BinaryTreeNode<number>>>(() => new Map(engine.nodes));
    const [rootId, setRootId] = useState<NodeId | null>(engine.rootId);
    const [inputValue, setInputValue] = useState('');
    const [inputError, setInputError] = useState('');
    const [editValue, setEditValue] = useState('');
    const [nodeError, setNodeError] = useState('');
    const [traversalOrder, setTraversalOrder] = useState<TraversalOrder>('inorder');
    const [activeTrace, setActiveTrace] = useState<TraceEvent[]>([]);
    const [currentStepIndex, setCurrentStepIndex] = useState(-1);
    const [selectedNodeId, setSelectedNodeId] = useState<NodeId | null>(null);
    const [traversalResult, setTraversalResult] = useState<number[] | null>(null);
    const [isTraversalPlaying, setIsTraversalPlaying] = useState(false);
    const [searchValue, setSearchValue] = useState('');
    const [searchError, setSearchError] = useState('');
    const [searchResult, setSearchResult] = useState<TreeSearchResult | null>(null);
    const [speedMs, setSpeedMs] = useState(650);
    const [resultNotice, setResultNotice] = useState<string | null>(null);
    const [persistenceError, setPersistenceError] = useState<string | null>(initialWorkspace.error);
    const [settingsOpen, setSettingsOpen] = useState(defaultSettingsOpen);
    const traversalResultRef = useRef<HTMLDivElement>(null);
    const attachTraversalResult = useCallback((element: HTMLDivElement | null) => {
        traversalResultRef.current = element;
        if (!element || traversalResult === null) return;

        window.requestAnimationFrame(() => {
            element.scrollIntoView({
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
                block: 'center',
            });
        });
    }, [traversalResult]);

    useEffect(() => {
        const error = writeWorkspaceSnapshot(treeType, {
            nodes: Array.from(nodes.values()),
            rootId,
        });
        setPersistenceError(error);
    }, [nodes, rootId, treeType]);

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
        setEditValue('');
        setNodeError('');
        showTrace(trace);
    };

    const handleSearch = () => {
        const target = Number(searchValue);
        if (!searchValue.trim() || !Number.isSafeInteger(target)) {
            setSearchError('Enter a whole number to search for.');
            return;
        }
        const result = searchTreeValue(nodes, rootId, target);
        setSearchError('');
        setActiveTrace(result.events);
        setCurrentStepIndex(0);
        setTraversalResult(null);
        setSearchResult(result);
        setIsTraversalPlaying(true);
        setResultNotice(null);
        setSelectedNodeId(null);
        if (isMobileViewport()) setSettingsOpen(false);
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
        if (isMobileViewport()) setSettingsOpen(false);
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

    const handleNodeSelect = (nodeId: NodeId) => {
        const node = nodes.get(nodeId);
        if (!node) return;
        setSelectedNodeId(nodeId);
        setEditValue(String(node.value));
        setNodeError('');
    };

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
                    <span className="border-l border-border-main pl-3 font-mono text-xs uppercase text-text-muted">{treeType}</span>
                </div>
                <nav aria-label="Main navigation" className="flex shrink-0 items-center gap-3 sm:gap-5">
                    <Link to="/learn" aria-label="Learn" title="Learn" className="tf-icon-btn hidden sm:inline-flex"><BookOpen aria-hidden="true" size={17} /></Link>
                    <Link to="/workspace/custom" aria-label="My own tree" title="My own tree" className="tf-icon-btn hidden md:inline-flex"><Shapes aria-hidden="true" size={17} /></Link>
                    <Link to="/workspace/graphs" aria-label="Graph workspace" title="Graph workspace" className="tf-icon-btn hidden md:inline-flex"><Network aria-hidden="true" size={17} /></Link>
                    <RepositoryLink />
                </nav>
            </header>

            <main
                className={`tf-workspace-grid ${settingsOpen
                    ? 'lg:grid-cols-[300px_minmax(0,1fr)]'
                    : 'lg:grid-cols-[minmax(0,1fr)]'}`}
            >
                <SettingsPanel
                    id="tree-workspace-settings"
                    open={settingsOpen}
                    onClose={() => setSettingsOpen(false)}
                    label="Tree workspace settings"
                    className="tf-settings border-r border-white/10 p-3"
                >
                    <p className="flex shrink-0 items-center gap-2 px-1 font-mono text-[11px] text-text-muted">
                        {nodes.size} nodes · {treeDepth} levels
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
                                <button type="submit" aria-label="Insert node" title="Insert node" className="tf-button tf-button-primary min-h-10 flex-1">
                                    <Plus aria-hidden="true" size={15} /> Insert
                                </button>
                                <button type="button" onClick={handleReset} aria-label="Reset tree" title="Reset tree" className="tf-icon-btn">
                                    <RotateCcw aria-hidden="true" size={16} />
                                </button>
                            </div>
                        </form>
                    </SettingsSection>

                    <SettingsSection icon={Search} title="Search" name="tree-settings">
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
                            <button type="submit" disabled={!rootId} aria-label="Run search" title="Smaller goes left, larger goes right" className="tf-button tf-button-primary mt-2 min-h-10 w-full disabled:opacity-50">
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
                            <option value="inorder">Inorder · left, node, right</option>
                            <option value="preorder">Preorder · node, left, right</option>
                            <option value="postorder">Postorder · left, right, node</option>
                            <option value="levelorder">Level order · breadth-first</option>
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
                                            <button type="submit" aria-label="Update and reposition" title="Update and reposition" className="tf-button tf-button-secondary min-h-10 flex-1">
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
                    <div className="tf-float tf-float-toolbar">
                        <div className="flex min-w-0 items-center gap-3">
                            <SettingsPanelToggle
                                open={settingsOpen}
                                onToggle={() => setSettingsOpen((open) => !open)}
                                panelId="tree-workspace-settings"
                            />
                            <h2 className="text-sm font-medium">{treeType === 'avl' ? 'AVL' : 'BST'}</h2>
                        </div>
                        <span className="hidden border-l border-white/10 pl-3 font-mono text-[11px] text-text-muted lg:block">
                            {traversalOrder === 'inorder'
                                ? 'INORDER / LEFT → NODE → RIGHT'
                                : traversalOrder === 'preorder'
                                    ? 'PREORDER / NODE → LEFT → RIGHT'
                                    : traversalOrder === 'postorder'
                                        ? 'POSTORDER / LEFT → RIGHT → NODE'
                                        : 'LEVEL ORDER / BREADTH-FIRST'}
                        </span>
                    </div>

                    <div className="absolute inset-0">
                        <div className="relative h-full w-full overflow-hidden">
                            <TreeCanvas
                                nodes={nodes}
                                rootId={rootId}
                                activeNodeId={currentEvent ? currentEvent.nodeId : selectedNodeId}
                                selectedNodeId={selectedNodeId}
                                visitedNodes={visitedNodes}
                                onNodeSelect={handleNodeSelect}
                                width={1000}
                                height={650}
                            />
                            {selectedNode && !settingsOpen && (
                                <button
                                    type="button"
                                    onClick={() => setSettingsOpen(true)}
                                    className="tf-float tf-tool-btn absolute left-3 top-20 z-20 text-xs"
                                >
                                    Node {selectedNode.value}
                                </button>
                            )}
                        </div>
                    </div>

                    <details open={activeTrace.length > 0} className="tf-float tf-dock">
                        <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                            <span className="flex items-center gap-2"><ListTree aria-hidden="true" size={15} /> Trace</span>
                            <span className="font-mono text-xs text-text-muted">
                                {activeTrace.length ? `${currentStepIndex + 1} / ${activeTrace.length}` : 'No run'}
                            </span>
                        </summary>
                        {activeTrace.length > 0 && (
                            <div className="mt-2 border-t border-white/10 pt-3">
                                <p role="status" aria-live="polite" className="mb-2 truncate text-[13px] leading-5 text-text-secondary">
                                    {currentEvent?.message ?? ''}
                                </p>
                                <div className="mb-3 flex items-center gap-2">
                                    <button type="button" onClick={() => moveTrace(-1)} disabled={currentStepIndex <= 0} aria-label="Previous trace step" title="Previous step" className="tf-icon-btn">
                                        <ChevronLeft aria-hidden="true" size={19} />
                                    </button>
                                    {currentStepIndex < activeTrace.length - 1 && (
                                        <button type="button" onClick={() => setIsTraversalPlaying((playing) => !playing)} aria-label={isTraversalPlaying ? 'Pause playback' : 'Play playback'} title={isTraversalPlaying ? 'Pause' : 'Play'} className="tf-icon-btn tf-icon-btn-primary">
                                            {isTraversalPlaying ? <Pause aria-hidden="true" size={17} /> : <Play aria-hidden="true" size={17} />}
                                        </button>
                                    )}
                                    <button type="button" onClick={() => moveTrace(1)} disabled={currentStepIndex >= activeTrace.length - 1} aria-label="Next trace step" title="Next step" className="tf-icon-btn">
                                        <ChevronRight aria-hidden="true" size={19} />
                                    </button>
                                    <label className="flex items-center gap-1 text-text-muted" title="Playback speed">
                                        <Gauge aria-hidden="true" size={15} />
                                        <select aria-label="Playback speed" value={speedMs} onChange={(event) => setSpeedMs(Number(event.target.value))} className="tf-select !min-h-9 !w-auto !px-2 !py-1 text-xs">
                                            <option value={1200}>0.5×</option>
                                            <option value={650}>1×</option>
                                            <option value={300}>2×</option>
                                        </select>
                                    </label>
                                    <span className="ml-auto font-mono text-xs text-text-muted">
                                        {currentEvent?.type ?? 'ready'}
                                    </span>
                                </div>
                                <ol aria-live="polite" aria-relevant="additions text" className="max-h-28 space-y-1 overflow-y-auto">
                                    {activeTrace.map((event, index) => (
                                        <li
                                            key={`${index}-${event.type}`}
                                            aria-current={index === currentStepIndex ? 'step' : undefined}
                                            className={`grid grid-cols-[2rem_5rem_1fr] gap-2 border-l-2 py-1 pl-3 font-mono text-xs leading-5 ${index === currentStepIndex
                                                    ? 'border-accent-lime text-text-primary'
                                                    : index < currentStepIndex
                                                        ? 'border-border-main text-text-muted'
                                                        : 'border-transparent text-text-secondary'
                                                }`}
                                        >
                                            <span>{String(index + 1).padStart(2, '0')}</span>
                                            <span>{event.type}</span>
                                            <span className="font-sans">{event.message}</span>
                                        </li>
                                    ))}
                                </ol>
                                {searchResult !== null && currentStepIndex >= activeTrace.length - 1 && (
                                    <div className="mt-4 border-t border-border-main pt-4" role="status">
                                        <p className="tf-eyebrow">SEARCH RESULT</p>
                                        <p className={`mt-2 text-base font-semibold ${searchResult.found ? 'text-accent-lime' : 'text-error'}`}>
                                            {searchResult.found
                                                ? `Found ${searchResult.target}`
                                                : `${searchResult.target} is not in this tree`}
                                        </p>
                                        <p className="mt-2 text-sm text-text-secondary">
                                            {searchResult.comparisons} comparison{searchResult.comparisons === 1 ? '' : 's'} along the path:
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
                                    <div ref={attachTraversalResult} tabIndex={-1} className="mt-4 scroll-mt-4 border-t border-border-main pt-4">
                                        <p className="tf-eyebrow">TRAVERSAL RESULT</p>
                                        <p className="mt-2 wrap-break-word font-mono text-sm leading-6 text-accent-lime" aria-label="Traversal result">
                                            [{traversalResult.join(', ')}]
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}
                    </details>
                </section>

            </main>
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
