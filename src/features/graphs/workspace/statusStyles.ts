import { PlaybackGameNodeStatus, PlaybackNodeStatus } from '../../../graphs/playback/playback';

/**
 * Palette shared by the workspace canvases.
 *
 * One status = one look, everywhere: the graph canvas, the derived search
 * tree, and the game tree all paint from these records, so a vertex and its
 * occurrence are visually the same object.
 */

export interface CanvasNodeStyle {
    fill: string;
    stroke: string;
    text: string;
    strokeWidth: number;
    /** Drawn with a dashed stroke (pruned / never-read branches). */
    dashed?: boolean;
}

export const SEARCH_NODE_STYLES: Record<PlaybackNodeStatus, CanvasNodeStyle> = {
    discovered: { fill: '#1d201e', stroke: '#858a82', text: '#f2f3ee', strokeWidth: 1.5 },
    frontier: { fill: '#1d201e', stroke: '#ffcc70', text: '#f2f3ee', strokeWidth: 2 },
    current: { fill: '#c4ff68', stroke: '#c4ff68', text: '#080909', strokeWidth: 2 },
    closed: { fill: '#171918', stroke: '#292c29', text: '#858a82', strokeWidth: 1.5 },
    reopened: { fill: '#1d201e', stroke: '#ff6464', text: '#f2f3ee', strokeWidth: 2 },
    goal: { fill: '#c4ff68', stroke: '#c4ff68', text: '#080909', strokeWidth: 2 },
};

export const DEFAULT_SEARCH_NODE_STYLE: CanvasNodeStyle = {
    fill: '#171918',
    stroke: '#555a53',
    text: '#f2f3ee',
    strokeWidth: 1.5,
};

export const GAME_NODE_STYLES: Record<PlaybackGameNodeStatus, CanvasNodeStyle> = {
    expanded: { fill: '#1d201e', stroke: '#ffcc70', text: '#f2f3ee', strokeWidth: 2 },
    evaluated: { fill: '#c4ff68', stroke: '#c4ff68', text: '#080909', strokeWidth: 2 },
    propagated: { fill: '#1d201e', stroke: '#c4ff68', text: '#f2f3ee', strokeWidth: 2 },
    pruned: { fill: '#171918', stroke: '#ff6464', text: '#858a82', strokeWidth: 1.5, dashed: true },
};

/** Inside an abandoned (pruned) subtree: no event ever touched it. */
export const UNREAD_NODE_STYLE: CanvasNodeStyle = {
    fill: '#171918',
    stroke: '#292c29',
    text: '#858a82',
    strokeWidth: 1.5,
    dashed: true,
};

export const EDGE_COLORS = {
    default: '#292c29',
    examined: '#858a82',
    relaxed: '#c4ff68',
} as const;

/** Compact metric rendering: integers as-is, fractional weights to 2 places. */
export function formatMetric(value: number): string {
    if (Number.isInteger(value)) return String(value);
    return value.toFixed(2);
}

/** Alpha/beta bounds: ±∞ stay symbolic instead of printing "Infinity". */
export function formatBound(value: number): string {
    if (value === Number.POSITIVE_INFINITY) return '+\u221E';
    if (value === Number.NEGATIVE_INFINITY) return '-\u221E';
    return formatMetric(value);
}
