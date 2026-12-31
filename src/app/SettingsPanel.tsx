import { PanelLeftClose, Settings2, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { isMobileViewport } from './settingsPanelUtils';

/**
 * Collapsible workspace settings panel, shared by the tree, custom-tree,
 * and graph workspaces so the canvas keeps the space.
 *
 * - Desktop (lg+): an in-flow sidebar column. Hiding it removes the column
 *   from the grid, so the canvas column stretches to fill the width.
 * - Mobile: a slide-in drawer over the canvas with a backdrop, a close
 *   button, and Escape to close. It starts closed so the canvas leads.
 *
 * The toggle button (`SettingsPanelToggle`) lives in the canvas toolbar and
 * stays reachable whether the panel is open or not.
 */

export function SettingsPanelToggle({
    open,
    onToggle,
    panelId,
}: {
    open: boolean;
    onToggle: () => void;
    panelId: string;
}) {
    return (
        <button
            id={`${panelId}-toggle`}
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-controls={panelId}
            className="tf-button tf-button-secondary min-h-10 shrink-0 px-3 text-sm"
        >
            {open
                ? <><PanelLeftClose aria-hidden="true" size={15} /> Hide settings</>
                : <><Settings2 aria-hidden="true" size={15} /> Settings</>}
        </button>
    );
}

export interface SettingsPanelProps {
    id: string;
    open: boolean;
    onClose: () => void;
    /** Accessible name for the panel region. */
    label: string;
    /** Extra classes for the desktop column (borders, padding, scrolling). */
    className?: string;
    children: ReactNode;
}

export function SettingsPanel({ id, open, onClose, label, className = '', children }: SettingsPanelProps) {
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const wasOpenRef = useRef(open);

    // Escape closes the drawer; focus moves to the close button when the
    // drawer opens on mobile so keyboard users land inside it.
    useEffect(() => {
        if (!open) {
            wasOpenRef.current = false;
            return;
        }
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && isMobileViewport()) {
                onClose();
                document.getElementById(`${id}-toggle`)?.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        if (!wasOpenRef.current && isMobileViewport()) {
            closeButtonRef.current?.focus();
        }
        wasOpenRef.current = true;
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [open, onClose, id]);

    return (
        <>
            {open && (
                <button
                    type="button"
                    aria-label="Close settings"
                    onClick={onClose}
                    className="fixed inset-0 z-40 cursor-default bg-black/60 lg:hidden"
                />
            )}
            <aside
                id={id}
                aria-label={label}
                aria-hidden={!open}
                className={[
                    // Mobile drawer.
                    'fixed inset-y-0 left-0 z-50 w-[min(88vw,360px)] overflow-y-auto shadow-[0_24px_60px_rgb(0_0_0/55%)] transition-[transform,visibility] duration-200',
                    open ? 'visible translate-x-0' : 'invisible -translate-x-full',
                    // Desktop sidebar column; hidden removes it from the grid.
                    'lg:static lg:z-auto lg:w-auto lg:translate-x-0 lg:shadow-none',
                    open ? 'lg:block' : 'lg:hidden',
                    className,
                ].join(' ')}
            >
                <div className="mb-4 flex items-center justify-between gap-3">
                    <p className="tf-eyebrow flex items-center gap-2">
                        <Settings2 aria-hidden="true" size={13} /> Settings
                    </p>
                    <button
                        ref={closeButtonRef}
                        type="button"
                        onClick={() => {
                            onClose();
                            document.getElementById(`${id}-toggle`)?.focus();
                        }}
                        aria-label="Hide settings panel"
                        className="inline-flex h-9 w-9 items-center justify-center border border-border-main text-text-secondary transition-colors hover:text-text-primary"
                    >
                        <X aria-hidden="true" size={16} />
                    </button>
                </div>
                {children}
            </aside>
        </>
    );
}
