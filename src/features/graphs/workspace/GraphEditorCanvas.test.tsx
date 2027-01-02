import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphModel, GraphNodeId } from '../../../graphs/core/types';
import { createInitialPlaybackState } from '../../../graphs/playback/playback';
import { EditorTool, GraphEditorCanvas } from './GraphEditorCanvas';

const initialModel: GraphModel = {
    direction: 'undirected',
    nextOrder: 3,
    edges: [{ id: 'ab', source: 'a', target: 'b', weight: 3 }],
    nodes: [
        { id: 'a', label: 'A', order: 0, x: 100, y: 100, heuristic: 2, gValue: 4 },
        { id: 'b', label: 'B', order: 1, x: 300, y: 100 },
        { id: 'c', label: 'C', order: 2, x: 700, y: 400 },
    ],
};

function Harness({ onMoveNodes, onSetEdgeWeight, onSetNodeValues, showHeuristics }: {
    onMoveNodes?: (moves: Array<{ nodeId: GraphNodeId; x: number; y: number }>) => void;
    onSetEdgeWeight?: (edgeId: string, weight: number) => void;
    onSetNodeValues?: (nodeId: GraphNodeId, values: { label: string; gValue: number | undefined; heuristic: number | undefined }) => string | null;
    showHeuristics?: boolean;
}) {
    const [model, setModel] = useState(initialModel);
    const [tool, setTool] = useState<EditorTool>('move');
    const [selectedNodeId, setSelectedNodeId] = useState<GraphNodeId | null>(null);
    const [selectedNodeIds, setSelectedNodeIds] = useState<Set<GraphNodeId>>(() => new Set());
    return (
        <div>
            <input aria-label="scratch" />
            <span data-testid="tool">{tool}</span>
            <GraphEditorCanvas
                model={model}
                tool={tool}
                startId={null}
                goalId={null}
                selectedNodeId={selectedNodeId}
                selectedNodeIds={selectedNodeIds}
                selectedEdgeId={null}
                connectFromId={null}
                state={createInitialPlaybackState()}
                onAddNode={() => undefined}
                onMoveNode={() => undefined}
                onMoveNodes={(moves) => {
                    onMoveNodes?.(moves);
                    setModel((current) => ({
                        ...current,
                        nodes: current.nodes.map((node) => {
                            const move = moves.find((candidate) => candidate.nodeId === node.id);
                            return move ? { ...node, x: move.x, y: move.y } : node;
                        }),
                    }));
                }}
                onNodeActivate={setSelectedNodeId}
                onEdgeActivate={() => undefined}
                onBackgroundActivate={() => {
                    setSelectedNodeId(null);
                    setSelectedNodeIds(new Set());
                }}
                onSelectionChange={(ids, primaryId) => {
                    setSelectedNodeIds(ids);
                    setSelectedNodeId(primaryId);
                }}
                onDeleteSelected={() => {
                    setModel((current) => ({
                        ...current,
                        nodes: current.nodes.filter((node) => !selectedNodeIds.has(node.id)),
                    }));
                    setSelectedNodeIds(new Set());
                    setSelectedNodeId(null);
                }}
                onToolChange={setTool}
                onSetEdgeWeight={onSetEdgeWeight}
                showHeuristics={showHeuristics}
                onSetNodeValues={onSetNodeValues}
            />
        </div>
    );
}

describe('GraphEditorCanvas selection + camera', () => {
    beforeEach(() => {
        // jsdom has no layout; pretend the stage is exactly the editor size.
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
            x: 0, y: 0, left: 0, top: 0, right: 900, bottom: 560, width: 900, height: 560,
            toJSON: () => ({}),
        } as DOMRect);
    });

    const marqueeSelectAB = (container: HTMLElement) => {
        const svg = container.querySelector('svg')!;
        const background = svg.querySelector('rect')!;
        fireEvent.pointerDown(background, { button: 0, pointerId: 1, clientX: 50, clientY: 50 });
        fireEvent.pointerMove(svg, { pointerId: 1, clientX: 350, clientY: 200 });
        fireEvent.pointerUp(svg, { pointerId: 1, clientX: 350, clientY: 200 });
        return svg;
    };

    it('marquee drag selects the nodes inside the band and shows the selection bar', () => {
        const { container } = render(<Harness />);
        marqueeSelectAB(container);
        expect(screen.getByText('2 selected')).toBeTruthy();
        expect(screen.getByRole('button', { name: /Node A/ }).getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByRole('button', { name: 'Node B' }).getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByRole('button', { name: 'Node C' }).getAttribute('aria-pressed')).toBe('false');
    });

    it('Shift+click toggles a node in and out of the selection', () => {
        const { container } = render(<Harness />);
        const svg = marqueeSelectAB(container);
        const nodeC = screen.getByRole('button', { name: 'Node C' });
        fireEvent.pointerDown(nodeC, { button: 0, pointerId: 2, shiftKey: true, clientX: 685, clientY: 393 });
        fireEvent.pointerUp(svg, { pointerId: 2, clientX: 685, clientY: 393 });
        expect(screen.getByText('3 selected')).toBeTruthy();

        fireEvent.pointerDown(nodeC, { button: 0, pointerId: 3, shiftKey: true, clientX: 685, clientY: 393 });
        fireEvent.pointerUp(svg, { pointerId: 3, clientX: 685, clientY: 393 });
        expect(screen.getByText('2 selected')).toBeTruthy();
    });

    it('Esc and empty click clear the selection', () => {
        const { container } = render(<Harness />);
        const svg = marqueeSelectAB(container);
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByText('2 selected')).toBeNull();

        marqueeSelectAB(container);
        expect(screen.getByText('2 selected')).toBeTruthy();
        const background = svg.querySelector('rect')!;
        fireEvent.pointerDown(background, { button: 0, pointerId: 4, clientX: 450, clientY: 500 });
        fireEvent.pointerUp(svg, { pointerId: 4, clientX: 450, clientY: 500 });
        expect(screen.queryByText('2 selected')).toBeNull();
    });

    it('dragging a selected node moves the whole group', () => {
        const onMoveNodes = vi.fn();
        const { container } = render(<Harness onMoveNodes={onMoveNodes} />);
        const svg = marqueeSelectAB(container);
        const nodeA = screen.getByRole('button', { name: /Node A/ });
        fireEvent.pointerDown(nodeA, { button: 0, pointerId: 5, clientX: 120, clientY: 110 });
        fireEvent.pointerMove(svg, { pointerId: 5, clientX: 167, clientY: 110 });
        fireEvent.pointerUp(svg, { pointerId: 5, clientX: 167, clientY: 110 });
        const moves = onMoveNodes.mock.calls[onMoveNodes.mock.calls.length - 1]?.[0] as Array<{ nodeId: string; x: number; y: number }>;
        expect(moves.map((move) => move.nodeId).sort()).toEqual(['a', 'b']);
        // ~47 screen px at the fitted zoom is ~50 world units for both.
        expect(moves.find((move) => move.nodeId === 'a')?.x).toBeGreaterThan(140);
        expect(moves.find((move) => move.nodeId === 'b')?.x).toBeGreaterThan(340);
    });

    it('bulk delete from the selection bar removes the selected nodes', () => {
        const { container } = render(<Harness />);
        marqueeSelectAB(container);
        fireEvent.click(screen.getByRole('button', { name: 'Delete selected nodes' }));
        expect(screen.queryByRole('button', { name: /Node A/ })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Node B' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Node C' })).toBeTruthy();
    });

    it('V/H switch tools, but not while typing in an input', () => {
        render(<Harness />);
        fireEvent.keyDown(window, { key: 'h' });
        expect(screen.getByTestId('tool').textContent).toBe('pan');
        fireEvent.keyDown(window, { key: 'v' });
        expect(screen.getByTestId('tool').textContent).toBe('move');
        fireEvent.keyDown(screen.getByLabelText('scratch'), { key: 'h' });
        expect(screen.getByTestId('tool').textContent).toBe('move');
    });

    it('wheel zooms the viewBox around the cursor and dots are painted', () => {
        const { container } = render(<Harness />);
        const svg = container.querySelector('svg')!;
        const before = svg.getAttribute('viewBox');
        fireEvent.wheel(svg, { deltaY: -240, clientX: 450, clientY: 280 });
        const after = svg.getAttribute('viewBox');
        expect(after).not.toBe(before);
        expect(Number(after?.split(' ')[2])).toBeLessThan(Number(before?.split(' ')[2]));
        expect(container.querySelector('[data-canvas-dots="true"]')).toBeTruthy();
    });
});

describe('GraphEditorCanvas value popover', () => {
    beforeEach(() => {
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
            x: 0, y: 0, left: 0, top: 0, right: 900, bottom: 560, width: 900, height: 560,
            toJSON: () => ({}),
        } as DOMRect);
    });

    const openEdgeEditor = (container: HTMLElement) => {
        const label = Array.from(container.querySelectorAll('text'))
            .find((node) => node.textContent?.includes('3'));
        fireEvent.click(label!);
        return screen.getByTestId('value-popover');
    };

    it('opens a compact popover from the weight label, value focused and selected', () => {
        const { container } = render(<Harness />);
        const popover = openEdgeEditor(container);
        expect(popover.textContent).toContain('Weight · A — B');
        const input = screen.getByLabelText('Weight of edge A and B') as HTMLInputElement;
        expect(input.value).toBe('3');
        expect(document.activeElement).toBe(input);
        expect(input.selectionStart).toBe(0);
        expect(input.selectionEnd).toBe(1);
        expect(screen.getByRole('button', { name: /Save/ })).toBeTruthy();
        expect(screen.getByRole('button', { name: /Cancel/ })).toBeTruthy();
    });

    it('Enter saves the new weight and closes; Esc cancels without saving', () => {
        const onSetEdgeWeight = vi.fn();
        const { container } = render(<Harness onSetEdgeWeight={onSetEdgeWeight} />);
        openEdgeEditor(container);
        const input = screen.getByLabelText('Weight of edge A and B');
        fireEvent.change(input, { target: { value: '4.5' } });
        fireEvent.submit(screen.getByTestId('value-popover'));
        expect(onSetEdgeWeight).toHaveBeenCalledWith('ab', 4.5);
        expect(screen.queryByTestId('value-popover')).toBeNull();

        openEdgeEditor(container);
        fireEvent.change(screen.getByLabelText('Weight of edge A and B'), { target: { value: '9' } });
        fireEvent.keyDown(screen.getByTestId('value-popover'), { key: 'Escape' });
        expect(screen.queryByTestId('value-popover')).toBeNull();
        expect(onSetEdgeWeight).toHaveBeenCalledTimes(1);
    });

    it('shows entered g(n) + h(n) under the node, plus f in A* mode', () => {
        const { container, rerender } = render(<Harness />);
        const metricText = () => Array.from(container.querySelectorAll('text'))
            .map((node) => node.textContent).find((text) => text?.includes('g='));
        expect(metricText()).toBe('g=4 h=2');
        rerender(<Harness showHeuristics />);
        expect(metricText()).toBe('g=4 h=2 f=6');
    });

    it('double-click edits g(n) and h(n) together; empty clears', () => {
        const onSetNodeValues = vi.fn();
        render(<Harness onSetNodeValues={onSetNodeValues} />);
        fireEvent.doubleClick(screen.getByRole('button', { name: /Node A/ }));
        const popover = screen.getByTestId('value-popover');
        expect(popover.textContent).toContain('Node A · name / g(n) / h(n)');
        const gInput = screen.getByLabelText('g(n) of node A') as HTMLInputElement;
        const hInput = screen.getByLabelText('Heuristic h(n) of node A for A*') as HTMLInputElement;
        expect(gInput.value).toBe('4');
        expect(hInput.value).toBe('2');
        expect(document.activeElement).toBe(screen.getByLabelText('Name of node A'));

        fireEvent.change(gInput, { target: { value: '5.5' } });
        fireEvent.change(hInput, { target: { value: '' } });
        fireEvent.submit(popover);
        expect(onSetNodeValues).toHaveBeenCalledWith('a', { label: 'A', gValue: 5.5, heuristic: undefined });
        expect(screen.queryByTestId('value-popover')).toBeNull();
    });

    it('clicking outside cancels; an invalid g(n) shows a small error and stays open', () => {
        const onSetNodeValues = vi.fn();
        render(<Harness onSetNodeValues={onSetNodeValues} />);
        fireEvent.doubleClick(screen.getByRole('button', { name: /Node A/ }));
        const popover = screen.getByTestId('value-popover');
        fireEvent.change(screen.getByLabelText('g(n) of node A'), { target: { value: '-2' } });
        fireEvent.submit(popover);
        expect(screen.getByRole('alert').textContent).toContain('g(n) must be non-negative');
        expect(screen.getByTestId('value-popover')).toBeTruthy();
        expect(onSetNodeValues).not.toHaveBeenCalled();

        fireEvent.pointerDown(document.body);
        expect(screen.queryByTestId('value-popover')).toBeNull();
        expect(onSetNodeValues).not.toHaveBeenCalled();
    });
});
