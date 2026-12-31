import { useCallback, useEffect, useState, type CSSProperties } from 'react';

/**
 * Resizable workspace side panels (settings on the left, output on the
 * right), shared by the tree, custom-tree, and graph workspaces.
 *
 * - Desktop (lg+): the panel width is a grid column driven by a CSS
 *   variable, so dragging the panel edge resizes the column and the canvas
 *   column (`minmax(0, 1fr)`) takes the rest. CSS also caps each column
 *   against the viewport, so a width stored on a wide monitor can never
 *   squeeze the canvas away on a narrower one.
 * - Mobile: panels stay slide-in drawers at a relative width; the drag
 *   handle is not rendered there.
 * - The chosen width persists in localStorage (one key per panel, shared
 *   across workspaces) and syncs across tabs via the `storage` event.
 */

export const SETTINGS_PANEL_WIDTH = {
    storageKey: 'treeforge:settings-panel-width',
    defaultWidth: 300,
    minWidth: 240,
    maxWidth: 480,
} as const;

export const OUTPUT_PANEL_WIDTH = {
    storageKey: 'treeforge:output-panel-width',
    defaultWidth: 340,
    minWidth: 260,
    maxWidth: 560,
} as const;

export interface PanelResizeConfig {
    width: number;
    minWidth: number;
    maxWidth: number;
    defaultWidth: number;
    onResize: (width: number) => void;
    onReset: () => void;
}

export function clampPanelWidth(width: number, minWidth: number, maxWidth: number): number {
    if (!Number.isFinite(width)) return minWidth;
    return Math.min(maxWidth, Math.max(minWidth, Math.round(width)));
}

function readStoredWidth(
    storageKey: string,
    defaultWidth: number,
    minWidth: number,
    maxWidth: number,
): number {
    try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw === null) return defaultWidth;
        const parsed = Number(raw);
        return Number.isFinite(parsed)
            ? clampPanelWidth(parsed, minWidth, maxWidth)
            : defaultWidth;
    } catch {
        return defaultWidth;
    }
}

export interface UseResizablePanelResult {
    width: number;
    /** Spread-ready config for `SettingsPanel` / `OutputPanel`. */
    resize: PanelResizeConfig;
}

export function useResizablePanel({
    storageKey,
    defaultWidth,
    minWidth,
    maxWidth,
}: {
    storageKey: string;
    defaultWidth: number;
    minWidth: number;
    maxWidth: number;
}): UseResizablePanelResult {
    const [width, setWidth] = useState(() => (
        typeof window === 'undefined'
            ? defaultWidth
            : readStoredWidth(storageKey, defaultWidth, minWidth, maxWidth)
    ));

    const onResize = useCallback((next: number) => {
        setWidth(clampPanelWidth(next, minWidth, maxWidth));
    }, [minWidth, maxWidth]);

    const onReset = useCallback(() => {
        setWidth(defaultWidth);
    }, [defaultWidth]);

    // Persist every change (drag, keyboard, reset) so the width survives
    // reloads and follows the user between workspaces.
    useEffect(() => {
        try {
            window.localStorage.setItem(storageKey, String(width));
        } catch {
            // Private mode / quota: resizing still works for the session.
        }
    }, [storageKey, width]);

    // Keep open tabs (and other mounted workspaces) in step.
    useEffect(() => {
        const onStorage = (event: StorageEvent) => {
            if (event.key !== storageKey || event.newValue === null) return;
            const parsed = Number(event.newValue);
            if (Number.isFinite(parsed)) {
                setWidth(clampPanelWidth(parsed, minWidth, maxWidth));
            }
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, [storageKey, minWidth, maxWidth]);

    return {
        width,
        resize: { width, minWidth, maxWidth, defaultWidth, onResize, onReset },
    };
}

/**
 * CSS variables the workspace grid reads at desktop widths (see
 * `.tf-workspace-grid` in globals.css). The grid itself decides the column
 * template from `data-settings-open` / `data-output-open`, so closed
 * panels and mobile drawers never reserve column space.
 */
export function workspaceGridStyle(settingsWidth: number, outputWidth: number): CSSProperties {
    return {
        '--tf-settings-panel-width': `${settingsWidth}px`,
        '--tf-output-panel-width': `${outputWidth}px`,
    } as CSSProperties;
}
