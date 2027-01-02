import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type FormEvent,
} from 'react';
import {
    ArrowLeft,
    BookOpen,
    Eraser,
    Hand,
    MousePointer2,
    Network,
    Play,
    Plus,
    RotateCcw,
    Shapes,
    Spline,
    Trash2,
    TreeDeciduous,
    X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { SeoHead } from '../../app/SeoHead';
import { RepositoryLink } from '../../app/RepositoryLink';
import { SettingsPanel, SettingsPanelToggle, SettingsSection } from '../../app/SettingsPanel';
import {
    OutputPanel,
    OutputPanelToggle,
    OutputSection,
    TraceList,
    TracePlaybackControls,
} from '../../app/OutputPanel';
import {
    OUTPUT_PANEL_WIDTH,
    SETTINGS_PANEL_WIDTH,
    useResizablePanel,
    workspaceGridStyle,
} from '../../app/panelResize';
import { isMobileViewport } from '../../app/settingsPanelUtils';
import {
    SavedIndicator,
    ShortcutsHelpButton,
    ShortcutsHelpDialog,
    UndoRedoButtons,
    WorkspaceToast,
    type SaveStatus,
    type ToastState,
} from '../../app/workspaceUx';
import { useModelHistory, useWorkspaceShortcuts } from '../../app/workspaceHooks';
import { isEditableTarget } from '../../visualization/canvasViewport';
import { SelectionBar } from '../../visualization/canvasChrome';
import {
    CSP_METHOD_LABELS,
    solveCsp,
    validateCspProblem,
    type CspMethod,
    type CspProblem,
    type CspResult,
    type ValueOrder,
    type VariableOrder,
} from '../../csp/engine';
import { cspExamples, getCspExample, starterCustomCsp } from '../../csp/examples';
import { CspCanvas } from './CspCanvas';
import { valueColour } from '../../csp/colours';
import {
    CSP_METHODS,
    readCspUi,
    readCustomCsp,
    writeCspUi,
    writeCustomCsp,
    type CspSource,
    type CspTool,
} from './cspStorage';

/**
 * CSP workspace: pick a book example (arc consistency, backtracking +
 * forward checking, the unsat triangle), map colouring, N-Queens, or build
 * your own variables/domains/≠ constraints — then solve step by step with
 * backtracking, forward checking, AC-3 preprocessing, or MAC, with MRV /
 * least-constraining-value ordering. Place and custom problem persist
 * across refresh exactly like the other workspaces.
 */

const PANEL_ID = 'csp-settings';
const OUTPUT_ID = 'csp-output';

const TOOL_BUTTONS: Array<{ tool: CspTool; label: string; icon: typeof MousePointer2; customOnly?: boolean }> = [
    { tool: 'select', label: 'Select tool (V)', icon: MousePointer2 },
    { tool: 'pan', label: 'Pan tool (H)', icon: Hand },
    { tool: 'add', label: 'Add variable — click the canvas', icon: Plus, customOnly: true },
    { tool: 'connect', label: 'Connect ≠ constraint — click two variables', icon: Spline, customOnly: true },
    { tool: 'delete', label: 'Delete tool — click a variable', icon: Trash2, customOnly: true },
];

function parseDomain(text: string): string[] {
    return [...new Set(
        text.split(/[,\s]+/).map((entry) => entry.trim().slice(0, 12)).filter(Boolean),
    )].slice(0, 12);
}

export function CspWorkspacePage() {
    const [initialUi] = useState(readCspUi);
    const [customProblem, setCustomProblem] = useState<CspProblem>(readCustomCsp);
    const [source, setSource] = useState<CspSource>(initialUi.source);
    const [exampleId, setExampleId] = useState(initialUi.exampleId);
    const [method, setMethod] = useState<CspMethod>(initialUi.method);
    const [variableOrder, setVariableOrder] = useState<VariableOrder>(initialUi.variableOrder);
    const [valueOrder, setValueOrder] = useState<ValueOrder>(initialUi.valueOrder);
    const [tool, setTool] = useState<CspTool>(initialUi.tool);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(
        () => new Set(initialUi.selectedIds),
    );
    const [settingsOpen, setSettingsOpen] = useState(initialUi.settingsOpen);
    const [outputOpen, setOutputOpen] = useState(initialUi.outputOpen);
    const [speedMs, setSpeedMs] = useState(initialUi.speedMs);
    const [connectFromId, setConnectFromId] = useState<string | null>(null);
    const [run, setRun] = useState<CspResult | null>(null);
    const [stepIndex, setStepIndex] = useState(-1);
    const [isPlaying, setIsPlaying] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState<string | null>(null);
    const [helpOpen, setHelpOpen] = useState(false);
    const [toast, setToast] = useState<ToastState | null>(null);
    const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
    const [newLabel, setNewLabel] = useState('');
    const [newDomain, setNewDomain] = useState('R, G, B');
    const [editLabel, setEditLabel] = useState('');
    const [editDomain, setEditDomain] = useState('');
    const nameInputRef = useRef<HTMLInputElement>(null);
    const toastIdRef = useRef(0);

    const settingsPanel = useResizablePanel(SETTINGS_PANEL_WIDTH);
    const outputPanel = useResizablePanel(OUTPUT_PANEL_WIDTH);

    const example = getCspExample(exampleId);
    const editable = source === 'custom';
    const problem = editable ? customProblem : example.problem;
    const selected = problem.variables.filter((variable) => selectedIds.has(variable.id));
    const primary = selected.length === 1 ? selected[0] : null;
    const step = run && stepIndex >= 0 ? run.steps[stepIndex] ?? null : null;

    const showToast = useCallback((message: string, onUndo?: () => void) => {
        toastIdRef.current += 1;
        setToast({
            id: toastIdRef.current,
            message,
            actionLabel: onUndo ? 'Undo' : undefined,
            onAction: onUndo,
        });
    }, []);

    const history = useModelHistory(customProblem, setCustomProblem);

    // Persist the exact place + custom problem (stale-tab safe).
    useEffect(() => {
        const timer = window.setTimeout(() => {
            const uiResult = writeCspUi({
                source,
                exampleId,
                method,
                variableOrder,
                valueOrder,
                tool,
                selectedIds: [...selectedIds],
                settingsOpen,
                outputOpen,
                speedMs,
            });
            const modelResult = writeCustomCsp(customProblem);
            setSaveStatus(
                uiResult === 'saved' && modelResult === 'saved'
                    ? 'saved'
                    : uiResult === 'stale' || modelResult === 'stale'
                        ? 'stale'
                        : 'error',
            );
        }, 200);
        return () => window.clearTimeout(timer);
    }, [
        source, exampleId, method, variableOrder, valueOrder, tool,
        selectedIds, settingsOpen, outputOpen, speedMs, customProblem,
    ]);

    // Playback ticker.
    useEffect(() => {
        if (!isPlaying || !run) return;
        if (stepIndex >= run.steps.length - 1) {
            setIsPlaying(false);
            return;
        }
        const timer = window.setTimeout(
            () => setStepIndex((index) => Math.min(index + 1, run.steps.length - 1)),
            speedMs,
        );
        return () => window.clearTimeout(timer);
    }, [isPlaying, stepIndex, run, speedMs]);

    // Keep the editor fields in step with the single selection.
    useEffect(() => {
        setEditLabel(primary?.label ?? '');
        setEditDomain(primary?.domain.join(', ') ?? '');
    }, [primary?.id, primary?.label, primary?.domain]);

    const resetRun = useCallback(() => {
        setRun(null);
        setStepIndex(-1);
        setIsPlaying(false);
    }, []);

    const applyCustom = useCallback((next: CspProblem) => {
        setCustomProblem(next);
        resetRun();
    }, [resetRun]);

    const handleRun = () => {
        const problemError = validateCspProblem(problem);
        if (problemError) {
            setError(problemError);
            return;
        }
        setError('');
        const result = solveCsp(problem, { method, variableOrder, valueOrder });
        setRun(result);
        setStepIndex(result.steps.length > 0 ? 0 : -1);
        setIsPlaying(result.steps.length > 1);
        setOutputOpen(true);
        if (isMobileViewport()) setSettingsOpen(false);
        setNotice(result.solution
            ? `Solved in ${result.steps.length} steps.`
            : result.truncated
                ? 'Search stopped at the step cap — try a stronger method.'
                : 'No solution exists for this problem.');
    };

    const deleteVariables = useCallback((ids: Set<string>) => {
        if (!editable || ids.size === 0) return;
        applyCustom({
            variables: customProblem.variables.filter((variable) => !ids.has(variable.id)),
            constraints: customProblem.constraints.filter(
                (constraint) => !ids.has(constraint.a) && !ids.has(constraint.b),
            ),
        });
        setSelectedIds(new Set());
        setConnectFromId(null);
        showToast(
            ids.size === 1 ? 'Variable deleted.' : `${ids.size} variables deleted.`,
            history.undo,
        );
    }, [editable, customProblem, applyCustom, history.undo, showToast]);

    const addVariableAt = useCallback((x: number, y: number) => {
        const label = newLabel.trim().slice(0, 24)
            || `V${customProblem.variables.length + 1}`;
        const domain = parseDomain(newDomain);
        if (domain.length === 0) {
            setError('Give the new variable a domain, e.g. R, G, B.');
            return;
        }
        setError('');
        const id = `var-${Date.now().toString(36)}-${customProblem.variables.length}`;
        applyCustom({
            variables: [...customProblem.variables, { id, label, domain, x, y }],
            constraints: customProblem.constraints,
        });
        setSelectedIds(new Set([id]));
        setNewLabel('');
        setNotice(`${label} added with domain {${domain.join(', ')}}.`);
    }, [newLabel, newDomain, customProblem, applyCustom]);

    const handleNodeActivate = (id: string) => {
        if (!editable) return;
        if (tool === 'delete') {
            deleteVariables(new Set([id]));
            return;
        }
        if (tool !== 'connect') return;
        if (!connectFromId) {
            setConnectFromId(id);
            setSelectedIds(new Set([id]));
            setNotice('Now click the second variable for the ≠ constraint.');
            return;
        }
        if (connectFromId === id) {
            setConnectFromId(null);
            return;
        }
        const exists = customProblem.constraints.some(
            (constraint) =>
                (constraint.a === connectFromId && constraint.b === id)
                || (constraint.a === id && constraint.b === connectFromId),
        );
        setConnectFromId(null);
        if (exists) {
            setNotice('Those variables are already constrained.');
            return;
        }
        applyCustom({
            variables: customProblem.variables,
            constraints: [
                ...customProblem.constraints,
                { id: `${connectFromId}-${id}`, a: connectFromId, b: id, kind: 'neq', label: '≠' },
            ],
        });
        setSelectedIds(new Set([id]));
        setNotice('≠ constraint added.');
    };

    const handleBackground = (world: { x: number; y: number }) => {
        if (tool === 'add' && editable) {
            addVariableAt(Math.round(world.x), Math.round(world.y));
            return;
        }
        setConnectFromId(null);
    };

    const handleMoveNode = (id: string, x: number, y: number) => {
        if (!editable) {
            // Examples: dragging only rearranges the view for this visit.
            return;
        }
        setCustomProblem((current) => ({
            ...current,
            variables: current.variables.map((variable) =>
                variable.id === id ? { ...variable, x: Math.round(x), y: Math.round(y) } : variable),
        }));
    };

    const handleEditVariable = (event: FormEvent) => {
        event.preventDefault();
        if (!primary || !editable) return;
        const label = editLabel.trim().slice(0, 24);
        const domain = parseDomain(editDomain);
        if (!label) {
            setError('The variable needs a name.');
            return;
        }
        if (domain.length === 0) {
            setError('The domain cannot be empty, e.g. R, G, B.');
            return;
        }
        setError('');
        applyCustom({
            variables: customProblem.variables.map((variable) =>
                variable.id === primary.id ? { ...variable, label, domain } : variable),
            constraints: customProblem.constraints,
        });
        setNotice(`${label} updated — domain {${domain.join(', ')}}.`);
    };

    const handleAddVariable = (event: FormEvent) => {
        event.preventDefault();
        const count = customProblem.variables.length;
        addVariableAt(180 + (count % 4) * 130, 160 + Math.floor(count / 4) * 150);
    };

    useWorkspaceShortcuts({
        onUndo: editable ? history.undo : undefined,
        onRedo: editable ? history.redo : undefined,
        onSelectAll: () => setSelectedIds(new Set(problem.variables.map((v) => v.id))),
        onRename: () => {
            if (primary && editable) {
                setSettingsOpen(true);
                window.setTimeout(() => nameInputRef.current?.focus(), 60);
            }
        },
        onToggleHelp: () => setHelpOpen((open) => !open),
    });

    // Delete / Backspace + arrow-key nudge for the selection.
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || isEditableTarget(event.target)) return;
            if ((event.key === 'Delete' || event.key === 'Backspace') && editable) {
                if (selectedIds.size > 0) {
                    event.preventDefault();
                    deleteVariables(new Set(selectedIds));
                }
                return;
            }
            if (!editable || selectedIds.size === 0) return;
            const stepSize = event.shiftKey ? 24 : 6;
            const delta = {
                ArrowLeft: [-stepSize, 0],
                ArrowRight: [stepSize, 0],
                ArrowUp: [0, -stepSize],
                ArrowDown: [0, stepSize],
            }[event.key];
            if (!delta) return;
            event.preventDefault();
            setCustomProblem((current) => ({
                ...current,
                variables: current.variables.map((variable) =>
                    selectedIds.has(variable.id)
                        ? { ...variable, x: variable.x + delta[0], y: variable.y + delta[1] }
                        : variable),
            }));
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [editable, selectedIds, deleteVariables]);

    const statsLine = useMemo(
        () => `${problem.variables.length} variables · ${problem.constraints.length} constraints`,
        [problem],
    );

    const assignmentEntries = problem.variables.map((variable) => ({
        variable,
        value: step?.assignment[variable.id],
        domain: step?.domains[variable.id] ?? variable.domain,
    }));

    return (
        <div className="tf-app-shell text-text-primary">
            <SeoHead
                title="CSP Solver Workspace | TreeForge"
                description="Solve constraint satisfaction problems step by step: backtracking, forward checking, AC-3 arc consistency and MAC on graph colouring, map colouring and N-Queens — or build your own CSP."
                path="/workspace/csp"
            />
            <header className="tf-app-header">
                <div className="flex min-w-0 items-center gap-3 sm:gap-5">
                    <Link to="/" aria-label="Back to TreeForge home" className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-border-main text-text-secondary transition-colors hover:text-text-primary">
                        <ArrowLeft aria-hidden="true" size={16} />
                    </Link>
                    <span className="hidden text-xs font-semibold tracking-[0.18em] sm:inline">TREEFORGE</span>
                    <span className="h-5 w-px bg-border-main" />
                    <h1 className="truncate text-sm font-medium tracking-tight sm:text-base">
                        CSP workspace
                    </h1>
                    <span className="hidden shrink-0 border-l border-border-main pl-3 font-mono text-xs uppercase text-text-muted sm:inline">
                        constraints
                    </span>
                </div>
                <nav aria-label="Main navigation" className="flex shrink-0 items-center gap-3 sm:gap-5">
                    <Link to="/learn/csp" aria-label="CSP lesson" data-tip="CSP lesson" data-tip-pos="bottom" className="tf-tip tf-icon-btn hidden sm:inline-flex"><BookOpen aria-hidden="true" size={17} /></Link>
                    <Link to="/workspace/bst" aria-label="Tree workspace" data-tip="Tree workspace" data-tip-pos="bottom" className="tf-tip tf-icon-btn hidden md:inline-flex"><TreeDeciduous aria-hidden="true" size={17} /></Link>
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
                    id={PANEL_ID}
                    open={settingsOpen}
                    onClose={() => setSettingsOpen(false)}
                    label="CSP settings"
                    className="tf-settings border-r border-white/10 p-3"
                    resize={settingsPanel.resize}
                >
                    <p className="flex shrink-0 flex-wrap items-center gap-2 px-1 font-mono text-[11px] text-text-muted">
                        {statsLine}
                        <SavedIndicator status={saveStatus} />
                    </p>

                    <SettingsSection icon={Play} title="Solve" name="csp-settings" defaultOpen>
                        <label className="tf-field">
                            <span>Problem source</span>
                            <select
                                aria-label="Problem source"
                                className="tf-select"
                                value={source}
                                onChange={(event) => {
                                    setSource(event.target.value as CspSource);
                                    setSelectedIds(new Set());
                                    setConnectFromId(null);
                                    resetRun();
                                }}
                            >
                                <option value="example">Examples</option>
                                <option value="custom">Build your own</option>
                            </select>
                        </label>
                        {source === 'example' && (
                            <>
                                <label className="tf-field mt-2">
                                    <span>Example</span>
                                    <select
                                        aria-label="Example"
                                        className="tf-select"
                                        value={exampleId}
                                        onChange={(event) => {
                                            setExampleId(event.target.value);
                                            setSelectedIds(new Set());
                                            resetRun();
                                        }}
                                    >
                                        {cspExamples.map((entry) => (
                                            <option key={entry.id} value={entry.id}>{entry.title}</option>
                                        ))}
                                    </select>
                                </label>
                                <p className="mt-2 text-[13px] leading-5 text-text-muted">{example.note}</p>
                            </>
                        )}
                        <label className="tf-field mt-2">
                            <span>Method</span>
                            <select
                                aria-label="Method"
                                className="tf-select"
                                value={method}
                                onChange={(event) => setMethod(event.target.value as CspMethod)}
                            >
                                {CSP_METHODS.map((entry) => (
                                    <option key={entry} value={entry}>{CSP_METHOD_LABELS[entry]}</option>
                                ))}
                            </select>
                        </label>
                        <label className="tf-field mt-2">
                            <span>Variable order</span>
                            <select
                                aria-label="Variable order"
                                className="tf-select"
                                value={variableOrder}
                                onChange={(event) => setVariableOrder(event.target.value as VariableOrder)}
                            >
                                <option value="input">Input order</option>
                                <option value="mrv">MRV · smallest domain first</option>
                            </select>
                        </label>
                        <label className="tf-field mt-2">
                            <span>Value order</span>
                            <select
                                aria-label="Value order"
                                className="tf-select"
                                value={valueOrder}
                                onChange={(event) => setValueOrder(event.target.value as ValueOrder)}
                            >
                                <option value="listed">As listed</option>
                                <option value="lcv">Least-constraining value</option>
                            </select>
                        </label>
                        <button
                            type="button"
                            onClick={handleRun}
                            className="tf-button tf-button-primary mt-3 min-h-11 w-full"
                        >
                            <Play aria-hidden="true" size={15} /> Run solver
                        </button>
                        {error && (
                            <p role="alert" className="mt-2 text-sm text-error">{error}</p>
                        )}
                        {notice && (
                            <p role="status" className="mt-2 text-xs leading-5 text-accent-cyan">{notice}</p>
                        )}
                    </SettingsSection>

                    <SettingsSection icon={Shapes} title="Editor" name="csp-settings">
                        {editable ? (
                            <>
                                <form onSubmit={handleAddVariable}>
                                    <label className="tf-field">
                                        <span>New variable name</span>
                                        <input
                                            aria-label="New variable name"
                                            className="tf-input"
                                            value={newLabel}
                                            maxLength={24}
                                            placeholder="e.g. V4"
                                            onChange={(event) => setNewLabel(event.target.value)}
                                        />
                                    </label>
                                    <label className="tf-field mt-2">
                                        <span>Domain (comma separated)</span>
                                        <input
                                            aria-label="New variable domain"
                                            className="tf-input"
                                            value={newDomain}
                                            placeholder="R, G, B"
                                            onChange={(event) => setNewDomain(event.target.value)}
                                        />
                                    </label>
                                    <button type="submit" className="tf-button tf-button-secondary mt-2 min-h-10 w-full">
                                        <Plus aria-hidden="true" size={15} /> Add variable
                                    </button>
                                </form>
                                <p className="mt-2 text-[13px] leading-5 text-text-muted">
                                    Or use the toolbar: Add drops a variable where you click,
                                    Connect links two variables with ≠, Delete removes one.
                                </p>
                                <div className="mt-2 flex items-center gap-1">
                                    <button
                                        type="button"
                                        title="Starter problem"
                                        aria-label="Starter problem"
                                        className="tf-icon-btn"
                                        onClick={() => {
                                            applyCustom(starterCustomCsp());
                                            setSelectedIds(new Set());
                                            showToast('Starter problem restored.', history.undo);
                                        }}
                                    >
                                        <RotateCcw aria-hidden="true" size={16} />
                                    </button>
                                    <button
                                        type="button"
                                        title="Clear problem"
                                        aria-label="Clear problem"
                                        className="tf-icon-btn"
                                        onClick={() => {
                                            applyCustom({ variables: [], constraints: [] });
                                            setSelectedIds(new Set());
                                            showToast('Problem cleared.', history.undo);
                                        }}
                                    >
                                        <Eraser aria-hidden="true" size={16} />
                                    </button>
                                </div>
                                {customProblem.constraints.length > 0 && (
                                    <ul aria-label="Constraints" className="mt-3 space-y-1">
                                        {customProblem.constraints.map((constraint) => {
                                            const label = (id: string) => customProblem.variables
                                                .find((variable) => variable.id === id)?.label ?? id;
                                            return (
                                                <li
                                                    key={constraint.id}
                                                    className="flex items-center justify-between gap-2 font-mono text-xs text-text-secondary"
                                                >
                                                    <span>{label(constraint.a)} ≠ {label(constraint.b)}</span>
                                                    <button
                                                        type="button"
                                                        aria-label={`Remove constraint ${label(constraint.a)} not equal ${label(constraint.b)}`}
                                                        className="tf-icon-btn !h-7 !w-7"
                                                        onClick={() => applyCustom({
                                                            variables: customProblem.variables,
                                                            constraints: customProblem.constraints
                                                                .filter((entry) => entry.id !== constraint.id),
                                                        })}
                                                    >
                                                        <X aria-hidden="true" size={13} />
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </>
                        ) : (
                            <p className="text-[13px] leading-5 text-text-muted">
                                Examples are read-only. Switch Problem source to
                                “Build your own” to add variables, edit domains, and
                                connect ≠ constraints.
                            </p>
                        )}
                    </SettingsSection>

                    <SettingsSection icon={Network} title="Variable" name="csp-settings">
                        {primary ? (
                            editable ? (
                                <form onSubmit={handleEditVariable}>
                                    <label className="tf-field">
                                        <span>Name</span>
                                        <input
                                            ref={nameInputRef}
                                            aria-label="Variable name"
                                            className="tf-input"
                                            value={editLabel}
                                            maxLength={24}
                                            onChange={(event) => setEditLabel(event.target.value)}
                                        />
                                    </label>
                                    <label className="tf-field mt-2">
                                        <span>Domain (comma separated)</span>
                                        <input
                                            aria-label="Variable domain"
                                            className="tf-input"
                                            value={editDomain}
                                            onChange={(event) => setEditDomain(event.target.value)}
                                        />
                                    </label>
                                    <button type="submit" className="tf-button tf-button-secondary mt-2 min-h-10 w-full">
                                        Save variable
                                    </button>
                                    <button
                                        type="button"
                                        className="tf-button tf-button-secondary mt-2 min-h-10 w-full"
                                        onClick={() => deleteVariables(new Set([primary.id]))}
                                    >
                                        <Trash2 aria-hidden="true" size={15} /> Delete variable
                                    </button>
                                </form>
                            ) : (
                                <div>
                                    <p className="font-mono text-3xl tracking-tight">{primary.label}</p>
                                    <p className="mt-1 text-sm text-text-secondary">
                                        Domain {'{'}{primary.domain.join(', ')}{'}'}
                                        {step?.assignment[primary.id]
                                            ? ` · assigned ${step.assignment[primary.id]}`
                                            : ''}
                                    </p>
                                </div>
                            )
                        ) : (
                            <p className="text-[13px] leading-5 text-text-muted">
                                Click a variable on the canvas to inspect
                                {editable ? ' and edit' : ''} it. Shift+click or drag a
                                marquee for several.
                            </p>
                        )}
                    </SettingsSection>
                </SettingsPanel>

                <section className="tf-stage" aria-label="CSP canvas">
                    <div className="tf-float tf-float-toolbar">
                        <SettingsPanelToggle
                            open={settingsOpen}
                            panelId={PANEL_ID}
                            onToggle={() => {
                                setSettingsOpen((open) => !open);
                                if (isMobileViewport()) setOutputOpen(false);
                            }}
                        />
                        <span className="tf-toolbar-words">
                            <span className="truncate text-sm font-medium">
                                {editable ? 'Build your own CSP' : example.title}
                            </span>
                            <SavedIndicator status={saveStatus} />
                        </span>
                        {editable && <UndoRedoButtons history={history} />}
                    </div>

                    <div className="tf-float tf-vtoolbar" role="toolbar" aria-label="CSP tools">
                        {TOOL_BUTTONS.filter((entry) => editable || !entry.customOnly).map((entry) => {
                            const Icon = entry.icon;
                            return (
                                <button
                                    key={entry.tool}
                                    type="button"
                                    aria-label={entry.label}
                                    aria-pressed={tool === entry.tool}
                                    data-tip={entry.label}
                                    data-tip-pos="right"
                                    className="tf-tip tf-tool-btn"
                                    onClick={() => {
                                        setTool(entry.tool);
                                        setConnectFromId(null);
                                    }}
                                >
                                    <Icon aria-hidden="true" size={17} />
                                </button>
                            );
                        })}
                    </div>

                    <div className="absolute right-3 top-3 z-20">
                        <OutputPanelToggle
                            open={outputOpen}
                            panelId={OUTPUT_ID}
                            hasRun={Boolean(run)}
                            onToggle={() => {
                                setOutputOpen((open) => !open);
                                if (isMobileViewport()) setSettingsOpen(false);
                            }}
                        />
                    </div>

                    <CspCanvas
                        problem={problem}
                        step={step}
                        tool={tool}
                        editable={editable}
                        selectedIds={selectedIds}
                        connectFromId={connectFromId}
                        boardSize={editable ? undefined : example.boardSize}
                        onToolChange={setTool}
                        onSelectionChange={setSelectedIds}
                        onNodeActivate={handleNodeActivate}
                        onBackgroundActivate={handleBackground}
                        onMoveNode={handleMoveNode}
                        onEscape={() => {
                            setSelectedIds(new Set());
                            setConnectFromId(null);
                        }}
                    />

                    <SelectionBar count={selectedIds.size} onClear={() => setSelectedIds(new Set())}>
                        {editable && (
                            <button
                                type="button"
                                aria-label="Delete selected variables"
                                data-tip="Delete selected (Delete)"
                                data-tip-pos="top"
                                className="tf-tip tf-icon-btn !h-9 !w-9"
                                onClick={() => deleteVariables(new Set(selectedIds))}
                            >
                                <Trash2 aria-hidden="true" size={15} />
                            </button>
                        )}
                    </SelectionBar>
                </section>

                <OutputPanel
                    id={OUTPUT_ID}
                    open={outputOpen}
                    onClose={() => setOutputOpen(false)}
                    label="CSP output and trace"
                    meta={run ? `${stepIndex + 1} / ${run.steps.length}` : undefined}
                    resize={outputPanel.resize}
                >
                    <TracePlaybackControls
                        index={stepIndex}
                        length={run?.steps.length ?? 0}
                        isPlaying={isPlaying}
                        message={step?.message}
                        status={step?.type}
                        speedMs={speedMs}
                        onRestart={() => {
                            setIsPlaying(false);
                            setStepIndex(run && run.steps.length > 0 ? 0 : -1);
                        }}
                        onPrevious={() => {
                            setIsPlaying(false);
                            setStepIndex((index) => Math.max(0, index - 1));
                        }}
                        onNext={() => {
                            setIsPlaying(false);
                            setStepIndex((index) => Math.min((run?.steps.length ?? 1) - 1, index + 1));
                        }}
                        onTogglePlay={() => {
                            if (!run) return;
                            if (!isPlaying && stepIndex >= run.steps.length - 1) setStepIndex(0);
                            setIsPlaying((playing) => !playing);
                        }}
                        onSpeedChange={setSpeedMs}
                    />
                    <OutputSection title="Assignment & domains" className="mt-3 shrink-0">
                        <ul className="space-y-1.5">
                            {assignmentEntries.map(({ variable, value, domain }) => (
                                <li
                                    key={variable.id}
                                    className="flex items-center gap-2 font-mono text-xs text-text-secondary"
                                >
                                    <span
                                        aria-hidden="true"
                                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/20"
                                        style={{ background: value ? valueColour(value) : 'transparent' }}
                                    />
                                    <span className="w-14 shrink-0 truncate text-text-primary">{variable.label}</span>
                                    <span className="min-w-0 truncate">
                                        {value ? `= ${value}` : `{${domain.join(', ') || '∅'}}`}
                                    </span>
                                </li>
                            ))}
                        </ul>
                        {run && (
                            <p className="mt-3 font-mono text-[11px] leading-5 text-text-muted">
                                {run.solution ? 'Solution found' : run.truncated ? 'Stopped at step cap' : 'No solution'}
                                {' · '}{run.stats.assignments} assignments
                                {' · '}{run.stats.backtracks} backtracks
                                {' · '}{run.stats.prunedValues} values pruned
                                {' · '}{run.stats.arcChecks} arc checks
                            </p>
                        )}
                    </OutputSection>
                    <OutputSection title="Trace" className="mt-4 flex min-h-0 flex-1 flex-col">
                        <TraceList
                            items={(run?.steps ?? []).map((entry) => ({
                                type: entry.type,
                                message: entry.message,
                            }))}
                            currentIndex={stepIndex}
                            label="CSP solver trace"
                            emptyText="No run yet — pick a method and press Run solver."
                        />
                    </OutputSection>
                </OutputPanel>
            </main>

            <ShortcutsHelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
            <WorkspaceToast toast={toast} onDismiss={() => setToast(null)} />
        </div>
    );
}
