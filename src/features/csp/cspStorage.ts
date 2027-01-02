import {
    boolOr,
    isRecord,
    numberInRange,
    oneOf,
    readWorkspaceState,
    stringArray,
    writeWorkspaceState,
    type WriteStateResult,
} from '../../app/workspaceState';
import { defaultSettingsOpen } from '../../app/settingsPanelUtils';
import type { CspMethod, CspProblem, ValueOrder, VariableOrder } from '../../csp/engine';
import { cspExamples, starterCustomCsp } from '../../csp/examples';

/**
 * Persistence for the CSP workspace, same contract as the other three
 * workspaces: versioned envelopes via workspaceState (stale tabs refuse to
 * overwrite newer saves), validated reads with safe fallbacks, and the
 * exact place restored after a refresh — source, example, method,
 * orderings, tool, selection, panels, speed, plus the custom problem.
 */

export const CSP_CUSTOM_KEY = 'treeforge:csp:custom:v1';
export const CSP_UI_KEY = 'treeforge:ui:csp:v1';

export type CspSource = 'example' | 'custom';
export type CspTool = 'select' | 'pan' | 'add' | 'connect' | 'delete';

export const CSP_TOOLS: CspTool[] = ['select', 'pan', 'add', 'connect', 'delete'];
export const CSP_METHODS: CspMethod[] = ['backtracking', 'forward-checking', 'ac3', 'mac'];

export interface CspUiState {
    source: CspSource;
    exampleId: string;
    method: CspMethod;
    variableOrder: VariableOrder;
    valueOrder: ValueOrder;
    tool: CspTool;
    selectedIds: string[];
    settingsOpen: boolean;
    outputOpen: boolean;
    speedMs: number;
}

function validateProblem(value: unknown): CspProblem | null {
    if (!isRecord(value) || !Array.isArray(value.variables) || !Array.isArray(value.constraints)) {
        return null;
    }
    if (value.variables.length === 0 || value.variables.length > 40) return null;
    const variables = [];
    const ids = new Set<string>();
    for (const entry of value.variables) {
        if (!isRecord(entry)) return null;
        const id = typeof entry.id === 'string' ? entry.id.slice(0, 40) : '';
        const label = typeof entry.label === 'string' ? entry.label.slice(0, 24) : '';
        const domain = stringArray(entry.domain).slice(0, 12)
            .map((item) => item.slice(0, 12));
        const x = numberInRange(entry.x, -5000, 5000);
        const y = numberInRange(entry.y, -5000, 5000);
        if (!id || !label || domain.length === 0 || x === null || y === null) return null;
        if (ids.has(id)) return null;
        ids.add(id);
        variables.push({ id, label, domain: [...new Set(domain)], x, y });
    }
    const constraints = [];
    for (const entry of value.constraints) {
        if (!isRecord(entry)) return null;
        const a = typeof entry.a === 'string' ? entry.a : '';
        const b = typeof entry.b === 'string' ? entry.b : '';
        // Custom problems only store ≠ constraints; pairs stay with examples.
        if (!ids.has(a) || !ids.has(b) || a === b) return null;
        constraints.push({
            id: typeof entry.id === 'string' && entry.id ? entry.id.slice(0, 60) : `${a}-${b}`,
            a,
            b,
            kind: 'neq' as const,
            label: '≠',
        });
    }
    return { variables, constraints };
}

export function readCustomCsp(): CspProblem {
    const { data } = readWorkspaceState<CspProblem>(CSP_CUSTOM_KEY, validateProblem);
    return data ?? starterCustomCsp();
}

export function writeCustomCsp(problem: CspProblem): WriteStateResult {
    return writeWorkspaceState(CSP_CUSTOM_KEY, problem);
}

export function readCspUi(): CspUiState {
    const fallback: CspUiState = {
        source: 'example',
        exampleId: cspExamples[0].id,
        method: 'ac3',
        variableOrder: 'input',
        valueOrder: 'listed',
        tool: 'select',
        selectedIds: [],
        settingsOpen: defaultSettingsOpen(),
        outputOpen: false,
        speedMs: 650,
    };
    const { data } = readWorkspaceState<CspUiState>(CSP_UI_KEY, (value) => {
        if (!isRecord(value)) return null;
        const exampleId = typeof value.exampleId === 'string'
            && cspExamples.some((example) => example.id === value.exampleId)
            ? value.exampleId
            : fallback.exampleId;
        return {
            source: oneOf(value.source, ['example', 'custom'] as const) ?? fallback.source,
            exampleId,
            method: oneOf(value.method, CSP_METHODS) ?? fallback.method,
            variableOrder: oneOf(value.variableOrder, ['input', 'mrv'] as const)
                ?? fallback.variableOrder,
            valueOrder: oneOf(value.valueOrder, ['listed', 'lcv'] as const)
                ?? fallback.valueOrder,
            tool: oneOf(value.tool, CSP_TOOLS) ?? fallback.tool,
            selectedIds: stringArray(value.selectedIds).slice(0, 40),
            settingsOpen: boolOr(value.settingsOpen, fallback.settingsOpen),
            outputOpen: boolOr(value.outputOpen, fallback.outputOpen),
            speedMs: numberInRange(value.speedMs, 100, 5000) ?? fallback.speedMs,
        };
    });
    return data ?? fallback;
}

export function writeCspUi(state: CspUiState): WriteStateResult {
    return writeWorkspaceState(CSP_UI_KEY, state);
}
