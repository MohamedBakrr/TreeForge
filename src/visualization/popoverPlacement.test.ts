import { describe, expect, it } from 'vitest';
import { placePopover } from './popoverPlacement';

const container = { width: 1100, height: 700 };
const popover = { width: 192, height: 128 };

describe('placePopover', () => {
    it('centres above the anchor without covering it', () => {
        const placed = placePopover({ anchor: { x: 550, y: 400 }, clearance: 28, container, popover });
        expect(placed.side).toBe('above');
        expect(placed.left).toBe(550 - 96);
        // Bottom edge sits clearance + gap above the anchor.
        expect(placed.top + popover.height).toBe(400 - 28 - 12);
    });

    it('flips below near the top edge', () => {
        const placed = placePopover({ anchor: { x: 550, y: 60 }, clearance: 28, container, popover });
        expect(placed.side).toBe('below');
        expect(placed.top).toBe(60 + 28 + 12);
    });

    it('clamps inside the right and left edges instead of spilling out', () => {
        const right = placePopover({ anchor: { x: 1080, y: 400 }, clearance: 12, container, popover });
        expect(right.left + right.width).toBe(container.width - 8);
        const left = placePopover({ anchor: { x: 20, y: 400 }, clearance: 12, container, popover });
        expect(left.left).toBe(8);
    });

    it('docks centred near the bottom on small screens, clear of the corners', () => {
        const small = { width: 390, height: 640 };
        const placed = placePopover({ anchor: { x: 330, y: 200 }, clearance: 28, container: small, popover });
        expect(placed.side).toBe('bottom');
        expect(placed.left).toBe((390 - 192) / 2);
        expect(placed.top + popover.height).toBe(640 - 72);
    });

    it('never leaves a short container, even when neither side fits', () => {
        const short = { width: 900, height: 180 };
        const placed = placePopover({ anchor: { x: 450, y: 90 }, clearance: 28, container: short, popover });
        expect(placed.top).toBeGreaterThanOrEqual(8);
        expect(placed.top + popover.height).toBeLessThanOrEqual(short.height - 8);
    });

    it('shrinks to fit a container narrower than the popover', () => {
        const tiny = { width: 160, height: 400 };
        const placed = placePopover({ anchor: { x: 80, y: 200 }, clearance: 12, container: tiny, popover });
        expect(placed.width).toBe(160 - 16);
        expect(placed.left).toBe(8);
    });
});
