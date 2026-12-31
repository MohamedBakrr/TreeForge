import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { PanelResizeHandle } from './PanelResizeHandle';
import {
    OUTPUT_PANEL_WIDTH,
    SETTINGS_PANEL_WIDTH,
    clampPanelWidth,
    useResizablePanel,
    workspaceGridStyle,
} from './panelResize';

/**
 * Contract for resizable workspace panels: drag from the edge, keyboard
 * resizing on the separator, min/max clamps, localStorage persistence,
 * and double-click / Enter reset to the default width.
 */

function Harness({ side }: { side: 'left' | 'right' }) {
    const panel = useResizablePanel(
        side === 'left' ? SETTINGS_PANEL_WIDTH : OUTPUT_PANEL_WIDTH,
    );
    return (
        <div>
            <span data-testid="width">{panel.width}</span>
            <PanelResizeHandle
                side={side}
                label={side === 'left' ? 'Resize settings panel' : 'Resize output panel'}
                resize={panel.resize}
            />
        </div>
    );
}

beforeEach(() => {
    window.localStorage.clear();
});

describe('useResizablePanel + PanelResizeHandle', () => {
    it('starts at the default width and drags the left panel wider', () => {
        render(<Harness side="left" />);
        const handle = screen.getByRole('separator', { name: 'Resize settings panel' });
        expect(screen.getByTestId('width').textContent).toBe('300');
        expect(handle.getAttribute('aria-valuenow')).toBe('300');
        expect(handle.getAttribute('aria-valuemin')).toBe('240');
        expect(handle.getAttribute('aria-valuemax')).toBe('480');

        fireEvent.pointerDown(handle, { button: 0, clientX: 300, pointerId: 1 });
        fireEvent.pointerMove(handle, { clientX: 380, pointerId: 1 });
        fireEvent.pointerUp(handle, { clientX: 380, pointerId: 1 });

        expect(screen.getByTestId('width').textContent).toBe('380');
        expect(window.localStorage.getItem(SETTINGS_PANEL_WIDTH.storageKey)).toBe('380');
    });

    it('drags the right panel wider by moving its edge left, clamped to max', () => {
        render(<Harness side="right" />);
        const handle = screen.getByRole('separator', { name: 'Resize output panel' });

        fireEvent.pointerDown(handle, { button: 0, clientX: 900, pointerId: 2 });
        fireEvent.pointerMove(handle, { clientX: 100, pointerId: 2 });
        fireEvent.pointerUp(handle, { clientX: 100, pointerId: 2 });

        expect(screen.getByTestId('width').textContent).toBe('560');
        expect(window.localStorage.getItem(OUTPUT_PANEL_WIDTH.storageKey)).toBe('560');
    });

    it('restores the stored width, clamped into range', () => {
        window.localStorage.setItem(SETTINGS_PANEL_WIDTH.storageKey, '9999');
        render(<Harness side="left" />);
        expect(screen.getByTestId('width').textContent).toBe('480');
    });

    it('resizes from the keyboard and resets on Enter / double-click', () => {
        render(<Harness side="left" />);
        const handle = screen.getByRole('separator', { name: 'Resize settings panel' });

        fireEvent.keyDown(handle, { key: 'ArrowRight' });
        expect(screen.getByTestId('width').textContent).toBe('316');
        fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true });
        expect(screen.getByTestId('width').textContent).toBe('268');
        fireEvent.keyDown(handle, { key: 'End' });
        expect(screen.getByTestId('width').textContent).toBe('480');
        fireEvent.keyDown(handle, { key: 'Home' });
        expect(screen.getByTestId('width').textContent).toBe('240');

        fireEvent.keyDown(handle, { key: 'Enter' });
        expect(screen.getByTestId('width').textContent).toBe('300');
        expect(window.localStorage.getItem(SETTINGS_PANEL_WIDTH.storageKey)).toBe('300');

        fireEvent.keyDown(handle, { key: 'ArrowRight' });
        fireEvent.doubleClick(handle);
        expect(screen.getByTestId('width').textContent).toBe('300');
    });

    it('mirrors arrow keys on the right panel', () => {
        render(<Harness side="right" />);
        const handle = screen.getByRole('separator', { name: 'Resize output panel' });

        fireEvent.keyDown(handle, { key: 'ArrowLeft' });
        expect(screen.getByTestId('width').textContent).toBe('356');
        fireEvent.keyDown(handle, { key: 'ArrowRight' });
        expect(screen.getByTestId('width').textContent).toBe('340');
    });

    it('exposes widths to the grid as CSS variables', () => {
        const style = workspaceGridStyle(320, 400) as Record<string, string>;
        expect(style['--tf-settings-panel-width']).toBe('320px');
        expect(style['--tf-output-panel-width']).toBe('400px');
        expect(clampPanelWidth(Number.NaN, 240, 480)).toBe(240);
    });
});
