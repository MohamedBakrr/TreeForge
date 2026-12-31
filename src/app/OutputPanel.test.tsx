import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OutputPanel, OutputPanelToggle, TraceList } from './OutputPanel';

/**
 * Contract for the shared right output sidebar: toggle/panel wiring, the
 * closed panel leaving the accessibility tree, and the trace list keeping
 * the current step scrolled into view (instantly under reduced motion).
 */

function Harness() {
    const [open, setOpen] = useState(false);
    return (
        <div>
            <OutputPanelToggle
                open={open}
                onToggle={() => setOpen((value) => !value)}
                panelId="test-output"
                hasRun
            />
            <OutputPanel
                id="test-output"
                open={open}
                onClose={() => setOpen(false)}
                label="Test output and trace"
                meta="2 / 3"
            >
                <p>Panel body</p>
            </OutputPanel>
        </div>
    );
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('OutputPanel', () => {
    it('starts closed out of the accessibility tree and toggles open and shut', () => {
        render(<Harness />);

        const toggle = screen.getByRole('button', { name: 'Output' });
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
        expect(toggle.getAttribute('aria-controls')).toBe('test-output');
        expect(screen.queryByRole('complementary', { name: 'Test output and trace' })).toBeNull();

        fireEvent.click(toggle);
        expect(screen.getByRole('button', { name: 'Hide output' }).getAttribute('aria-expanded'))
            .toBe('true');
        expect(screen.getByRole('complementary', { name: 'Test output and trace' })).toBeTruthy();
        expect(screen.getByText('2 / 3')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Hide output panel' }));
        expect(screen.queryByRole('complementary', { name: 'Test output and trace' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Output' })).toBeTruthy();
    });

    it('highlights the current trace step and scrolls it into view', () => {
        const scrollIntoView = vi.fn();
        Element.prototype.scrollIntoView = scrollIntoView;
        const items = [
            { type: 'visit', message: 'Visit A' },
            { type: 'visit', message: 'Visit B' },
            { type: 'end', message: 'Done' },
        ];

        const { container, rerender } = render(
            <TraceList items={items} currentIndex={0} label="Event trace" />,
        );
        expect(container.querySelector('li[aria-current="step"]')?.textContent).toContain('Visit A');
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' });

        scrollIntoView.mockClear();
        rerender(<TraceList items={items} currentIndex={1} label="Event trace" />);
        expect(container.querySelector('li[aria-current="step"]')?.textContent).toContain('Visit B');
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' });
    });

    it('jumps instantly instead of smooth-scrolling under reduced motion', () => {
        const scrollIntoView = vi.fn();
        Element.prototype.scrollIntoView = scrollIntoView;
        vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));

        render(
            <TraceList
                items={[{ type: 'visit', message: 'Visit A' }]}
                currentIndex={0}
                label="Event trace"
            />,
        );
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' });
        vi.unstubAllGlobals();
    });

    it('shows the empty state before any run', () => {
        render(<TraceList items={[]} currentIndex={-1} label="Event trace" />);
        expect(screen.getByText('No run yet.')).toBeTruthy();
        expect(screen.queryByRole('list', { name: 'Event trace' })).toBeNull();
    });
});
