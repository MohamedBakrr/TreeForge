/**
 * Versioned localStorage envelopes for workspace state (UI place + models).
 *
 * Every write carries `savedAt`. A tab remembers the newest `savedAt` it
 * has seen for each key; if storage meanwhile holds a NEWER envelope (a
 * second tab saved after this tab loaded), a write from this stale tab is
 * refused instead of silently overwriting the newer state. The caller
 * surfaces that ("changed in another tab") and the user can refresh to
 * pick the newer state up — no silent data loss either way.
 *
 * Reads accept both the envelope and the legacy raw payload (pre-envelope
 * saves), so existing custom graphs/trees keep loading untouched.
 */

export interface KeyValueStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem?(key: string): void;
}

export const WORKSPACE_STATE_VERSION = 2;

interface Envelope<T> {
    version: number;
    savedAt: number;
    data: T;
}

/** Newest savedAt this tab has read or written, per storage key. */
const lastSeenSavedAt = new Map<string, number>();

function defaultStorage(): KeyValueStorage | null {
    try {
        return window.localStorage;
    } catch {
        return null;
    }
}

function parseEnvelope<T>(raw: string): Envelope<T> | null {
    try {
        const parsed: unknown = JSON.parse(raw);
        if (
            typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
            && (parsed as Envelope<T>).version === WORKSPACE_STATE_VERSION
            && typeof (parsed as Envelope<T>).savedAt === 'number'
            && 'data' in parsed
        ) {
            return parsed as Envelope<T>;
        }
    } catch {
        // fall through
    }
    return null;
}

export interface ReadStateResult<T> {
    /** Validated data, or null when nothing usable is stored. */
    data: T | null;
    /** True when a stored payload existed but failed validation. */
    invalid: boolean;
}

/**
 * Read + validate stored state. `validate` receives the unwrapped payload
 * (envelope data, or the legacy raw JSON value) and returns the typed
 * value or null. Legacy payloads get savedAt 0, so the first envelope
 * write from any tab wins over them.
 */
export function readWorkspaceState<T>(
    key: string,
    validate: (value: unknown) => T | null,
    providedStorage?: KeyValueStorage,
): ReadStateResult<T> {
    const storage = providedStorage ?? defaultStorage();
    if (!storage) return { data: null, invalid: false };
    let raw: string | null;
    try {
        raw = storage.getItem(key);
    } catch {
        return { data: null, invalid: true };
    }
    if (raw === null) return { data: null, invalid: false };

    const envelope = parseEnvelope<unknown>(raw);
    if (envelope) {
        lastSeenSavedAt.set(key, Math.max(lastSeenSavedAt.get(key) ?? 0, envelope.savedAt));
        const data = validate(envelope.data);
        return { data, invalid: data === null };
    }
    // Legacy raw payload (written before envelopes existed).
    try {
        const data = validate(JSON.parse(raw) as unknown);
        if (data !== null) lastSeenSavedAt.set(key, Math.max(lastSeenSavedAt.get(key) ?? 0, 0));
        return { data, invalid: data === null };
    } catch {
        return { data: null, invalid: true };
    }
}

export type WriteStateResult = 'saved' | 'stale' | 'error';

/**
 * Write state unless storage already holds a newer envelope than this tab
 * has seen (another tab saved in the meantime). `force` is for explicit
 * user intent that must win (not used for routine autosave).
 */
export function writeWorkspaceState<T>(
    key: string,
    data: T,
    providedStorage?: KeyValueStorage,
    options?: { force?: boolean; now?: number },
): WriteStateResult {
    const storage = providedStorage ?? defaultStorage();
    if (!storage) return 'error';
    try {
        if (!options?.force) {
            const raw = storage.getItem(key);
            const existing = raw ? parseEnvelope<unknown>(raw) : null;
            const seen = lastSeenSavedAt.get(key) ?? 0;
            if (existing && existing.savedAt > seen) return 'stale';
        }
        const savedAt = Math.max(options?.now ?? Date.now(), (lastSeenSavedAt.get(key) ?? 0) + 1);
        const envelope: Envelope<T> = { version: WORKSPACE_STATE_VERSION, savedAt, data };
        storage.setItem(key, JSON.stringify(envelope));
        lastSeenSavedAt.set(key, savedAt);
        return 'saved';
    } catch {
        return 'error';
    }
}

/** Test hook: forget what this "tab" has seen. */
export function resetWorkspaceStateTracking(): void {
    lastSeenSavedAt.clear();
}

// ---------------------------------------------------------------------------
// Small validation helpers shared by the three workspaces' UI-state readers.
// ---------------------------------------------------------------------------

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
    return typeof value === 'string' && (allowed as readonly string[]).includes(value)
        ? value as T
        : null;
}

export function boolOr(value: unknown, fallback: boolean): boolean {
    return typeof value === 'boolean' ? value : fallback;
}

export function stringOrNull(value: unknown): string | null {
    return typeof value === 'string' && value.length > 0 ? value : null;
}

export function stringArray(value: unknown): string[] {
    return Array.isArray(value)
        ? value.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
        : [];
}

export function numberInRange(value: unknown, min: number, max: number): number | null {
    return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
        ? value
        : null;
}
