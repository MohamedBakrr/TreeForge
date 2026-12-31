import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphModel, GraphNodeId } from '../../../graphs/core/types';
import { createInitialPlaybackState } from '../../../graphs/playback/playback';
import { EditorTool, GraphEditorCanvas } from './GraphEditorCanvas';

const initialModel: GraphModel = {
    direction: 'undirected',
    nextOrder: 3,
    edges: [],
    nodes: [
        { id: 'a', label: 'A', order: 0, x: 100, y: 100 },
        { id: 'b', label: 'B', order: 1, x: 300, y: 100 },
        { id: 'c', label: 'C', order: 2, x: 700, y: 400 },
    ],
};

function Harness({ onMoveNodes }: { onMoveNodes?: (moves: Array<{ nodeId: GraphNodeId; x: number; y: number }>) => void }) {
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
        expect(screen.getByRole('button', { name: 'Node A' }).getAttribute('aria-pressed')).toBe('true');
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
        const nodeA = screen.getByRole('button', { name: 'Node A' });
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
        expect(screen.queryByRole('button', { name: 'Node A' })).toBeNull();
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
