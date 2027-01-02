import { beforeEach, describe, expect, it } from 'vitest';
import {
    readWorkspaceState,
    resetWorkspaceStateTracking,
    writeWorkspaceState,
    type KeyValueStorage,
} from './workspaceState';

function memoryStorage(): KeyValueStorage & { map: Map<string, string> } {
    const map = new Map<string, string>();
    return {
        map,
        getItem: (key) => map.get(key) ?? null,
        setItem: (key, value) => { map.set(key, value); },
        removeItem: (key) => { map.delete(key); },
    };
}

const validate = (value: unknown): { count: number } | null => (
    typeof value === 'object' && value !== null
    && typeof (value as { count: unknown }).count === 'number'
        ? value as { count: number }
        : null
);

describe('workspaceState envelopes', () => {
    beforeEach(() => resetWorkspaceStateTracking());

    it('round-trips data through a versioned envelope', () => {
        const storage = memoryStorage();
        expect(writeWorkspaceState('k', { count: 3 }, storage)).toBe('saved');
        const stored = JSON.parse(storage.map.get('k')!);
        expect(stored.version).toBe(2);
        expect(typeof stored.savedAt).toBe('number');
        expect(readWorkspaceState('k', validate, storage).data).toEqual({ count: 3 });
    });

    it('still reads legacy raw payloads written before envelopes', () => {
        const storage = memoryStorage();
        storage.map.set('k', JSON.stringify({ count: 7 }));
        const result = readWorkspaceState('k', validate, storage);
        expect(result.data).toEqual({ count: 7 });
        expect(result.invalid).toBe(false);
    });

    it('reports invalid payloads instead of throwing', () => {
        const storage = memoryStorage();
        storage.map.set('k', '{not json');
        expect(readWorkspaceState('k', validate, storage)).toEqual({ data: null, invalid: true });
        storage.map.set('k', JSON.stringify({ count: 'x' }));
        expect(readWorkspaceState('k', validate, storage)).toEqual({ data: null, invalid: true });
        expect(readWorkspaceState('missing', validate, storage)).toEqual({ data: null, invalid: false });
    });

    it('refuses a stale tab write that would overwrite a newer save', () => {
        const storage = memoryStorage();
        // This tab loads state saved at t=100.
        storage.map.set('k', JSON.stringify({ version: 2, savedAt: 100, data: { count: 1 } }));
        expect(readWorkspaceState('k', validate, storage).data).toEqual({ count: 1 });

        // Another tab saves newer state at t=200.
        storage.map.set('k', JSON.stringify({ version: 2, savedAt: 200, data: { count: 2 } }));

        // This tab's autosave (based on the old snapshot) is refused and
        // the newer data survives untouched.
        expect(writeWorkspaceState('k', { count: 99 }, storage, { now: 300 })).toBe('stale');
        expect(JSON.parse(storage.map.get('k')!).data).toEqual({ count: 2 });

        // After re-reading (refresh), writes succeed again.
        expect(readWorkspaceState('k', validate, storage).data).toEqual({ count: 2 });
        expect(writeWorkspaceState('k', { count: 3 }, storage, { now: 400 })).toBe('saved');
        expect(readWorkspaceState('k', validate, storage).data).toEqual({ count: 3 });
    });

    it('savedAt is monotonic even within the same millisecond', () => {
        const storage = memoryStorage();
        writeWorkspaceState('k', { count: 1 }, storage, { now: 1000 });
        writeWorkspaceState('k', { count: 2 }, storage, { now: 1000 });
        expect(JSON.parse(storage.map.get('k')!).savedAt).toBeGreaterThan(1000);
    });
});
