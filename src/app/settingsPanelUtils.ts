/**
 * Viewport helpers for the collapsible settings panel: a slide-in drawer on
 * mobile (starts closed), an in-flow sidebar column on desktop (starts open).
 */

export function isMobileViewport(): boolean {
    return typeof window !== 'undefined' && window.innerWidth < 1024;
}

/** Open by default on desktop, closed (drawer) on mobile. */
export function defaultSettingsOpen(): boolean {
    return !isMobileViewport();
}
