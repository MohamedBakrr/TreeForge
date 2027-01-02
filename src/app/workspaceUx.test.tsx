import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useModelHistory, useWorkspaceShortcuts } from './workspaceHooks';

function HistoryHarness() {
    const [value, setValue] = useState(0);
    const history = useModelHistory(value, setValue);
    return (
        <div>
            <span data-testid="value">{value}</span>
            <button type="button" onClick={() => setValue((current) => current + 1)}>inc</button>
            <button type="button" onClick={history.undo} disabled={!history.canUndo}>undo</button>
            <button type="button" onClick={history.redo} disabled={!history.canRedo}>redo</button>
        </div>
    );
}

describe('useModelHistory', () => {
    it('undoes and redoes edits, clearing redo on a new edit', () => {
        vi.useFakeTimers();
        try {
            render(<HistoryHarness />);
            const value = () => screen.getByTestId('value').textContent;
            // Edits spaced beyond the burst window are separate steps.
            fireEvent.click(screen.getByText('inc'));
            act(() => { vi.advanceTimersByTime(800); });
            fireEvent.click(screen.getByText('inc'));
            expect(value()).toBe('2');

            fireEvent.click(screen.getByText('undo'));
            expect(value()).toBe('1');
            fireEvent.click(screen.getByText('undo'));
            expect(value()).toBe('0');
            expect((screen.getByText('undo') as HTMLButtonElement).disabled).toBe(true);

            fireEvent.click(screen.getByText('redo'));
            expect(value()).toBe('1');

            act(() => { vi.advanceTimersByTime(800); });
            fireEvent.click(screen.getByText('inc'));
            expect(value()).toBe('2');
            expect((screen.getByText('redo') as HTMLButtonElement).disabled).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });

    it('collapses a rapid burst (drag/typing) into one undo step', () => {
        render(<HistoryHarness />);
        fireEvent.click(screen.getByText('inc'));
        fireEvent.click(screen.getByText('inc'));
        fireEvent.click(screen.getByText('inc'));
        expect(screen.getByTestId('value').textContent).toBe('3');
        fireEvent.click(screen.getByText('undo'));
        expect(screen.getByTestId('value').textContent).toBe('0');
        fireEvent.click(screen.getByText('redo'));
        expect(screen.getByTestId('value').textContent).toBe('3');
    });
});

describe('useWorkspaceShortcuts', () => {
    function ShortcutsHarness({ handlers }: { handlers: Parameters<typeof useWorkspaceShortcuts>[0] }) {
        useWorkspaceShortcuts(handlers);
        return <input aria-label="field" />;
    }

    it('fires mod shortcuts and help, but never while typing', () => {
        const handlers = {
            onUndo: vi.fn(),
            onRedo: vi.fn(),
            onCopy: vi.fn(),
            onPaste: vi.fn(),
            onDuplicate: vi.fn(),
            onSelectAll: vi.fn(),
            onRename: vi.fn(),
            onToggleHelp: vi.fn(),
        };
        render(<ShortcutsHarness handlers={handlers} />);

        fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
        fireEvent.keyDown(window, { key: 'Z', ctrlKey: true, shiftKey: true });
        fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
        fireEvent.keyDown(window, { key: 'c', metaKey: true });
        fireEvent.keyDown(window, { key: 'v', ctrlKey: true });
        fireEvent.keyDown(window, { key: 'd', ctrlKey: true });
        fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
        fireEvent.keyDown(window, { key: 'F2' });
        fireEvent.keyDown(window, { key: '?' });
        expect(handlers.onUndo).toHaveBeenCalledTimes(1);
        expect(handlers.onRedo).toHaveBeenCalledTimes(2);
        expect(handlers.onCopy).toHaveBeenCalledTimes(1);
        expect(handlers.onPaste).toHaveBeenCalledTimes(1);
        expect(handlers.onDuplicate).toHaveBeenCalledTimes(1);
        expect(handlers.onSelectAll).toHaveBeenCalledTimes(1);
        expect(handlers.onRename).toHaveBeenCalledTimes(1);
        expect(handlers.onToggleHelp).toHaveBeenCalledTimes(1);

        // Inside a text field the native behaviour wins.
        const input = screen.getByLabelText('field');
        fireEvent.keyDown(input, { key: 'z', ctrlKey: true });
        fireEvent.keyDown(input, { key: 'c', ctrlKey: true });
        fireEvent.keyDown(input, { key: '?' });
        expect(handlers.onUndo).toHaveBeenCalledTimes(1);
        expect(handlers.onCopy).toHaveBeenCalledTimes(1);
        expect(handlers.onToggleHelp).toHaveBeenCalledTimes(1);
    });
});
