import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
    ArrowLeft,
    ArrowRight,
    Crown,
    Eraser,
    Pause,
    Play,
    Plus,
    RotateCcw,
    Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { SeoHead } from '../../../app/SeoHead';
import { RepositoryLink } from '../../../app/RepositoryLink';
import { SettingsPanel, SettingsPanelToggle } from '../../../app/SettingsPanel';
import { defaultSettingsOpen, isMobileViewport } from '../../../app/settingsPanelUtils';
import {
    CUSTOM_TRAVERSAL_LABELS,
    CustomTreeModel,
    CustomTreeNodeId,
    CustomTreeStep,
    CustomTraversalOrder,
    addCustomChild,
    clearCustomTree,
    customNodeDepth,
    customTreeStats,
    getCustomNode,
    removeCustomSubtree,
    renameCustomNode,
    rerootCustomTree,
    searchCustomTree,
    starterCustomTree,
    subtreeIds,
    traverseCustomTree,
} from '../../../trees/general-tree/customTree';
import { CustomTreeCanvas } from '../CustomTreeCanvas';
import { readCustomTree, writeCustomTree } from '../customTreeStorage';

type RunState =
    | {
        kind: 'traversal';
        order: CustomTraversalOrder;
        steps: CustomTreeStep[];
        values: string[];
    }
    | {
        kind: 'search';
        target: string;
        found: boolean;
        steps: CustomTreeStep[];
        visitedValues: string[];
        comparisons: number;
    };

const PANEL_ID = 'custom-tree-settings';

/**
 * "Build your own" general-tree workspace: no ordering rule, unlimited
 * children, text or number values. Settings live in the collapsible side
 * panel; playback and results stay under the canvas so they remain visible
 * while the panel is hidden.
 */
export function CustomTreeWorkspacePage() {
    const [initial] = useState(() => readCustomTree());
    const [tree, setTree] = useState<CustomTreeModel>(initial.tree);
    const [persistenceError, setPersistenceError] = useState<string | null>(initial.error);
    const [settingsOpen, setSettingsOpen] = useState(defaultSettingsOpen);
    const [selectedNodeId, setSelectedNodeId] = useState<CustomTreeNodeId | null>(initial.tree.rootId);
    const [newValue, setNewValue] = useState('');
    const [addError, setAddError] = useState('');
    const [editValue, setEditValue] = useState(
        () => (initial.tree.rootId ? getCustomNode(initial.tree, initial.tree.rootId)?.value ?? '' : ''),
    );
    const [nodeError, setNodeError] = useState('');
    const [notice, setNotice] = useState<string | null>(null);
    const [searchValue, setSearchValue] = useState('');
    const [searchError, setSearchError] = useState('');
    const [traversalOrder, setTraversalOrder] = useState<CustomTraversalOrder>('preorder');
    const [run, setRun] = useState<RunState | null>(null);
    const [stepIndex, setStepIndex] = useState(-1);
    const [isPlaying, setIsPlaying] = useState(false);
    const [speedMs, setSpeedMs] = useState(650);

    const selectedNode = selectedNodeId ? getCustomNode(tree, selectedNodeId) ?? null : null;
    const rootNode = tree.rootId ? getCustomNode(tree, tree.rootId) ?? null : null;
    const parentForNewNode = selectedNode ?? rootNode;
    const stats = useMemo(() => customTreeStats(tree), [tree]);
    const selectedDepth = selectedNode ? customNodeDepth(tree, selectedNode.id) : null;
    const selectedSubtreeSize = selectedNode ? subtreeIds(tree, selectedNode.id).length : 0;

    const steps = useMemo(() => run?.steps ?? [], [run]);
    const currentStep = stepIndex >= 0 && stepIndex < steps.length ? steps[stepIndex] : null;
    const visitedNodeIds = useMemo(
        () => new Set(steps.slice(0, stepIndex + 1).map((step) => step.nodeId)),
        [steps, stepIndex],
    );
    const runFinished = run !== null && stepIndex >= steps.length - 1;

    useEffect(() => {
        if (!isPlaying || stepIndex >= steps.length - 1) return;
        const timer = window.setTimeout(() => setStepIndex((index) => index + 1), speedMs);
        return () => window.clearTimeout(timer);
    }, [isPlaying, stepIndex, steps.length, speedMs]);

    const resetRun = () => {
        setRun(null);
        setStepIndex(-1);
        setIsPlaying(false);
    };

    const applyTree = (next: CustomTreeModel, nextSelectedId: CustomTreeNodeId | null) => {
        setTree(next);
        setPersistenceError(writeCustomTree(next));
        setSelectedNodeId(nextSelectedId);
        const nextSelected = nextSelectedId ? getCustomNode(next, nextSelectedId) : null;
        setEditValue(nextSelected?.value ?? '');
        setNodeError('');
        resetRun();
    };

    const handleSelect = (nodeId: CustomTreeNodeId) => {
        const node = getCustomNode(tree, nodeId);
        if (!node) return;
        setSelectedNodeId(nodeId);
        setEditValue(node.value);
        setNodeError('');
    };

    const handleAdd = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const result = addCustomChild(tree, parentForNewNode?.id ?? null, newValue);
        if (!result.ok) {
            setAddError(result.error);
            return;
        }
        setAddError('');
        setNewValue('');
        // Keep the parent selected so siblings can be added one after another.
        applyTree(result.tree, parentForNewNode?.id ?? result.nodeId);
        setNotice(parentForNewNode
            ? `Added “${newValue.trim()}” as a child of ${parentForNewNode.value}. Select it on the canvas to branch from it.`
            : `Root “${newValue.trim()}” created. Add children to it below.`);
    };

    const handleRename = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!selectedNode) return;
        const result = renameCustomNode(tree, selectedNode.id, editValue);
        if (!result.ok) {
            setNodeError(result.error);
            return;
        }
        applyTree(result.tree, selectedNode.id);
        setNotice(`Renamed node to “${editValue.trim()}”.`);
    };

    const handleMakeRoot = () => {
        if (!selectedNode) return;
        const result = rerootCustomTree(tree, selectedNode.id);
        if (!result.ok) {
            setNodeError(result.error);
            return;
        }
        applyTree(result.tree, selectedNode.id);
        setNotice(`${selectedNode.value} is now the root — the path to the old root was reversed.`);
    };

    const handleDelete = () => {
        if (!selectedNode) return;
        const result = removeCustomSubtree(tree, selectedNode.id);
        if (!result.ok) {
            setNodeError(result.error);
            return;
        }
        const fallback = selectedNode.parentId ?? result.tree.rootId;
        applyTree(result.tree, fallback);
        setNotice(result.removedIds.length > 1
            ? `Deleted ${selectedNode.value} and its ${result.removedIds.length - 1} descendant${result.removedIds.length === 2 ? '' : 's'}.`
            : `Deleted ${selectedNode.value}.`);
    };

    const startRun = (nextRun: RunState) => {
        setRun(nextRun);
        setStepIndex(nextRun.steps.length > 0 ? 0 : -1);
        setIsPlaying(nextRun.steps.length > 1);
        setNotice(null);
        if (isMobileViewport()) setSettingsOpen(false);
    };

    const handleSearch = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!searchValue.trim()) {
            setSearchError('Enter a value to search for.');
            return;
        }
        const result = searchCustomTree(tree, searchValue);
        setSearchError('');
        startRun({
            kind: 'search',
            target: result.target,
            found: result.found,
            steps: result.steps,
            visitedValues: result.visitedValues,
            comparisons: result.comparisons,
        });
    };

    const handleTraversal = () => {
        const result = traverseCustomTree(tree, traversalOrder);
        startRun({
            kind: 'traversal',
            order: result.order,
            steps: result.steps,
            values: result.values,
        });
    };

    const moveStep = (direction: -1 | 1) => {
        setIsPlaying(false);
        setStepIndex((index) => Math.min(steps.length - 1, Math.max(0, index + direction)));
    };

    return (
        <div className="flex min-h-screen flex-col bg-main-bg text-text-primary">
            <SeoHead
                title="Build Your Own Tree Workspace | TreeForge"
                description="Build a free-form general tree with unlimited children, then run preorder, generalized inorder, postorder, level-order traversals and level-order search step by step."
                path="/workspace/custom"
            />
            {persistenceError && (
                <div role="alert" className="border-b border-warning/40 bg-[#17150f] px-4 py-2 text-center text-sm text-warning">
                    {persistenceError}
                </div>
            )}
            <header className="flex h-16 shrink-0 items-center justify-between border-b border-border-main bg-[#0c0e0d] px-4 sm:px-6">
                <div className="flex min-w-0 items-center gap-3 sm:gap-5">
                    <Link to="/" aria-label="Back to TreeForge home" className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-border-main text-text-secondary transition-colors hover:text-text-primary">
                        <ArrowLeft aria-hidden="true" size={16} />
                    </Link>
                    <span className="hidden text-xs font-semibold tracking-[0.18em] sm:inline">TREEFORGE</span>
                    <span className="h-5 w-px bg-border-main" />
                    <h1 className="truncate text-sm font-medium tracking-tight sm:text-base">
                        Build your own tree
                    </h1>
                    <span className="border-l border-border-main pl-3 font-mono text-xs uppercase text-text-muted">general</span>
                </div>
                <nav aria-label="Main navigation" className="flex shrink-0 items-center gap-3 sm:gap-5">
                    <Link to="/workspace/bst" className="tf-nav-link hidden md:inline-block">BST</Link>
                    <Link to="/workspace/avl" className="tf-nav-link hidden md:inline-block">AVL</Link>
                    <Link to="/workspace/graphs" className="tf-nav-link hidden md:inline-block">Graph workspace</Link>
                    <RepositoryLink />
                </nav>
            </header>

            <main
                className={`relative grid flex-1 grid-cols-1 lg:min-h-[calc(100svh-4rem)] ${settingsOpen
                    ? 'lg:grid-cols-[320px_minmax(0,1fr)]'
                    : 'lg:grid-cols-[minmax(0,1fr)]'}`}
            >
                <SettingsPanel
                    id={PANEL_ID}
                    open={settingsOpen}
                    onClose={() => setSettingsOpen(false)}
                    label="Custom tree settings"
                    className="border-r border-border-main bg-[#0c0e0d] p-4 lg:sticky lg:top-0 lg:max-h-[100svh] lg:p-5"
                >
                    <section aria-labelledby="custom-build-title">
                        <p className="tf-eyebrow">YOUR TREE</p>
                        <h2 id="custom-build-title" className="mt-2 text-lg font-medium">Any shape you like</h2>
                        <p className="mt-2 text-sm leading-5 text-text-secondary">
                            No ordering rule and no two-child limit: values can be text or numbers,
                            and a node can have as many children as you add. Duplicates are allowed.
                        </p>

                        <form className="mt-5" onSubmit={handleAdd}>
                            <label htmlFor="custom-new-value" className="mb-2 block text-sm text-text-secondary">
                                New node value
                            </label>
                            <input
                                id="custom-new-value"
                                type="text"
                                value={newValue}
                                maxLength={24}
                                onChange={(event) => {
                                    setNewValue(event.target.value);
                                    if (addError) setAddError('');
                                }}
                                placeholder={parentForNewNode ? 'e.g. 42 or hello' : 'e.g. Root'}
                                aria-describedby={addError ? 'custom-new-value-error' : undefined}
                                aria-invalid={Boolean(addError)}
                                className="tf-input"
                            />
                            {addError && (
                                <p id="custom-new-value-error" role="alert" className="mt-2 text-sm text-error">{addError}</p>
                            )}
                            <button type="submit" className="tf-button tf-button-primary mt-3 w-full">
                                <Plus aria-hidden="true" size={15} />
                                {parentForNewNode ? `Add child to ${parentForNewNode.value}` : 'Add root'}
                            </button>
                            <p className="mt-2 text-xs leading-5 text-text-muted">
                                {parentForNewNode
                                    ? `The new node becomes the last child of ${parentForNewNode.value}. Click another node on the canvas to change the parent.`
                                    : 'The first node you add becomes the root.'}
                            </p>
                        </form>

                        <div className="mt-4 grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                className="tf-button tf-button-secondary min-h-10 px-3 text-xs"
                                onClick={() => {
                                    const starter = starterCustomTree();
                                    applyTree(starter, starter.rootId);
                                    setNotice('Starter tree restored.');
                                }}
                            >
                                <RotateCcw aria-hidden="true" size={13} /> Starter tree
                            </button>
                            <button
                                type="button"
                                className="tf-button tf-button-secondary min-h-10 px-3 text-xs"
                                onClick={() => {
                                    applyTree(clearCustomTree(), null);
                                    setNotice('Tree cleared. Add a root to start again.');
                                }}
                            >
                                <Eraser aria-hidden="true" size={13} /> Clear tree
                            </button>
                        </div>
                        {notice && (
                            <p role="status" className="mt-3 text-xs leading-5 text-accent-cyan">{notice}</p>
                        )}
                    </section>

                    <section aria-labelledby="custom-selected-title" className="mt-7 border-t border-border-main pt-5">
                        <p className="tf-eyebrow">SELECTED NODE</p>
                        <h2 id="custom-selected-title" className="mt-2 text-base font-medium">Node details</h2>
                        {selectedNode ? (
                            <>
                                <p className="mt-4 wrap-break-word font-mono text-3xl tracking-tight">{selectedNode.value}</p>
                                <p className="mt-1 text-sm text-text-secondary">
                                    {selectedNode.id === tree.rootId ? 'Root node' : 'Selected node'}
                                    {' · '}depth {selectedDepth} · {selectedNode.childrenIds.length} children
                                    {' · '}subtree of {selectedSubtreeSize}
                                </p>
                                <form className="mt-5" onSubmit={handleRename}>
                                    <label htmlFor="custom-edit-value" className="mb-2 block text-sm text-text-secondary">
                                        Rename selected node
                                    </label>
                                    <input
                                        id="custom-edit-value"
                                        type="text"
                                        value={editValue}
                                        maxLength={24}
                                        onChange={(event) => {
                                            setEditValue(event.target.value);
                                            if (nodeError) setNodeError('');
                                        }}
                                        aria-describedby={nodeError ? 'custom-edit-error' : undefined}
                                        aria-invalid={Boolean(nodeError)}
                                        className="tf-input"
                                    />
                                    {nodeError && (
                                        <p id="custom-edit-error" role="alert" className="mt-2 text-sm text-error">{nodeError}</p>
                                    )}
                                    <button type="submit" className="tf-button tf-button-secondary mt-3 w-full">
                                        Rename node
                                    </button>
                                </form>
                                <button
                                    type="button"
                                    onClick={handleMakeRoot}
                                    disabled={selectedNode.id === tree.rootId}
                                    className="tf-button tf-button-secondary mt-2 w-full disabled:opacity-50"
                                >
                                    <Crown aria-hidden="true" size={14} /> Make this the root
                                </button>
                                <p className="mt-2 text-xs leading-5 text-text-muted">
                                    Rerooting reverses the parent links on the path to the old root;
                                    every other branch keeps its shape.
                                </p>
                                <button
                                    type="button"
                                    onClick={handleDelete}
                                    className="tf-button mt-3 w-full border border-border-main bg-transparent text-text-secondary transition-colors hover:border-error hover:text-error"
                                >
                                    <Trash2 aria-hidden="true" size={14} /> Delete node and subtree
                                </button>
                                <p className="mt-2 text-xs leading-5 text-text-muted">
                                    Deleting removes this node together with all of its descendants.
                                    Deleting the root empties the tree.
                                </p>
                            </>
                        ) : (
                            <p className="mt-3 text-sm leading-6 text-text-secondary">
                                Select a node on the canvas to rename it, reroot the tree at it, or delete its subtree.
                            </p>
                        )}
                    </section>

                    <section aria-labelledby="custom-search-title" className="mt-7 border-t border-border-main pt-5">
                        <p className="tf-eyebrow">SEARCH</p>
                        <h2 id="custom-search-title" className="mt-2 text-base font-medium">Search for a value</h2>
                        <p className="mt-2 text-sm leading-5 text-text-secondary">
                            A free tree has no ordering rule to follow, so search scans in level
                            order (breadth-first) and stops at the first match. Letter case is ignored.
                        </p>
                        <form className="mt-4" onSubmit={handleSearch}>
                            <label htmlFor="custom-search-value" className="mb-2 block text-sm text-text-secondary">
                                Value to find
                            </label>
                            <input
                                id="custom-search-value"
                                type="text"
                                value={searchValue}
                                onChange={(event) => {
                                    setSearchValue(event.target.value);
                                    if (searchError) setSearchError('');
                                }}
                                placeholder="e.g. 15"
                                aria-describedby={searchError ? 'custom-search-error' : undefined}
                                aria-invalid={Boolean(searchError)}
                                className="tf-input"
                            />
                            {searchError && (
                                <p id="custom-search-error" role="alert" className="mt-2 text-sm text-error">{searchError}</p>
                            )}
                            <button type="submit" disabled={!tree.rootId} className="tf-button tf-button-primary mt-3 w-full disabled:opacity-50">
                                Run search
                            </button>
                        </form>
                    </section>

                    <section aria-labelledby="custom-traversal-title" className="mt-7 border-t border-border-main pt-5">
                        <p className="tf-eyebrow">TRAVERSAL</p>
                        <h2 id="custom-traversal-title" className="mt-2 text-base font-medium">Traversal order</h2>
                        <label htmlFor="custom-traversal-order" className="sr-only">Choose traversal order</label>
                        <select
                            id="custom-traversal-order"
                            value={traversalOrder}
                            onChange={(event) => setTraversalOrder(event.target.value as CustomTraversalOrder)}
                            className="tf-select mt-3"
                        >
                            {(Object.keys(CUSTOM_TRAVERSAL_LABELS) as CustomTraversalOrder[]).map((order) => (
                                <option key={order} value={order}>{CUSTOM_TRAVERSAL_LABELS[order]}</option>
                            ))}
                        </select>
                        <p className="mt-2 text-xs leading-5 text-text-muted">
                            Generalized inorder visits the first child&apos;s subtree, then the node,
                            then the remaining children left to right — on a binary tree that is
                            exactly left, node, right.
                        </p>
                        <button
                            type="button"
                            onClick={handleTraversal}
                            disabled={!tree.rootId}
                            className="tf-button tf-button-secondary mt-3 w-full disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            Run selected traversal
                        </button>
                    </section>

                    <section className="mt-7 border-t border-border-main pt-5">
                        <p className="tf-eyebrow">STRUCTURE</p>
                        <dl className="mt-3 divide-y divide-border-main text-sm">
                            <div className="flex justify-between gap-3 py-2">
                                <dt className="text-text-secondary">Nodes</dt>
                                <dd className="font-mono">{stats.nodeCount}</dd>
                            </div>
                            <div className="flex justify-between gap-3 py-2">
                                <dt className="text-text-secondary">Levels</dt>
                                <dd className="font-mono">{stats.levels}</dd>
                            </div>
                            <div className="flex justify-between gap-3 py-2">
                                <dt className="text-text-secondary">Leaves</dt>
                                <dd className="font-mono">{stats.leafCount}</dd>
                            </div>
                            <div className="flex justify-between gap-3 py-2">
                                <dt className="text-text-secondary">Widest branching</dt>
                                <dd className="font-mono">{stats.maxBranching} children</dd>
                            </div>
                        </dl>
                        <p className="mt-3 text-xs text-text-muted">Saved on this device automatically.</p>
                    </section>
                </SettingsPanel>

                <section aria-label="Custom tree visualization" className="flex min-w-0 flex-col bg-main-bg">
                    <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-border-main px-4 py-3 sm:px-5">
                        <div className="flex min-w-0 items-center gap-3">
                            <SettingsPanelToggle
                                open={settingsOpen}
                                onToggle={() => setSettingsOpen((open) => !open)}
                                panelId={PANEL_ID}
                            />
                            <div>
                                <h2 className="text-sm font-medium">Your general tree</h2>
                                <p className="mt-0.5 text-xs text-text-muted">
                                    Select a node to add children or edit it · {stats.nodeCount} nodes · {stats.levels} levels
                                </p>
                            </div>
                        </div>
                        <span className="font-mono text-[11px] uppercase text-text-muted">
                            {run
                                ? run.kind === 'search'
                                    ? 'SEARCH / LEVEL ORDER'
                                    : `${run.order} traversal`
                                : 'unlimited children'}
                        </span>
                    </div>

                    <div className="p-3 sm:p-5">
                        <div className="tf-panel tf-canvas-bg relative aspect-square min-h-75 max-h-160 w-full overflow-hidden sm:aspect-[1.45] sm:min-h-65">
                            <CustomTreeCanvas
                                tree={tree}
                                selectedNodeId={selectedNodeId}
                                activeNodeId={currentStep?.nodeId ?? null}
                                visitedNodeIds={visitedNodeIds}
                                onNodeSelect={handleSelect}
                            />
                            {selectedNode && !settingsOpen && (
                                <button
                                    type="button"
                                    onClick={() => setSettingsOpen(true)}
                                    className="tf-button tf-button-secondary absolute left-3 top-3 z-20 min-h-9 px-3 text-xs"
                                >
                                    Node {selectedNode.value} · edit / add child
                                </button>
                            )}
                        </div>
                    </div>

                    <section aria-labelledby="custom-playback-title" className="mt-auto border-t border-border-main px-4 py-4 sm:px-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 id="custom-playback-title" className="text-sm font-medium">
                                {run?.kind === 'search' ? 'Search playback' : 'Traversal playback'}
                            </h2>
                            <span className="font-mono text-xs text-text-muted">
                                {run ? `${stepIndex + 1} / ${steps.length}` : 'No active run'}
                            </span>
                        </div>
                        {!run && (
                            <p className="mt-2 text-sm leading-6 text-text-muted">
                                Run a search or traversal from Settings — playback and the result
                                stay here under the canvas, even with the panel hidden.
                            </p>
                        )}
                        {run && (
                            <div className="mt-3">
                                <p role="status" aria-live="polite" className="mb-3 text-sm leading-6 text-text-secondary">
                                    {currentStep?.message ?? ''}
                                </p>
                                <div className="mb-3 flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => moveStep(-1)}
                                        disabled={stepIndex <= 0}
                                        aria-label="Previous step"
                                        className="tf-button tf-button-secondary min-h-9 px-3 disabled:opacity-40"
                                    >
                                        <ArrowLeft aria-hidden="true" size={14} /> Previous
                                    </button>
                                    {stepIndex < steps.length - 1 && (
                                        <button
                                            type="button"
                                            onClick={() => setIsPlaying((playing) => !playing)}
                                            aria-label={isPlaying ? 'Pause playback' : 'Play playback'}
                                            className="tf-button tf-button-secondary min-h-9 px-3"
                                        >
                                            {isPlaying
                                                ? <><Pause aria-hidden="true" size={14} /> Pause</>
                                                : <><Play aria-hidden="true" size={14} /> Play</>}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => moveStep(1)}
                                        disabled={stepIndex >= steps.length - 1}
                                        aria-label="Next step"
                                        className="tf-button tf-button-secondary min-h-9 px-3 disabled:opacity-40"
                                    >
                                        Next <ArrowRight aria-hidden="true" size={14} />
                                    </button>
                                    <div role="group" aria-label="Playback speed" className="flex items-center gap-1">
                                        {[1200, 650, 300].map((ms) => (
                                            <button
                                                key={ms}
                                                type="button"
                                                onClick={() => setSpeedMs(ms)}
                                                aria-pressed={speedMs === ms}
                                                className={`tf-button tf-button-secondary min-h-9 px-2 text-xs ${speedMs === ms ? 'border-accent-lime text-accent-lime' : 'text-text-muted'}`}
                                            >
                                                {ms === 1200 ? '0.5×' : ms === 650 ? '1×' : '2×'}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <ol aria-label="Visited so far" className="flex flex-wrap items-center gap-2">
                                    {steps.slice(0, stepIndex + 1).map((step, index) => (
                                        <li key={`${step.nodeId}-${index}`} className="flex items-center gap-2">
                                            <span className={`tf-chip ${index === stepIndex ? 'tf-chip-active' : ''}`}>
                                                {step.value}
                                            </span>
                                            {index < stepIndex && (
                                                <ArrowRight aria-hidden="true" size={13} className="text-text-muted" />
                                            )}
                                        </li>
                                    ))}
                                </ol>
                                {runFinished && run.kind === 'traversal' && (
                                    <div className="mt-4 border-t border-border-main pt-4" role="status">
                                        <p className="tf-eyebrow">TRAVERSAL RESULT</p>
                                        <p className="mt-2 wrap-break-word font-mono text-sm leading-6 text-accent-lime" aria-label="Traversal result">
                                            [{run.values.join(', ')}]
                                        </p>
                                    </div>
                                )}
                                {runFinished && run.kind === 'search' && (
                                    <div className="mt-4 border-t border-border-main pt-4" role="status">
                                        <p className="tf-eyebrow">SEARCH RESULT</p>
                                        <p className={`mt-2 text-base font-semibold ${run.found ? 'text-accent-lime' : 'text-error'}`}>
                                            {run.found ? `Found ${run.target}` : `${run.target} is not in this tree`}
                                        </p>
                                        <p className="mt-2 text-sm text-text-secondary">
                                            {run.comparisons} comparison{run.comparisons === 1 ? '' : 's'} in level order:
                                            {' '}{run.visitedValues.join(' → ')}
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}
                    </section>
                </section>
            </main>
        </div>
    );
}
