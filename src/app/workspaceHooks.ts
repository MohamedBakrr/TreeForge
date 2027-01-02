import { useCallback, useEffect, useRef, useState } from 'react';
import { isEditableTarget } from '../visualization/canvasViewport';

/**
 * Workspace hooks: undo/redo history over model snapshots and the shared
 * keyboard shortcuts. Components live in workspaceUx.tsx.
 */

// ---------------------------------------------------------------------------
// Undo / redo history over model snapshots.
// ---------------------------------------------------------------------------

const HISTORY_LIMIT = 100;
/** Rapid edits (dragging, typing a name) collapse into one undo step. */
const BURST_MS = 700;

export interface ModelHistory {
    undo: () => void;
    redo: () => void;
    canUndo: boolean;
    canRedo: boolean;
}

/**
 * Watches `value`; every change that is not itself an undo/redo pushes the
 * previous snapshot. Changes arriving in a rapid burst (node drag, label
 * typing, arrow-key nudges) keep the snapshot from before the burst, so
 * one Ctrl+Z undoes the whole gesture instead of one pixel/keystroke.
 */
export function useModelHistory<T>(
    value: T,
    apply: (next: T) => void,
    serialize: (value: T) => string = (entry) => JSON.stringify(entry),
): ModelHistory {
    const pastRef = useRef<T[]>([]);
    const futureRef = useRef<T[]>([]);
    const previousRef = useRef<{ value: T; key: string } | null>(null);
    const restoringRef = useRef(false);
    const burstStartRef = useRef(0);
    const [counts, setCounts] = useState({ past: 0, future: 0 });
    const bump = useCallback(() => {
        setCounts({ past: pastRef.current.length, future: futureRef.current.length });
    }, []);

    useEffect(() => {
        const key = serialize(value);
        const previous = previousRef.current;
        if (!previous) {
            previousRef.current = { value, key };
            return;
        }
        if (previous.key === key) {
            previousRef.current = { value, key };
            return;
        }
        if (restoringRef.current) {
            restoringRef.current = false;
            previousRef.current = { value, key };
            return;
        }
        const now = Date.now();
        const inBurst = now - burstStartRef.current < BURST_MS && pastRef.current.length > 0;
        if (!inBurst) {
            pastRef.current = [...pastRef.current.slice(-(HISTORY_LIMIT - 1)), previous.value];
            burstStartRef.current = now;
        }
        futureRef.current = [];
        previousRef.current = { value, key };
        bump();
    }, [value, serialize, bump]);

    const undo = useCallback(() => {
        const past = pastRef.current;
        if (past.length === 0 || !previousRef.current) return;
        const target = past[past.length - 1];
        pastRef.current = past.slice(0, -1);
        futureRef.current = [...futureRef.current, previousRef.current.value];
        burstStartRef.current = 0;
        restoringRef.current = true;
        apply(target);
        bump();
    }, [apply, bump]);

    const redo = useCallback(() => {
        const future = futureRef.current;
        if (future.length === 0 || !previousRef.current) return;
        const target = future[future.length - 1];
        futureRef.current = future.slice(0, -1);
        pastRef.current = [...pastRef.current, previousRef.current.value];
        burstStartRef.current = 0;
        restoringRef.current = true;
        apply(target);
        bump();
    }, [apply, bump]);

    return {
        undo,
        redo,
        canUndo: counts.past > 0,
        canRedo: counts.future > 0,
    };
}

// ---------------------------------------------------------------------------
// Keyboard shortcuts.
// ---------------------------------------------------------------------------

export interface WorkspaceShortcutHandlers {
    onUndo?: () => void;
    onRedo?: () => void;
    onCopy?: () => void;
    onPaste?: () => void;
    onDuplicate?: () => void;
    onSelectAll?: () => void;
    onRename?: () => void;
    onToggleHelp?: () => void;
}

/**
 * Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z / Ctrl+Y redo, Ctrl/Cmd+C/V copy &
 * paste, Ctrl/Cmd+D duplicate, Ctrl/Cmd+A select all, F2 rename the
 * selected node, ? opens the shortcuts help. Never fires while typing in
 * an input/select/textarea/contentEditable, so text fields keep their
 * native copy/paste/undo. Delete/Backspace and V/H/Space/Esc stay with
 * the canvases that already own them.
 */
export function useWorkspaceShortcuts(handlers: WorkspaceShortcutHandlers): void {
    const handlersRef = useRef(handlers);
    useEffect(() => {
        handlersRef.current = handlers;
    }, [handlers]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || isEditableTarget(event.target)) return;
            const current = handlersRef.current;
            const mod = event.ctrlKey || event.metaKey;
            const key = event.key.toLowerCase();

            if (mod && !event.altKey) {
                if (key === 'z' && event.shiftKey) {
                    if (current.onRedo) { event.preventDefault(); current.onRedo(); }
                } else if (key === 'z') {
                    if (current.onUndo) { event.preventDefault(); current.onUndo(); }
                } else if (key === 'y') {
                    if (current.onRedo) { event.preventDefault(); current.onRedo(); }
                } else if (key === 'c') {
                    if (current.onCopy) { event.preventDefault(); current.onCopy(); }
                } else if (key === 'v') {
                    if (current.onPaste) { event.preventDefault(); current.onPaste(); }
                } else if (key === 'd') {
                    if (current.onDuplicate) { event.preventDefault(); current.onDuplicate(); }
                } else if (key === 'a') {
                    if (current.onSelectAll) { event.preventDefault(); current.onSelectAll(); }
                }
                return;
            }
            if (event.altKey) return;
            if (event.key === 'F2') {
                if (current.onRename) { event.preventDefault(); current.onRename(); }
            } else if (event.key === '?') {
                if (current.onToggleHelp) { event.preventDefault(); current.onToggleHelp(); }
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);
}

