import { describe, expect, it } from 'vitest';
import {
    applyMarqueeSelection,
    boundsOfNodes,
    centerTransform,
    clampGroupDelta,
    clampZoom,
    dotGrid,
    fitTransform,
    isDragDistance,
    nodeIdsInRect,
    normalizeRect,
    pruneSelection,
    rectContainsPoint,
    screenToWorld,
    toggleSelection,
    worldToScreen,
    zoomAtPoint,
} from './selectionGeometry';

const nodes = [
    { id: 'a', x: 10, y: 10, radiusX: 20, radiusY: 20 },
    { id: 'b', x: 100, y: 50, radiusX: 20, radiusY: 20 },
    { id: 'c', x: 200, y: 200, radiusX: 20, radiusY: 20 },
];

describe('normalizeRect / rectContainsPoint', () => {
    it('normalizes any drag direction', () => {
        expect(normalizeRect({ x: 50, y: 80 }, { x: 10, y: 20 })).toEqual({
            x: 10, y: 20, width: 40, height: 60,
        });
        expect(normalizeRect({ x: 10, y: 20 }, { x: 50, y: 80 })).toEqual({
            x: 10, y: 20, width: 40, height: 60,
        });
    });

    it('contains points on the edge', () => {
        const rect = { x: 0, y: 0, width: 100, height: 50 };
        expect(rectContainsPoint(rect, { x: 100, y: 50 })).toBe(true);
        expect(rectContainsPoint(rect, { x: 101, y: 50 })).toBe(false);
    });
});

describe('nodeIdsInRect', () => {
    it('center mode requires the centre inside the marquee', () => {
        const rect = normalizeRect({ x: 0, y: 0 }, { x: 150, y: 80 });
        expect(nodeIdsInRect(nodes, rect)).toEqual(['a', 'b']);
    });

    it('intersect mode also catches nodes the band only touches', () => {
        // Band starts just right of a's centre but overlaps its radius.
        const rect = { x: 25, y: 0, width: 10, height: 30 };
        expect(nodeIdsInRect(nodes, rect)).toEqual([]);
        expect(nodeIdsInRect(nodes, rect, 'intersect')).toEqual(['a']);
    });

    it('empty marquee selects nothing', () => {
        expect(nodeIdsInRect(nodes, { x: 500, y: 500, width: 10, height: 10 })).toEqual([]);
    });
});

describe('selection set helpers', () => {
    it('toggleSelection adds then removes (Shift+click)', () => {
        const once = toggleSelection(new Set(['a']), 'b');
        expect([...once].sort()).toEqual(['a', 'b']);
        expect([...toggleSelection(once, 'a')]).toEqual(['b']);
    });

    it('marquee replaces by default and unions with Shift', () => {
        const base = new Set(['c']);
        expect([...applyMarqueeSelection(base, ['a', 'b'], false)].sort()).toEqual(['a', 'b']);
        expect([...applyMarqueeSelection(base, ['a', 'b'], true)].sort()).toEqual(['a', 'b', 'c']);
        expect([...applyMarqueeSelection(base, [], true)]).toEqual(['c']);
    });

    it('pruneSelection drops deleted ids', () => {
        expect([...pruneSelection(new Set(['a', 'gone']), new Set(['a', 'b']))]).toEqual(['a']);
    });

    it('isDragDistance separates clicks from drags', () => {
        expect(isDragDistance({ x: 0, y: 0 }, { x: 2, y: 2 })).toBe(false);
        expect(isDragDistance({ x: 0, y: 0 }, { x: 10, y: 0 })).toBe(true);
    });
});

describe('viewport transform', () => {
    const transform = { zoom: 2, panX: 30, panY: -10 };

    it('screen/world round-trips', () => {
        const world = { x: 120, y: 45 };
        expect(screenToWorld(worldToScreen(world, transform), transform)).toEqual(world);
    });

    it('zoomAtPoint pins the world point under the cursor', () => {
        const anchor = { x: 300, y: 200 };
        const before = screenToWorld(anchor, transform);
        const zoomed = zoomAtPoint(transform, anchor, 0.5);
        expect(zoomed.zoom).toBe(0.5);
        const after = screenToWorld(anchor, zoomed);
        expect(after.x).toBeCloseTo(before.x);
        expect(after.y).toBeCloseTo(before.y);
    });

    it('clamps zoom to the supported range', () => {
        expect(clampZoom(100)).toBe(3);
        expect(clampZoom(0.001)).toBe(0.1);
        expect(zoomAtPoint(transform, { x: 0, y: 0 }, 100).zoom).toBe(3);
    });

    it('fitTransform centres bounds inside the stage', () => {
        const fit = fitTransform({ x: 0, y: 0, width: 900, height: 560 }, { width: 900, height: 560 }, 0, 10);
        expect(fit.zoom).toBeCloseTo(1);
        expect(fit.panX).toBeCloseTo(0);
        expect(fit.panY).toBeCloseTo(0);

        const small = fitTransform({ x: 100, y: 100, width: 200, height: 100 }, { width: 800, height: 600 });
        const centre = worldToScreen({ x: 200, y: 150 }, small);
        expect(centre.x).toBeCloseTo(400);
        expect(centre.y).toBeCloseTo(300);
    });

    it('centerTransform keeps zoom and centres bounds', () => {
        const centred = centerTransform(transform, { x: 0, y: 0, width: 100, height: 100 }, { width: 800, height: 600 });
        expect(centred.zoom).toBe(2);
        expect(worldToScreen({ x: 50, y: 50 }, centred)).toEqual({ x: 400, y: 300 });
    });
});

describe('dotGrid', () => {
    it('spacing follows zoom and offsets track pan modulo spacing', () => {
        const grid = dotGrid({ zoom: 1, panX: 30, panY: -5 });
        expect(grid.spacing).toBe(24);
        expect(grid.offsetX).toBe(6);
        expect(grid.offsetY).toBe(19);
    });

    it('folds spacing by powers of two at zoom extremes', () => {
        expect(dotGrid({ zoom: 0.1, panX: 0, panY: 0 }).spacing).toBeGreaterThanOrEqual(12);
        expect(dotGrid({ zoom: 3, panX: 0, panY: 0 }).spacing).toBeLessThanOrEqual(48);
    });

    it('dots fade away from zoom 1 but never vanish', () => {
        const atOne = dotGrid({ zoom: 1, panX: 0, panY: 0 }).opacity;
        const far = dotGrid({ zoom: 0.1, panX: 0, panY: 0 }).opacity;
        expect(atOne).toBe(1);
        expect(far).toBeLessThan(atOne);
        expect(far).toBeGreaterThan(0);
    });
});

describe('bounds and group moves', () => {
    it('boundsOfNodes covers centres plus margin', () => {
        expect(boundsOfNodes(nodes, 10)).toEqual({ x: 0, y: 0, width: 210, height: 210 });
        expect(boundsOfNodes([], 10)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    });

    it('clampGroupDelta stops the whole group at the wall', () => {
        const positions = [{ x: 50, y: 50 }, { x: 150, y: 50 }];
        const bounds = { x: 0, y: 0, width: 200, height: 200 };
        // Rightmost node may move at most 200-30-150 = 20 with inset 30.
        expect(clampGroupDelta(positions, { x: 100, y: -100 }, bounds, 30)).toEqual({ x: 20, y: -20 });
        expect(clampGroupDelta(positions, { x: 5, y: 5 }, bounds, 30)).toEqual({ x: 5, y: 5 });
    });
});
