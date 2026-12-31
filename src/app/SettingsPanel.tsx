import { ChevronDown, PanelLeftClose, RotateCcw, Settings2, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { PanelResizeHandle } from './PanelResizeHandle';
import type { PanelResizeConfig } from './panelResize';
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
 * stays reachable whether the panel is open or not. On desktop the panel
 * edge carries a drag handle (`resize`) to widen/narrow the column; the
 * width persists via `useResizablePanel`. Mobile drawers are not resized.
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
            aria-label={open ? 'Hide settings' : 'Settings'}
            data-tip={open ? 'Hide settings' : 'Settings'}
            data-tip-pos="bottom-left"
            className="tf-tip tf-icon-btn shrink-0"
        >
            {open
                ? <PanelLeftClose aria-hidden="true" size={18} />
                : <Settings2 aria-hidden="true" size={18} />}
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
    /** Desktop drag-to-resize config; omit for a fixed-width panel. */
    resize?: PanelResizeConfig;
    children: ReactNode;
}

export function SettingsPanel({ id, open, onClose, label, className = '', resize, children }: SettingsPanelProps) {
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
                inert={!open}
                className={[
                    // Mobile drawer.
                    'fixed inset-y-0 left-0 z-50 flex w-[min(88vw,340px)] flex-col overflow-hidden shadow-[0_24px_60px_rgb(0_0_0/55%)] transition-[transform,visibility] duration-200',
                    open ? 'visible translate-x-0' : 'invisible -translate-x-full',
                    // Desktop sidebar column; hidden removes it from the grid.
                    'lg:relative lg:z-auto lg:h-full lg:min-h-0 lg:w-auto lg:min-w-0 lg:overflow-visible lg:translate-x-0 lg:shadow-none',
                    open ? 'lg:flex' : 'lg:hidden',
                    className,
                ].join(' ')}
            >
                <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
                    <p className="tf-eyebrow flex min-w-0 items-center gap-2">
                        <Settings2 aria-hidden="true" size={13} className="shrink-0" />
                        <span className="truncate">Settings</span>
                    </p>
                    <span className="flex shrink-0 items-center gap-1">
                    {resize && resize.width !== resize.defaultWidth && (
                        <button
                            type="button"
                            onClick={resize.onReset}
                            aria-label="Reset settings panel width"
                            data-tip="Reset panel width" data-tip-pos="bottom"
                            className="tf-tip tf-icon-btn !h-9 !w-9 max-lg:hidden"
                        >
                            <RotateCcw aria-hidden="true" size={15} />
                        </button>
                    )}
                    <button
                        ref={closeButtonRef}
                        type="button"
                        onClick={() => {
                            onClose();
                            document.getElementById(`${id}-toggle`)?.focus();
                        }}
                        aria-label="Hide settings panel"
                        data-tip="Hide settings" data-tip-pos="bottom"
                        className="tf-tip tf-icon-btn !h-9 !w-9"
                    >
                        <X aria-hidden="true" size={16} />
                    </button>
                    </span>
                </div>
                {/* Scroll only when the viewport is too short for the
                    accordion + actions, so nothing is ever clipped. */}
                <div className="tf-scroll flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 overflow-x-hidden overflow-y-auto pr-0.5">{children}</div>
                {resize && open && (
                    <PanelResizeHandle side="left" label="Resize settings panel" resize={resize} />
                )}
            </aside>
        </>
    );
}

/**
 * One collapsible settings group. Sections sharing a `name` form an
 * exclusive accordion (one open at a time), which keeps the whole sidebar
 * inside the viewport height — no internal scrolling.
 */
export function SettingsSection({
    icon: Icon,
    title,
    name,
    defaultOpen = false,
    children,
}: {
    icon: LucideIcon;
    title: string;
    name: string;
    defaultOpen?: boolean;
    children: ReactNode;
}) {
    return (
        <details name={name} open={defaultOpen} className="tf-acc shrink-0">
            <summary>
                <Icon aria-hidden="true" size={16} className="shrink-0 text-accent-lime" />
                <span className="min-w-0 truncate">{title}</span>
                <ChevronDown aria-hidden="true" size={15} className="tf-acc-chevron" />
            </summary>
            <div className="tf-acc-body">{children}</div>
        </details>
    );
}
