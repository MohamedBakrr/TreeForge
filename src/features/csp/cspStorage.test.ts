import { beforeEach, describe, expect, it } from 'vitest';
import { resetWorkspaceStateTracking } from '../../app/workspaceState';
import {
    CSP_CUSTOM_KEY,
    CSP_UI_KEY,
    readCspUi,
    readCustomCsp,
    writeCspUi,
    writeCustomCsp,
} from './cspStorage';
import { starterCustomCsp } from '../../csp/examples';

describe('CSP persistence', () => {
    beforeEach(() => {
        window.localStorage.clear();
        resetWorkspaceStateTracking();
    });

    it('restores the exact place after a refresh', () => {
        writeCspUi({
            source: 'custom',
            exampleId: 'queens-8',
            method: 'mac',
            variableOrder: 'mrv',
            valueOrder: 'lcv',
            tool: 'connect',
            selectedIds: ['a'],
            settingsOpen: false,
            outputOpen: true,
            speedMs: 300,
        });
        const restored = readCspUi();
        expect(restored.source).toBe('custom');
        expect(restored.exampleId).toBe('queens-8');
        expect(restored.method).toBe('mac');
        expect(restored.variableOrder).toBe('mrv');
        expect(restored.tool).toBe('connect');
        expect(restored.outputOpen).toBe(true);
        expect(restored.speedMs).toBe(300);
    });

    it('falls back safely on invalid stored state', () => {
        window.localStorage.setItem(CSP_UI_KEY, '{"method":"nope"}');
        window.localStorage.setItem(CSP_CUSTOM_KEY, 'not json');
        expect(readCspUi().method).toBe('ac3');
        expect(readCustomCsp()).toEqual(starterCustomCsp());
    });

    it('round-trips a custom problem and refuses stale-tab overwrites', () => {
        const problem = starterCustomCsp();
        expect(writeCustomCsp(problem)).toBe('saved');
        expect(readCustomCsp()).toEqual(problem);

        // Another tab (which has read the current save) writes something newer.
        resetWorkspaceStateTracking();
        readCustomCsp();
        const newer = {
            ...problem,
            variables: problem.variables.slice(0, 2),
            constraints: problem.constraints.slice(0, 1),
        };
        expect(writeCustomCsp(newer)).toBe('saved');
        // Simulate the stale tab: forget it saw the newer save, then write.
        const raw = window.localStorage.getItem(CSP_CUSTOM_KEY) ?? '';
        const envelope = JSON.parse(raw) as { savedAt: number };
        resetWorkspaceStateTracking();
        window.localStorage.setItem(
            CSP_CUSTOM_KEY,
            JSON.stringify({ ...envelope, savedAt: envelope.savedAt + 100000 }),
        );
        expect(writeCustomCsp(problem)).toBe('stale');
    });
});
