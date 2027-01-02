import { useEffect, useRef, type ReactNode } from 'react';
import { Check, Keyboard, Redo2, Undo2, X } from 'lucide-react';
import type { ModelHistory } from './workspaceHooks';

/**
 * Shared workspace UX: undo/redo history, keyboard shortcuts, a toast with
 * an Undo action, a shortcuts help dialog, and a subtle "Saved" indicator.
 * Used by all three workspaces so the behaviour is identical everywhere.
 */

const SHORTCUT_ROWS: Array<[string, string]> = [
    ['Ctrl/⌘ + Z', 'Undo'],
    ['Ctrl/⌘ + Shift + Z · Ctrl + Y', 'Redo'],
    ['Ctrl/⌘ + C / V', 'Copy / paste selected nodes'],
    ['Ctrl/⌘ + D', 'Duplicate selection'],
    ['Ctrl/⌘ + A', 'Select all nodes'],
    ['Delete / Backspace', 'Delete selection'],
    ['F2 or double-click', 'Rename node'],
    ['V / H', 'Select tool / pan tool'],
    ['Hold Space', 'Pan while held'],
    ['Esc', 'Clear selection / cancel'],
    ['Arrow keys', 'Nudge selected node (Shift = bigger step)'],
    ['?', 'This shortcuts list'],
];

/** Icon button (hover label) that opens the shortcuts dialog. */
export function ShortcutsHelpButton({ onClick }: { onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label="Keyboard shortcuts"
            data-tip="Keyboard shortcuts (?)"
            data-tip-pos="bottom"
            className="tf-tip tf-icon-btn hidden sm:inline-flex"
        >
            <Keyboard aria-hidden="true" size={17} />
        </button>
    );
}

export function ShortcutsHelpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
    const closeRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!open) return;
        closeRef.current?.focus();
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [open, onClose]);

    if (!open) return null;
    return (
        <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4"
            onPointerDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Keyboard shortcuts"
                className="max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-y-auto border border-border-main bg-[#101310] p-4 shadow-[0_18px_50px_rgba(0,0,0,0.6)]"
            >
                <div className="flex items-center justify-between gap-3">
                    <h2 className="font-mono text-[11px] uppercase tracking-[0.18em] text-text-muted">
                        Keyboard shortcuts
                    </h2>
                    <button
                        ref={closeRef}
                        type="button"
                        onClick={onClose}
                        aria-label="Close shortcuts"
                        className="tf-icon-btn !h-8 !w-8"
                    >
                        <X aria-hidden="true" size={15} />
                    </button>
                </div>
                <dl className="mt-3 flex flex-col">
                    {SHORTCUT_ROWS.map(([keys, action]) => (
                        <div
                            key={keys}
                            className="flex items-baseline justify-between gap-4 border-b border-white/5 py-1.5 last:border-b-0"
                        >
                            <dt className="shrink-0 font-mono text-xs text-accent-lime">{keys}</dt>
                            <dd className="text-right text-[13px] text-text-secondary">{action}</dd>
                        </div>
                    ))}
                </dl>
                <p className="mt-3 text-xs leading-5 text-text-muted">
                    Shortcuts pause while you type in a field, so copy, paste and undo
                    keep working normally inside inputs.
                </p>
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Toast with optional Undo action + saved indicator + undo/redo buttons.
// ---------------------------------------------------------------------------

export interface ToastState {
    id: number;
    message: string;
    actionLabel?: string;
    onAction?: () => void;
}

export function WorkspaceToast({
    toast,
    onDismiss,
}: {
    toast: ToastState | null;
    onDismiss: () => void;
}) {
    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(onDismiss, 7000);
        return () => window.clearTimeout(timer);
    }, [toast, onDismiss]);

    if (!toast) return null;
    return (
        <div
            role="status"
            aria-live="polite"
            className="fixed bottom-4 left-1/2 z-[60] flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-3 border border-border-main bg-[#101310] py-2 pl-4 pr-2 shadow-[0_14px_44px_rgba(0,0,0,0.55)]"
        >
            <span className="min-w-0 truncate text-sm text-text-primary" title={toast.message}>
                {toast.message}
            </span>
            {toast.actionLabel && toast.onAction && (
                <button
                    type="button"
                    onClick={() => {
                        toast.onAction?.();
                        onDismiss();
                    }}
                    className="shrink-0 px-2 py-1 font-mono text-xs font-semibold uppercase tracking-wide text-accent-lime transition-colors hover:text-text-primary"
                >
                    {toast.actionLabel}
                </button>
            )}
            <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss notification"
                className="tf-icon-btn !h-8 !w-8 shrink-0"
            >
                <X aria-hidden="true" size={14} />
            </button>
        </div>
    );
}

export type SaveStatus = 'saved' | 'stale' | 'error';

/** Subtle autosave state: a check + "Saved", or a warning when not. */
export function SavedIndicator({ status }: { status: SaveStatus }) {
    if (status === 'saved') {
        return (
            <span
                className="inline-flex items-center gap-1 font-mono text-[11px] text-text-muted"
                title="Your place and work are saved on this device — refresh and you will land right back here."
            >
                <Check aria-hidden="true" size={12} className="text-accent-lime" /> Saved
            </span>
        );
    }
    return (
        <span
            role="alert"
            className="inline-flex items-center gap-1 font-mono text-[11px] text-warning"
            title={status === 'stale'
                ? 'This workspace changed in another tab. Refresh to load the newer state; this tab will not overwrite it.'
                : 'Changes could not be saved in this browser.'}
        >
            {status === 'stale' ? 'Changed in another tab — refresh' : 'Not saved'}
        </span>
    );
}

/** Undo/redo icon buttons for the floating toolbar. */
export function UndoRedoButtons({ history }: { history: ModelHistory }) {
    return (
        <>
            <button
                type="button"
                onClick={history.undo}
                disabled={!history.canUndo}
                aria-label="Undo"
                data-tip="Undo (Ctrl+Z)"
                data-tip-pos="bottom"
                className="tf-tip tf-tool-btn disabled:opacity-35"
            >
                <Undo2 aria-hidden="true" size={16} />
            </button>
            <button
                type="button"
                onClick={history.redo}
                disabled={!history.canRedo}
                aria-label="Redo"
                data-tip="Redo (Ctrl+Shift+Z)"
                data-tip-pos="bottom"
                className="tf-tip tf-tool-btn disabled:opacity-35"
            >
                <Redo2 aria-hidden="true" size={16} />
            </button>
        </>
    );
}

/** Selection-bar icon action (copy / duplicate) with hover label. */
export function SelectionActionButton({
    label,
    onClick,
    children,
}: {
    label: string;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <button
            type="button"
            data-tip={label}
            data-tip-pos="top"
            aria-label={label}
            onClick={onClick}
            className="tf-tip tf-icon-btn !h-9 !w-9"
        >
            {children}
        </button>
    );
}
