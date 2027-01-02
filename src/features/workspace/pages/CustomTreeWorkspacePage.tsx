import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
    ArrowLeft,
    ArrowRight,
    BookOpen,
    Check,
    Crown,
    Eraser,
    Hand,
    Info,
    ListTree,
    MousePointer2,
    Play,
    Plus,
    RotateCcw,
    Search,
    Shapes,
    Spline,
    Swords,
    GraduationCap,
    Trash2,
    Unlink,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { SeoHead } from '../../../app/SeoHead';
import { RepositoryLink } from '../../../app/RepositoryLink';
import { WorkspaceNavIcons } from '../../../app/WorkspaceNavIcons';
import { SettingsPanel, SettingsPanelToggle, SettingsSection } from '../../../app/SettingsPanel';
import { OutputPanel, OutputPanelToggle, OutputSection, TraceList, TracePlaybackControls } from '../../../app/OutputPanel';
import { OUTPUT_PANEL_WIDTH, SETTINGS_PANEL_WIDTH, useResizablePanel, workspaceGridStyle } from '../../../app/panelResize';
import { defaultSettingsOpen, isMobileViewport } from '../../../app/settingsPanelUtils';
import {
    CUSTOM_TRAVERSAL_LABELS,
    CustomTreeModel,
    CustomTreeNodeId,
    CustomTreeStep,
    CustomTraversalOrder,
    addCustomChild,
    addFreeNode,
    clearCustomTree,
    connectCustomNodes,
    customNodeDepth,
    customNodeLabel,
    customTreeStats,
    disconnectCustomNode,
    getCustomNode,
    removeCustomNode,
    removeCustomSubtree,
    renameCustomNode,
    rerootCustomTree,
    searchCustomTree,
    setCustomNodePositions,
    starterCustomTree,
    subtreeIds,
    traverseCustomTree,
} from '../../../trees/general-tree/customTree';
import { CustomTreeCanvas, CustomTreeTool, type CustomTreeGameOverlay } from '../CustomTreeCanvas';
import {
    CustomGameAlgorithm,
    CustomGameResult,
    GamePlayer,
    examAlphaBetaTree,
    formatBound,
    gameTreeMaxDepth,
    levelPlayerAt,
    runCustomGameTree,
} from '../../../trees/general-tree/gameTree';
import { readCustomTree, writeCustomTree } from '../customTreeStorage';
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
import {
    copyCustomTreeSelection,
    pasteCustomTreeClipboard,
    type CustomTreeClipboard,
} from '../../../trees/general-tree/clipboard';

type RunState =
    | {
        kind: 'traversal';
        order: CustomTraversalOrder;
        steps: CustomTreeStep[];
        values: string[];
    }
    | {
        kind: 'game';
        algorithm: CustomGameAlgorithm;
        result: CustomGameResult;
        steps: CustomGameResult['steps'];
    }
    | {
        kind: 'search';
        method: CustomTraversalOrder;
        target: string;
        found: boolean;
        steps: CustomTreeStep[];
        visitedValues: string[];
        comparisons: number;
    };

const PANEL_ID = 'custom-tree-settings';
const CUSTOM_UI_KEY = 'treeforge:ui:custom-tree:v1';
const CUSTOM_TOOLS: CustomTreeTool[] = ['move', 'pan', 'add-node', 'connect', 'delete'];
const TRAVERSAL_ORDERS: CustomTraversalOrder[] = [
    'bfs', 'dfs', 'preorder', 'inorder', 'postorder', 'levelorder',
];

interface CustomUiState {
    selectedNodeId: CustomTreeNodeId | null;
    selectedNodeIds: CustomTreeNodeId[];
    traversalOrder: CustomTraversalOrder;
    searchMethod: CustomTraversalOrder;
    gameAlgorithm: CustomGameAlgorithm;
    rootPlayer: GamePlayer;
    /** Per-level MAX/MIN overrides (index = depth); null = alternate. */
    levelPlayers: (GamePlayer | null)[];
    searchValue: string;
    tool: CustomTreeTool;
    settingsOpen: boolean;
    outputOpen: boolean;
    speedMs: number;
}

/** Restore the exact place: selection, tool, traversal/search choices, panels. */
function readCustomUi(tree: CustomTreeModel): CustomUiState {
    const fallback: CustomUiState = {
        selectedNodeId: tree.rootId,
        selectedNodeIds: tree.rootId ? [tree.rootId] : [],
        traversalOrder: 'bfs',
        searchMethod: 'bfs',
        gameAlgorithm: 'alpha-beta',
        rootPlayer: 'max',
        levelPlayers: [],
        searchValue: '',
        tool: 'move',
        settingsOpen: defaultSettingsOpen(),
        outputOpen: false,
        speedMs: 650,
    };
    const { data } = readWorkspaceState<CustomUiState>(CUSTOM_UI_KEY, (value) => {
        if (!isRecord(value)) return null;
        const ids = new Set(tree.nodes.map((node) => node.id));
        const selectedNodeId = stringOrNull(value.selectedNodeId);
        return {
            selectedNodeId: selectedNodeId && ids.has(selectedNodeId)
                ? selectedNodeId
                : fallback.selectedNodeId,
            selectedNodeIds: stringArray(value.selectedNodeIds).filter((id) => ids.has(id)),
            traversalOrder: oneOf(value.traversalOrder, TRAVERSAL_ORDERS) ?? fallback.traversalOrder,
            searchMethod: oneOf(value.searchMethod, TRAVERSAL_ORDERS) ?? fallback.searchMethod,
            gameAlgorithm: oneOf(value.gameAlgorithm, ['minimax', 'alpha-beta'] as const) ?? fallback.gameAlgorithm,
            rootPlayer: oneOf(value.rootPlayer, ['max', 'min'] as const) ?? fallback.rootPlayer,
            levelPlayers: Array.isArray(value.levelPlayers)
                ? value.levelPlayers.slice(0, 64).map(
                    (entry) => oneOf(entry, ['max', 'min'] as const) ?? null,
                )
                : [],
            searchValue: typeof value.searchValue === 'string' ? value.searchValue.slice(0, 64) : '',
            tool: oneOf(value.tool, CUSTOM_TOOLS) ?? fallback.tool,
            settingsOpen: boolOr(value.settingsOpen, fallback.settingsOpen),
            outputOpen: boolOr(value.outputOpen, fallback.outputOpen),
            speedMs: numberInRange(value.speedMs, 100, 5000) ?? fallback.speedMs,
        };
    });
    return data ?? fallback;
}

const SEARCH_METHOD_LABELS: Record<CustomTraversalOrder, string> = {
    bfs: 'BFS · breadth-first (queue)',
    dfs: 'DFS · depth-first (stack)',
    preorder: 'Preorder · node, then children',
    inorder: 'Inorder (generalized)',
    postorder: 'Postorder · children, then node',
    levelorder: 'Level order · same order as BFS',
};

/**
 * "Build your own" general-tree workspace: no ordering rule, unlimited
 * children, text or number values. Settings live in the collapsible left
 * panel; playback, output, and the step trace live in the right output
 * sidebar so they never cover the canvas.
 */
export function CustomTreeWorkspacePage() {
    const [initial] = useState(() => readCustomTree());
    const [tree, setTree] = useState<CustomTreeModel>(initial.tree);
    const [initialUi] = useState(() => readCustomUi(initial.tree));
    const [persistenceError] = useState<string | null>(initial.error);
    const [settingsOpen, setSettingsOpen] = useState(initialUi.settingsOpen);
    const [outputOpen, setOutputOpen] = useState(initialUi.outputOpen);
    const [toast, setToast] = useState<ToastState | null>(null);
    const [helpOpen, setHelpOpen] = useState(false);
    const [modelSaveStatus, setModelSaveStatus] = useState<SaveStatus>('saved');
    const [uiSaveStatus, setUiSaveStatus] = useState<SaveStatus>('saved');
    const clipboardRef = useRef<CustomTreeClipboard | null>(null);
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
    const [selectedNodeId, setSelectedNodeId] = useState<CustomTreeNodeId | null>(initialUi.selectedNodeId);
    const [selectedNodeIds, setSelectedNodeIds] = useState<Set<CustomTreeNodeId>>(
        () => new Set(initialUi.selectedNodeIds),
    );
    const [newValue, setNewValue] = useState('');
    const [addError, setAddError] = useState('');
    const [editValue, setEditValue] = useState(
        () => (initialUi.selectedNodeId
            ? getCustomNode(initial.tree, initialUi.selectedNodeId)?.value ?? ''
            : ''),
    );
    const [nodeError, setNodeError] = useState('');
    const [notice, setNotice] = useState<string | null>(null);
    const [searchValue, setSearchValue] = useState(initialUi.searchValue);
    const [searchError, setSearchError] = useState('');
    const [traversalOrder, setTraversalOrder] = useState<CustomTraversalOrder>(initialUi.traversalOrder);
    const [gameAlgorithm, setGameAlgorithm] = useState<CustomGameAlgorithm>(initialUi.gameAlgorithm);
    const [rootPlayer, setRootPlayer] = useState<GamePlayer>(initialUi.rootPlayer);
    const [levelPlayers, setLevelPlayers] = useState<(GamePlayer | null)[]>(initialUi.levelPlayers);
    const [gameError, setGameError] = useState('');
    const [searchMethod, setSearchMethod] = useState<CustomTraversalOrder>(initialUi.searchMethod);
    const [tool, setTool] = useState<CustomTreeTool>(initialUi.tool);
    const [connectFromId, setConnectFromId] = useState<CustomTreeNodeId | null>(null);
    const [editorError, setEditorError] = useState<string | null>(null);
    const [run, setRun] = useState<RunState | null>(null);
    const [stepIndex, setStepIndex] = useState(-1);
    const [isPlaying, setIsPlaying] = useState(false);
    const [speedMs, setSpeedMs] = useState(initialUi.speedMs);

    const selectedNode = selectedNodeId ? getCustomNode(tree, selectedNodeId) ?? null : null;
    const rootNode = tree.rootId ? getCustomNode(tree, tree.rootId) ?? null : null;
    const parentForNewNode = selectedNode ?? rootNode;
    const stats = useMemo(() => customTreeStats(tree), [tree]);
    const gameMaxDepth = useMemo(() => gameTreeMaxDepth(tree), [tree]);
    const hasLevelOverrides = levelPlayers.some((entry) => entry !== null && entry !== undefined);

    const selectedDepth = selectedNode ? customNodeDepth(tree, selectedNode.id) : null;
    const selectedSubtreeSize = selectedNode ? subtreeIds(tree, selectedNode.id).length : 0;

    const steps = useMemo(() => run?.steps ?? [], [run]);
    const currentStep = stepIndex >= 0 && stepIndex < steps.length ? steps[stepIndex] : null;
    const visitedNodeIds = useMemo(
        () => new Set(steps.slice(0, stepIndex + 1).map((step) => step.nodeId)),
        [steps, stepIndex],
    );
    const runFinished = run !== null && stepIndex >= steps.length - 1;

    const gameOverlay = useMemo<CustomTreeGameOverlay | null>(() => {
        if (run?.kind !== 'game' || !currentStep || !('prunedIds' in currentStep)) return null;
        const step = currentStep as CustomGameResult['steps'][number];
        return {
            values: step.values,
            bounds: step.bounds,
            prunedIds: new Set(step.prunedIds),
            prunedTopIds: new Set(run.result.prunedTopIds.filter((id) => step.prunedIds.includes(id))),
            playerById: run.result.playerById,
            depthById: run.result.depthById,
            bestPathIds: new Set(runFinished ? run.result.bestPathIds : []),
            showBounds: run.algorithm === 'alpha-beta',
        };
    }, [run, currentStep, runFinished]);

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

    // Changing the root player re-derives every level (alternating);
    // per-level choices are then made on top of that.
    const handleRootPlayerChange = (player: GamePlayer) => {
        setRootPlayer(player);
        setLevelPlayers([]);
        resetRun();
    };
    const handleLevelPlayerChange = (depth: number, player: GamePlayer) => {
        if (depth === 0) {
            handleRootPlayerChange(player);
            return;
        }
        setLevelPlayers((current) => {
            const next = [...current];
            while (next.length <= depth) next.push(null);
            next[depth] = player;
            return next;
        });
        resetRun();
    };
    const handleToggleLevelPlayer = (depth: number) => {
        const current = levelPlayerAt(rootPlayer, levelPlayers, depth);
        handleLevelPlayerChange(depth, current === 'max' ? 'min' : 'max');
    };
    const applyTree = (next: CustomTreeModel, nextSelectedId: CustomTreeNodeId | null) => {
        setConnectFromId(null);
        setEditorError(null);
        setTree(next);
        setModelSaveStatus(writeCustomTree(next));
        setSelectedNodeId(nextSelectedId);
        setSelectedNodeIds(nextSelectedId ? new Set([nextSelectedId]) : new Set());
        const nextSelected = nextSelectedId ? getCustomNode(next, nextSelectedId) : null;
        setEditValue(nextSelected?.value ?? '');
        setNodeError('');
        resetRun();
    };

    // Persist the current place so a refresh returns here.
    useEffect(() => {
        setUiSaveStatus(writeWorkspaceState<CustomUiState>(CUSTOM_UI_KEY, {
            selectedNodeId,
            selectedNodeIds: Array.from(selectedNodeIds),
            traversalOrder,
            searchMethod,
            gameAlgorithm,
            rootPlayer,
            levelPlayers,
            searchValue,
            tool,
            settingsOpen,
            outputOpen,
            speedMs,
        }));
    }, [
        selectedNodeId, selectedNodeIds, traversalOrder, searchMethod,
        gameAlgorithm, rootPlayer, levelPlayers,
        searchValue, tool, settingsOpen, outputOpen, speedMs,
    ]);

    const saveStatus: SaveStatus = modelSaveStatus === 'stale' || uiSaveStatus === 'stale'
        ? 'stale'
        : modelSaveStatus === 'error' || uiSaveStatus === 'error'
            ? 'error'
            : 'saved';

    // Undo/redo over tree snapshots (add/delete/move/connect/rename/clear).
    const applyHistoryTree = useCallback((next: CustomTreeModel) => {
        setConnectFromId(null);
        setEditorError(null);
        setTree(next);
        setModelSaveStatus(writeCustomTree(next));
        const ids = new Set(next.nodes.map((node) => node.id));
        setSelectedNodeIds((current) => new Set(Array.from(current).filter((id) => ids.has(id))));
        setSelectedNodeId((current) => {
            const kept = current && ids.has(current) ? current : next.rootId;
            setEditValue(kept ? getCustomNode(next, kept)?.value ?? '' : '');
            return kept;
        });
        setNodeError('');
        setRun(null);
        setStepIndex(-1);
        setIsPlaying(false);
    }, []);
    const history = useModelHistory(tree, applyHistoryTree);

    const pasteClipboard = useCallback((clipboard: CustomTreeClipboard) => {
        pasteCountRef.current += 1;
        const step = 48 * ((pasteCountRef.current - 1) % 4 + 1);
        const result = pasteCustomTreeClipboard(tree, clipboard, { x: step, y: step });
        applyTree(result.tree, result.newRootIds[0] ?? null);
        setSelectedNodeIds(new Set(result.newNodeIds));
    }, [tree, applyTree]);

    const copySelection = useCallback((): CustomTreeClipboard | null => {
        const clipboard = copyCustomTreeSelection(tree, selectedNodeIds);
        if (clipboard) {
            clipboardRef.current = clipboard;
            pasteCountRef.current = 0;
        }
        return clipboard;
    }, [tree, selectedNodeIds]);

    const handleCopy = useCallback(() => {
        const clipboard = copySelection();
        showToast(clipboard
            ? `Copied ${clipboard.nodes.length} node${clipboard.nodes.length === 1 ? '' : 's'} (with subtrees) — Ctrl+V pastes.`
            : 'Select a node first, then copy.');
    }, [copySelection, showToast]);

    const handlePaste = useCallback(() => {
        if (!clipboardRef.current) {
            showToast('Nothing copied yet — select nodes and press Ctrl+C.');
            return;
        }
        pasteClipboard(clipboardRef.current);
        showToast('Pasted as a new tree in the forest.');
    }, [pasteClipboard, showToast]);

    const handleDuplicate = useCallback(() => {
        const clipboard = copySelection();
        if (!clipboard) {
            showToast('Select a node first, then duplicate.');
            return;
        }
        pasteClipboard(clipboard);
        showToast(`Duplicated ${clipboard.nodes.length} node${clipboard.nodes.length === 1 ? '' : 's'}.`);
    }, [copySelection, pasteClipboard, showToast]);

    const handleSelectAll = useCallback(() => {
        setSelectedNodeIds(new Set(tree.nodes.map((node) => node.id)));
        setSelectedNodeId(tree.rootId ?? tree.nodes[0]?.id ?? null);
    }, [tree]);

    const handleRenameShortcut = useCallback(() => {
        if (!selectedNodeId) return;
        setSettingsOpen(true);
        window.requestAnimationFrame(() => {
            const input = document.getElementById('custom-edit-value') as HTMLInputElement | null;
            input?.focus();
            input?.select();
        });
    }, [selectedNodeId]);

    useWorkspaceShortcuts({
        onUndo: history.undo,
        onRedo: history.redo,
        onCopy: handleCopy,
        onPaste: handlePaste,
        onDuplicate: handleDuplicate,
        onSelectAll: handleSelectAll,
        onRename: handleRenameShortcut,
        onToggleHelp: () => setHelpOpen((open) => !open),
    });

    const handleSelect = (nodeId: CustomTreeNodeId) => {
        const node = getCustomNode(tree, nodeId);
        if (!node) return;
        setSelectedNodeId(nodeId);
        setSelectedNodeIds(new Set([nodeId]));
        setEditValue(node.value);
        setNodeError('');
    };

    const handleSelectionChange = (ids: Set<CustomTreeNodeId>, primaryId: CustomTreeNodeId | null) => {
        setSelectedNodeIds(ids);
        setSelectedNodeId(primaryId);
        const primary = primaryId ? getCustomNode(tree, primaryId) : null;
        setEditValue(primary?.value ?? '');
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
            ? `Added ${newValue.trim() ? `“${newValue.trim()}”` : 'an empty node'} as a child of ${customNodeLabel(parentForNewNode.value)}. Select it on the canvas to branch from it.`
            : `${newValue.trim() ? `Root “${newValue.trim()}”` : 'Empty root'} created. Add children to it below.`);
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
        setNotice(editValue.trim() ? `Renamed node to “${editValue.trim()}”.` : 'Node cleared — it is empty now.');
    };

    const handleMakeRoot = () => {
        if (!selectedNode) return;
        const result = rerootCustomTree(tree, selectedNode.id);
        if (!result.ok) {
            setNodeError(result.error);
            return;
        }
        applyTree(result.tree, selectedNode.id);
        setNotice(`${customNodeLabel(selectedNode.value)} is now the root — the path to the old root was reversed.`);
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
        showToast(`Deleted ${customNodeLabel(selectedNode.value)}.`, history.undo);
        setNotice(result.removedIds.length > 1
            ? `Deleted ${customNodeLabel(selectedNode.value)} and its ${result.removedIds.length - 1} descendant${result.removedIds.length === 2 ? '' : 's'}.`
            : `Deleted ${customNodeLabel(selectedNode.value)}.`);
    };

    /**
     * Bulk delete for a marquee/Shift selection. Only topmost selected
     * nodes are removed (a selected ancestor already takes its selected
     * descendants with it), each through removeCustomSubtree in sequence,
     * so parent/child links stay consistent. Selecting the root empties
     * the tree, exactly like single delete of the root.
     */
    const handleDeleteSelected = () => {
        if (selectedNodeIds.size === 0) return;
        const hasSelectedAncestor = (nodeId: CustomTreeNodeId): boolean => {
            let parentId = getCustomNode(tree, nodeId)?.parentId ?? null;
            while (parentId) {
                if (selectedNodeIds.has(parentId)) return true;
                parentId = getCustomNode(tree, parentId)?.parentId ?? null;
            }
            return false;
        };
        const topmost = Array.from(selectedNodeIds).filter((nodeId) => !hasSelectedAncestor(nodeId));
        let nextTree = tree;
        let removedCount = 0;
        for (const nodeId of topmost) {
            const result = removeCustomSubtree(nextTree, nodeId);
            if (result.ok) {
                nextTree = result.tree;
                removedCount += result.removedIds.length;
            }
        }
        if (removedCount === 0) return;
        const firstParentId = topmost
            .map((nodeId) => getCustomNode(tree, nodeId)?.parentId ?? null)
            .find((parentId) => parentId && getCustomNode(nextTree, parentId));
        applyTree(nextTree, firstParentId ?? nextTree.rootId);
        setNotice(`Deleted ${removedCount} node${removedCount === 1 ? '' : 's'} (selected subtrees).`);
        showToast(`Deleted ${removedCount} node${removedCount === 1 ? '' : 's'}.`, history.undo);
    };

    const changeTool = (nextTool: CustomTreeTool) => {
        setTool(nextTool);
        setConnectFromId(null);
        setEditorError(null);
    };

    const handleAddNodeAt = (
        point: { x: number; y: number },
        positions: ReadonlyMap<CustomTreeNodeId, { x: number; y: number }>,
    ) => {
        // Click-placed nodes start EMPTY unless a value was typed in
        // Build settings: in a game tree only leaves carry a utility,
        // so internal nodes must not be born with a placeholder number.
        const value = newValue.trim();
        const pinned = setCustomNodePositions(tree, positions);
        const materialised = pinned.ok ? pinned.tree : tree;
        const result = addFreeNode(materialised, value, point.x, point.y);
        if (!result.ok) {
            setEditorError(result.error);
            return;
        }
        setNewValue('');
        applyTree(result.tree, result.nodeId);
        setNotice(value
            ? `Node ${value} placed. Use Connect to link it as a child.`
            : 'Empty node placed. Double-click it to set a value (leaves only in a game tree), or use Connect to link it as a child.');
    };

    const handleMoveNodes = (
        _moves: Array<{ nodeId: CustomTreeNodeId; x: number; y: number }>,
        positions: ReadonlyMap<CustomTreeNodeId, { x: number; y: number }>,
    ) => {
        const pinned = setCustomNodePositions(tree, positions);
        if (!pinned.ok) return;
        setTree(pinned.tree);
        setModelSaveStatus(writeCustomTree(pinned.tree));
    };

    const handleNodeActivate = (nodeId: CustomTreeNodeId) => {
        const node = getCustomNode(tree, nodeId);
        if (!node) return;
        if (tool === 'delete') {
            const result = removeCustomNode(tree, nodeId);
            if (!result.ok) {
                setEditorError(result.error);
                return;
            }
            applyTree(result.tree, result.tree.rootId);
            setNotice(node.childrenIds.length > 0
                ? `Deleted ${customNodeLabel(node.value)}. Its ${node.childrenIds.length} child${node.childrenIds.length === 1 ? '' : 'ren'} stayed as separate trees.`
                : `Deleted ${customNodeLabel(node.value)}.`);
            return;
        }
        if (tool !== 'connect') return;
        if (!connectFromId) {
            setConnectFromId(nodeId);
            handleSelect(nodeId);
            setEditorError(null);
            setNotice(`Connect: now click the child of ${customNodeLabel(node.value)}.`);
            return;
        }
        if (connectFromId === nodeId) {
            setConnectFromId(null);
            setNotice(null);
            return;
        }
        const parent = getCustomNode(tree, connectFromId);
        const result = connectCustomNodes(tree, connectFromId, nodeId);
        setConnectFromId(null);
        if (!result.ok) {
            setEditorError(result.error);
            return;
        }
        applyTree(result.tree, nodeId);
        setNotice(`Linked ${customNodeLabel(parent?.value ?? '')} → ${customNodeLabel(node.value)}.`);
    };

    const handleDisconnect = (childId: CustomTreeNodeId) => {
        const child = getCustomNode(tree, childId);
        const result = disconnectCustomNode(tree, childId);
        if (!result.ok) {
            setEditorError(result.error);
            return;
        }
        applyTree(result.tree, childId);
        setNotice(`${customNodeLabel(child?.value ?? '')} detached — it is its own tree now.`);
    };

    const startRun = (nextRun: RunState) => {
        setRun(nextRun);
        setStepIndex(nextRun.steps.length > 0 ? 0 : -1);
        setIsPlaying(nextRun.steps.length > 1);
        setNotice(null);
        openOutput();
    };

    const handleSearch = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!searchValue.trim()) {
            setSearchError('Enter a value to search for.');
            return;
        }
        const result = searchCustomTree(tree, searchValue, searchMethod);
        setSearchError('');
        startRun({
            kind: 'search',
            method: searchMethod,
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

    const handleGameRun = () => {
        const outcome = runCustomGameTree(tree, gameAlgorithm, rootPlayer, levelPlayers);
        if (!outcome.ok) {
            setGameError(outcome.error);
            return;
        }
        setGameError('');
        startRun({
            kind: 'game',
            algorithm: gameAlgorithm,
            result: outcome.result,
            steps: outcome.result.steps,
        });
    };

    const handleLoadExamExample = () => {
        const exam = examAlphaBetaTree();
        setGameAlgorithm('alpha-beta');
        setRootPlayer('max');
        setLevelPlayers([]);
        setGameError('');
        applyTree(exam, exam.rootId);
        setNotice('Exam game tree loaded (CS 540-2). Run Alpha-beta and compare α/β and the red pruned branches with the question.');
        showToast('Exam example loaded.', history.undo);
    };

    const moveStep = (direction: -1 | 1) => {
        setIsPlaying(false);
        setStepIndex((index) => Math.min(steps.length - 1, Math.max(0, index + direction)));
    };

    return (
        <div className="tf-app-shell text-text-primary">
            <SeoHead
                title="Build Your Own Tree Workspace | TreeForge"
                description="Build a free-form general tree on the canvas like a graph — click to place nodes, drag them, connect parent to child — then run BFS, DFS, and classic traversals and search by your chosen method, step by step."
                path="/workspace/custom"
            />
            {persistenceError && (
                <div role="alert" className="border-b border-warning/40 bg-[#17150f] px-4 py-2 text-center text-sm text-warning">
                    {persistenceError}
                </div>
            )}
            <header className="tf-app-header">
                <div className="flex min-w-0 items-center gap-3 sm:gap-5">
                    <Link to="/" aria-label="Back to TreeForge home" className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-border-main text-text-secondary transition-colors hover:text-text-primary">
                        <ArrowLeft aria-hidden="true" size={16} />
                    </Link>
                    <span className="hidden text-xs font-semibold tracking-[0.18em] sm:inline">TREEFORGE</span>
                    <span className="h-5 w-px bg-border-main" />
                    <h1 className="truncate text-sm font-medium tracking-tight sm:text-base">
                        Build your own tree
                    </h1>
                    <span className="hidden shrink-0 border-l border-border-main pl-3 font-mono text-xs uppercase text-text-muted sm:inline">general</span>
                </div>
                <nav aria-label="Main navigation" className="flex shrink-0 items-center gap-3 sm:gap-5">
                    <Link to="/learn" aria-label="Learn" data-tip="Learn" data-tip-pos="bottom" className="tf-tip tf-icon-btn hidden sm:inline-flex"><BookOpen aria-hidden="true" size={17} /></Link>
                    <WorkspaceNavIcons current="custom" />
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
                    id={PANEL_ID}
                    open={settingsOpen}
                    onClose={() => setSettingsOpen(false)}
                    label="Custom tree settings"
                    className="tf-settings border-r border-white/10 p-3"
                    resize={settingsPanel.resize}
                >
                    <p className="flex shrink-0 flex-wrap items-center gap-2 px-1 font-mono text-[11px] text-text-muted">
                        {stats.nodeCount} nodes · {stats.treeCount} tree{stats.treeCount === 1 ? '' : 's'} · {stats.levels} levels · {stats.leafCount} leaves
                        <SavedIndicator status={saveStatus} />
                    </p>
                    <SettingsSection icon={Shapes} title="Build" name="custom-settings" defaultOpen>
                        <p className="mb-2 text-[13px] leading-5 text-text-muted">
                            Free build, like the graph: the Add node tool drops an empty node
                            where you click, Connect links parent → child, drag moves nodes.
                            Only leaves need a value (double-click to set it) — internal
                            nodes stay empty, like a game tree. Or add a child below:
                        </p>
                        <form onSubmit={handleAdd}>
                            <label htmlFor="custom-new-value" className="sr-only">New node value</label>
                            <input
                                id="custom-new-value"
                                type="text"
                                value={newValue}
                                maxLength={24}
                                onChange={(event) => {
                                    setNewValue(event.target.value);
                                    if (addError) setAddError('');
                                }}
                                placeholder="Value (optional — empty is fine)"
                                aria-describedby={addError ? 'custom-new-value-error' : undefined}
                                aria-invalid={Boolean(addError)}
                                className="tf-input"
                            />
                            {addError && (
                                <p id="custom-new-value-error" role="alert" className="mt-2 text-sm text-error">{addError}</p>
                            )}
                            <button type="submit" className="tf-button tf-button-primary mt-2 min-h-10 w-full">
                                <Plus aria-hidden="true" size={15} />
                                <span className="min-w-0 wrap-break-word">{parentForNewNode ? `Add child to ${customNodeLabel(parentForNewNode.value)}` : 'Add root'}</span>
                            </button>
                        </form>

                        <div className="mt-2 flex items-center gap-1">
                            <button
                                type="button"
                                title="Starter tree" aria-label="Starter tree"
                                className="tf-icon-btn"
                                onClick={() => {
                                    const starter = starterCustomTree();
                                    applyTree(starter, starter.rootId);
                                    setNotice('Starter tree restored.');
                                    showToast('Starter tree restored.', history.undo);
                                }}
                            >
                                <RotateCcw aria-hidden="true" size={16} />
                            </button>
                            <button
                                type="button"
                                title="Clear tree" aria-label="Clear tree"
                                className="tf-icon-btn"
                                onClick={() => {
                                    applyTree(clearCustomTree(), null);
                                    setNotice('Tree cleared. Add a root to start again.');
                                    showToast('Tree cleared.', history.undo);
                                }}
                            >
                                <Eraser aria-hidden="true" size={16} />
                            </button>
                        </div>
                        {notice && (
                            <p role="status" className="mt-2 truncate text-xs text-accent-cyan" title={notice}>{notice}</p>
                        )}
                    </SettingsSection>

                    <SettingsSection icon={Info} title="Node" name="custom-settings">
                        {selectedNode ? (
                            <>
                                <p className="wrap-break-word font-mono text-3xl tracking-tight">{customNodeLabel(selectedNode.value)}</p>
                                <p className="mt-1 text-sm text-text-secondary">
                                    {selectedNode.parentId
                                        ? `Child of ${customNodeLabel(getCustomNode(tree, selectedNode.parentId)?.value ?? '')}`
                                        : selectedNode.id === tree.rootId ? 'Root node' : 'Root of its own tree'}
                                    {' · '}depth {selectedDepth} · {selectedNode.childrenIds.length} children
                                    {' · '}subtree of {selectedSubtreeSize}
                                </p>
                                <form className="mt-3" onSubmit={handleRename}>
                                    <label htmlFor="custom-edit-value" className="sr-only">Rename selected node</label>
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
                                    <div className="mt-2 flex items-center gap-1">
                                        <button type="submit" aria-label="Rename node" title="Rename node" className="tf-button tf-button-secondary min-h-10 flex-1 whitespace-nowrap px-3">
                                            <Check aria-hidden="true" size={15} /> Rename
                                        </button>
                                        <button type="button" onClick={handleMakeRoot} disabled={selectedNode.id === tree.rootId} aria-label="Make this the root" title="Make this the root" className="tf-icon-btn disabled:opacity-40">
                                            <Crown aria-hidden="true" size={16} />
                                        </button>
                                        {selectedNode.parentId && (
                                            <button type="button" onClick={() => handleDisconnect(selectedNode.id)} aria-label="Detach from parent" title="Detach from parent" className="tf-icon-btn">
                                                <Unlink aria-hidden="true" size={16} />
                                            </button>
                                        )}
                                        <button type="button" onClick={handleDelete} aria-label="Delete node and subtree" title="Delete node and subtree" className="tf-icon-btn hover:!text-error">
                                            <Trash2 aria-hidden="true" size={16} />
                                        </button>
                                    </div>
                                </form>
                            </>
                        ) : (
                            <p className="text-[13px] text-text-muted">Select a node on the canvas.</p>
                        )}
                    </SettingsSection>


                    <SettingsSection icon={Swords} title="Game tree" name="custom-settings">
                        <p className="mb-2 text-[13px] leading-5 text-text-muted">
                            Exam-style game tree: set each level to MAX or MIN below
                            (alternating from the root by default), children are visited
                            left to right as drawn. Every node starts empty — only
                            leaves carry a value, the utility (a number); internal
                            nodes stay empty and their values are backed up for you.
                            Build it with the canvas tools, double-click leaves to
                            set utilities.
                        </p>
                        <label htmlFor="custom-game-algorithm" className="sr-only">Choose game algorithm</label>
                        <select
                            id="custom-game-algorithm"
                            value={gameAlgorithm}
                            onChange={(event) => setGameAlgorithm(event.target.value as CustomGameAlgorithm)}
                            className="tf-select mb-2"
                        >
                            <option value="alpha-beta">Alpha-beta pruning · α / β, pruned branches in red</option>
                            <option value="minimax">Minimax · backed-up values, reads every leaf</option>
                        </select>
                        <label htmlFor="custom-root-player" className="sr-only">Root player</label>
                        <select
                            id="custom-root-player"
                            value={rootPlayer}
                            onChange={(event) => handleRootPlayerChange(event.target.value as GamePlayer)}
                            className="tf-select"
                        >
                            <option value="max">Root is MAX</option>
                            <option value="min">Root is MIN</option>
                        </select>
                        {gameMaxDepth >= 0 && (
                            <div className="mt-2" aria-label="Player for each level">
                                <div className="mb-1 flex items-center justify-between">
                                    <span className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
                                        Levels
                                    </span>
                                    {hasLevelOverrides && (
                                        <button
                                            type="button"
                                            onClick={() => { setLevelPlayers([]); resetRun(); }}
                                            aria-label="Reset levels to alternating MAX MIN"
                                            title="Reset levels to alternating"
                                            className="tf-icon-btn !h-6 !w-6"
                                        >
                                            <RotateCcw aria-hidden="true" size={13} />
                                        </button>
                                    )}
                                </div>
                                <div className="grid grid-cols-2 gap-1">
                                    {Array.from(
                                        { length: Math.min(gameMaxDepth, 15) + 1 },
                                        (_, depth) => {
                                            const player = levelPlayerAt(rootPlayer, levelPlayers, depth);
                                            return (
                                                <div
                                                    key={depth}
                                                    className="flex items-center justify-between gap-1 border border-border-main px-1.5 py-1"
                                                >
                                                    <span className="font-mono text-[11px] text-text-muted">
                                                        L{depth}{depth === 0 ? ' root' : ''}
                                                    </span>
                                                    <span className="flex" role="group" aria-label={`Level ${depth} player`}>
                                                        {(['max', 'min'] as const).map((option) => (
                                                            <button
                                                                key={option}
                                                                type="button"
                                                                aria-pressed={player === option}
                                                                aria-label={`Level ${depth} is ${option.toUpperCase()}`}
                                                                onClick={() => handleLevelPlayerChange(depth, option)}
                                                                className={`px-1.5 py-0.5 font-mono text-[11px] font-bold tracking-wider transition-colors ${player === option
                                                                    ? option === 'max'
                                                                        ? 'bg-[#c4ff68] text-black'
                                                                        : 'bg-[#6ee7d8] text-black'
                                                                    : 'text-text-muted hover:text-text-primary'}`}
                                                            >
                                                                {option.toUpperCase()}
                                                            </button>
                                                        ))}
                                                    </span>
                                                </div>
                                            );
                                        },
                                    )}
                                </div>
                                {gameMaxDepth > 15 && (
                                    <p className="mt-1 text-[12px] text-text-muted">
                                        Deeper levels alternate from the root.
                                    </p>
                                )}
                                <p className="mt-1 text-[12px] leading-4 text-text-muted">
                                    Changing the root resets levels to alternating.
                                    You can also click a MAX / MIN label on the canvas during a run.
                                </p>
                            </div>
                        )}
                        {gameError && (
                            <p role="alert" className="mt-2 text-sm text-error">{gameError}</p>
                        )}
                        <button
                            type="button"
                            onClick={handleGameRun}
                            disabled={!tree.rootId}
                            aria-label="Run game tree algorithm"
                            className="tf-button tf-button-primary mt-2 min-h-10 w-full disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <Play aria-hidden="true" size={15} /> Run {gameAlgorithm === 'alpha-beta' ? 'alpha-beta' : 'minimax'}
                        </button>
                        <button
                            type="button"
                            onClick={handleLoadExamExample}
                            aria-label="Load exam alpha-beta example"
                            title="Load the CS 540-2 exam game tree"
                            className="tf-button tf-button-secondary mt-2 min-h-10 w-full"
                        >
                            <GraduationCap aria-hidden="true" size={15} /> Exam example (α-β)
                        </button>
                    </SettingsSection>

                    <SettingsSection icon={Search} title="Search" name="custom-settings">
                        <label htmlFor="custom-search-method" className="sr-only">Choose search method</label>
                        <select
                            id="custom-search-method"
                            value={searchMethod}
                            onChange={(event) => setSearchMethod(event.target.value as CustomTraversalOrder)}
                            className="tf-select mb-2"
                        >
                            {(Object.keys(SEARCH_METHOD_LABELS) as CustomTraversalOrder[]).map((method) => (
                                <option key={method} value={method}>{SEARCH_METHOD_LABELS[method]}</option>
                            ))}
                        </select>
                        <form onSubmit={handleSearch}>
                            <label htmlFor="custom-search-value" className="sr-only">Value to find</label>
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
                            <button type="submit" disabled={!tree.rootId} aria-label="Run search" title="Search by the chosen method" className="tf-button tf-button-primary mt-2 min-h-10 w-full disabled:opacity-50">
                                <Search aria-hidden="true" size={15} /> Search
                            </button>
                        </form>
                    </SettingsSection>

                    <SettingsSection icon={ListTree} title="Traversal" name="custom-settings">
                        <label htmlFor="custom-traversal-order" className="sr-only">Choose traversal order</label>
                        <select
                            id="custom-traversal-order"
                            value={traversalOrder}
                            onChange={(event) => setTraversalOrder(event.target.value as CustomTraversalOrder)}
                            className="tf-select"
                        >
                            {(Object.keys(CUSTOM_TRAVERSAL_LABELS) as CustomTraversalOrder[]).map((order) => (
                                <option key={order} value={order}>{CUSTOM_TRAVERSAL_LABELS[order]}</option>
                            ))}
                        </select>
                        <button
                            type="button"
                            onClick={handleTraversal}
                            disabled={!tree.rootId}
                            aria-label="Run selected traversal"
                            className="tf-button tf-button-secondary mt-2 min-h-10 w-full disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <Play aria-hidden="true" size={15} /> Run
                        </button>
                    </SettingsSection>

                </SettingsPanel>

                <section aria-label="Custom tree visualization" className="tf-stage">
                    <div className="tf-float tf-float-toolbar max-w-[calc(100%-10rem)]">
                        <SettingsPanelToggle
                                open={settingsOpen}
                                onToggle={toggleSettings}
                                panelId={PANEL_ID}
                            />
                            <span className="tf-toolbar-words"><h2 className="truncate text-sm font-medium">My tree</h2></span>
                            <UndoRedoButtons history={history} />
                            <span className="hidden pr-1 md:inline-flex">
                                <SavedIndicator status={saveStatus} />
                            </span>
                        <span className="tf-toolbar-words"><span className="min-w-0 truncate border-l border-white/10 pl-3 font-mono text-[11px] uppercase text-text-muted">
                            {run
                                ? run.kind === 'search'
                                    ? `SEARCH / ${run.method.toUpperCase()}`
                                    : run.kind === 'game'
                                        ? run.algorithm === 'alpha-beta' ? 'ALPHA-BETA · α ≥ β PRUNES' : 'MINIMAX'
                                        : `${run.order} traversal`
                                : tool === 'add-node'
                                    ? 'click to place a node'
                                    : tool === 'connect'
                                        ? connectFromId ? 'click the child node' : 'click the parent node'
                                        : tool === 'delete'
                                            ? 'click a node or link to delete'
                                            : 'unlimited children'}
                        </span></span>
                    </div>

                    <div className="tf-float right-3 top-3 p-1.5">
                        <OutputPanelToggle
                            open={outputOpen}
                            onToggle={toggleOutput}
                            panelId="custom-tree-output"
                            hasRun={run !== null}
                        />
                    </div>

                    <div className="tf-float tf-vtoolbar" role="group" aria-label="Canvas editor tools">
                        {([
                            ['move', 'Move / select (V)', MousePointer2],
                            ['pan', 'Pan canvas (H)', Hand],
                            ['add-node', 'Add node — click the canvas to place it', Plus],
                            ['connect', 'Connect parent to child', Spline],
                            ['delete', 'Delete node or detach link', Trash2],
                        ] as const).map(([id, label, Icon]) => (
                            <button
                                key={id}
                                type="button"
                                data-tip={label}
                                data-tip-pos="right"
                                aria-label={label}
                                aria-pressed={tool === id}
                                onClick={() => changeTool(id)}
                                className="tf-tip tf-tool-btn"
                            >
                                <Icon aria-hidden="true" size={17} />
                            </button>
                        ))}
                    </div>
                    {editorError && (
                        <p
                            role="alert"
                            className="tf-float absolute left-1/2 top-16 z-30 max-w-[calc(100%-2rem)] -translate-x-1/2 px-3 py-2 text-center text-[13px] text-error"
                        >
                            {editorError}
                        </p>
                    )}

                    <div className="absolute inset-0">
                        <div className="relative h-full w-full overflow-hidden">
                            <CustomTreeCanvas
                                tree={tree}
                                tool={tool}
                                connectFromId={connectFromId}
                                onToolChange={changeTool}
                                onAddNodeAt={handleAddNodeAt}
                                onMoveNodes={handleMoveNodes}
                                onNodeActivate={handleNodeActivate}
                                onDisconnect={handleDisconnect}
                                onBackgroundActivate={() => setConnectFromId(null)}
                                selectedNodeId={selectedNodeId}
                                selectedNodeIds={selectedNodeIds}
                                activeNodeId={currentStep?.nodeId ?? null}
                                visitedNodeIds={visitedNodeIds}
                                gameOverlay={gameOverlay}
                                onToggleGameLevel={handleToggleLevelPlayer}
                                legendText={run?.kind === 'game'
                                    ? 'Each level is MAX or MIN as set in Game tree settings (click a label to flip it) · children left to right · α/β beside each explored node · red ✂ branches are pruned'
                                    : undefined}
                                onNodeSelect={handleSelect}
                                onSelectionChange={handleSelectionChange}
                                onDeleteSelected={handleDeleteSelected}
                                onCopySelected={handleCopy}
                                onDuplicateSelected={handleDuplicate}
                                onRenameNode={(nodeId, value) => {
                                    const result = renameCustomNode(tree, nodeId, value);
                                    if (!result.ok) return result.error;
                                    applyTree(result.tree, nodeId);
                                    setNotice(value.trim() ? `Renamed node to “${value.trim()}”.` : 'Node cleared — it is empty now.');
                                    return null;
                                }}
                            />
                            {selectedNode && !settingsOpen && (
                                <button
                                    type="button"
                                    onClick={() => setSettingsOpen(true)}
                                    aria-label={`Open settings for node ${customNodeLabel(selectedNode.value)}`}
                                    className="tf-expand tf-float tf-tool-btn absolute left-3 top-20 z-20 max-w-[calc(100%-1.5rem)] text-xs"
                                >
                                    <Info aria-hidden="true" size={15} />
                                    <span aria-hidden="true" className="tf-expand-label">Node {customNodeLabel(selectedNode.value)}</span>
                                </button>
                            )}
                        </div>
                    </div>

                </section>

                <OutputPanel
                    id="custom-tree-output"
                    open={outputOpen}
                    onClose={() => setOutputOpen(false)}
                    label="Custom tree output and trace"
                    meta={run ? `${stepIndex + 1} / ${steps.length}` : 'No run'}
                    resize={outputPanel.resize}
                >
                    <TracePlaybackControls
                        index={stepIndex}
                        length={steps.length}
                        isPlaying={isPlaying}
                        message={currentStep?.message}
                        status={run?.kind}
                        speedMs={speedMs}
                        onRestart={() => {
                            setIsPlaying(false);
                            setStepIndex(0);
                        }}
                        onPrevious={() => moveStep(-1)}
                        onNext={() => moveStep(1)}
                        onTogglePlay={() => setIsPlaying((playing) => !playing)}
                        onSpeedChange={setSpeedMs}
                        previousLabel="Previous step"
                        nextLabel="Next step"
                    />
                    <OutputSection
                        title="Output"
                        className="tf-scroll max-h-[42%] shrink-0 overflow-y-auto border-b border-white/10 py-3 pr-1"
                    >
                        {!run ? (
                            <p className="text-[13px] text-text-muted">
                                Run a search, traversal, or game tree (minimax / alpha-beta) and its output lands here.
                            </p>
                        ) : (
                            <>
                                <p className="tf-eyebrow">VISITED SO FAR</p>
                                <div className="mt-2">
                                    <ol aria-label="Visited so far" className="flex flex-wrap items-center gap-2">
                                        {steps.slice(0, stepIndex + 1).map((step, index) => (
                                            <li key={`${step.nodeId}-${index}`} className="flex items-center gap-2">
                                                <span className={`tf-chip ${index === stepIndex ? 'tf-chip-active' : ''}`}>
                                                    {step.value || '∅'}
                                                </span>
                                                {index < stepIndex && (
                                                    <ArrowRight aria-hidden="true" size={13} className="text-text-muted" />
                                                )}
                                            </li>
                                        ))}
                                    </ol>
                                </div>
                                {currentStep?.frontier && (
                                    <div className="mt-3">
                                        <p className="tf-eyebrow">{currentStep.frontierKind === 'stack' ? 'STACK' : 'QUEUE'}</p>
                                        {currentStep.frontier.length > 0 ? (
                                            <ol aria-label={currentStep.frontierKind === 'stack' ? 'Stack' : 'Queue'} className="mt-2 flex flex-wrap items-center gap-2">
                                                {currentStep.frontier.map((value, index) => (
                                                    <li key={`${value}-${index}`} className="tf-chip">{value}</li>
                                                ))}
                                            </ol>
                                        ) : (
                                            <p className="mt-2 font-mono text-sm text-text-muted">empty</p>
                                        )}
                                    </div>
                                )}
                                {runFinished && run.kind === 'traversal' && (
                                    <div className="mt-3" role="status">
                                        <p className="tf-eyebrow">TRAVERSAL RESULT</p>
                                        <p className="mt-2 wrap-break-word font-mono text-sm leading-6 text-accent-lime" aria-label="Traversal result">
                                            [{run.values.join(', ')}]
                                        </p>
                                    </div>
                                )}
                                {runFinished && run.kind === 'search' && (
                                    <div className="mt-3" role="status">
                                        <p className="tf-eyebrow">SEARCH RESULT</p>
                                        <p className={`mt-2 text-base font-semibold ${run.found ? 'text-accent-lime' : 'text-error'}`}>
                                            {run.found ? `Found ${run.target}` : `${run.target} is not in this tree`}
                                        </p>
                                        <p className="mt-2 text-sm text-text-secondary">
                                            {run.comparisons} comparison{run.comparisons === 1 ? '' : 's'} via {SEARCH_METHOD_LABELS[run.method]}:
                                            {' '}{run.visitedValues.join(' → ')}
                                        </p>
                                    </div>
                                )}
                                {run.kind === 'game' && currentStep && 'bounds' in currentStep && run.algorithm === 'alpha-beta' && (
                                    <div className="mt-3">
                                        <p className="tf-eyebrow">ROOT α / β SO FAR</p>
                                        <p className="mt-2 font-mono text-sm text-text-secondary">
                                            α = {formatBound((currentStep as CustomGameResult['steps'][number]).bounds[run.result.rootId]?.alpha ?? Number.NEGATIVE_INFINITY)}
                                            {' · '}β = {formatBound((currentStep as CustomGameResult['steps'][number]).bounds[run.result.rootId]?.beta ?? Number.POSITIVE_INFINITY)}
                                        </p>
                                    </div>
                                )}
                                {runFinished && run.kind === 'game' && (
                                    <div className="mt-3" role="status">
                                        <p className="tf-eyebrow">{run.algorithm === 'alpha-beta' ? 'ALPHA-BETA RESULT' : 'MINIMAX RESULT'}</p>
                                        <p className="mt-2 text-base font-semibold text-accent-lime">
                                            Root value {run.result.rootValue}
                                            {run.result.bestChildId
                                                ? ` · best move → ${run.result.values[run.result.bestChildId]}`
                                                : ''}
                                        </p>
                                        <p className="mt-2 text-sm text-text-secondary">
                                            {run.algorithm === 'alpha-beta'
                                                ? `Final root α = ${formatBound(run.result.finalBounds[run.result.rootId]?.alpha ?? Number.NEGATIVE_INFINITY)}, β = ${formatBound(run.result.finalBounds[run.result.rootId]?.beta ?? Number.POSITIVE_INFINITY)}. Read ${run.result.evaluatedLeaves} of ${run.result.totalLeaves} leaves; pruned ${run.result.prunedTopIds.length} branch${run.result.prunedTopIds.length === 1 ? '' : 'es'} ✂ (red).`
                                                : `Read all ${run.result.totalLeaves} leaves — minimax never prunes.`}
                                        </p>
                                        <p className="mt-2 wrap-break-word font-mono text-sm leading-6 text-text-secondary" aria-label="Best line">
                                            {run.result.bestPathIds.map((id) => run.result.values[id] ?? customNodeLabel(getCustomNode(tree, id)?.value ?? '')).join(' → ')}
                                        </p>
                                    </div>
                                )}
                                {!runFinished && (
                                    <p className="mt-3 text-[13px] text-text-muted">
                                        Result at the final step.
                                    </p>
                                )}
                            </>
                        )}
                    </OutputSection>
                    <OutputSection title="Trace" className="flex min-h-0 flex-1 flex-col pt-3">
                        <TraceList
                            items={steps.map((step) => ({ type: step.value || '∅', message: step.message }))}
                            currentIndex={stepIndex}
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
