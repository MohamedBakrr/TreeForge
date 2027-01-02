import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { WorkspaceNavIcons, type WorkspaceId } from './WorkspaceNavIcons';

/**
 * Every editor header links to all four workspaces (so the CSP workspace is
 * one icon away from any editor), with the current one marked active.
 */

const EXPECTED: Array<[string, string]> = [
    ['Tree workspace', '/workspace/bst'],
    ['My own tree', '/workspace/custom'],
    ['Graph workspace', '/workspace/graphs'],
    ['CSP workspace', '/workspace/csp'],
];

describe.each<WorkspaceId>(['bst', 'custom', 'graphs', 'csp'])('WorkspaceNavIcons in %s', (current) => {
    it('links to every workspace and marks the current one active', () => {
        render(
            <MemoryRouter>
                <WorkspaceNavIcons current={current} />
            </MemoryRouter>,
        );
        for (const [label, href] of EXPECTED) {
            const link = screen.getByRole('link', { name: label });
            expect(link.getAttribute('href')).toBe(href);
            expect(link.getAttribute('data-tip')).toBe(label);
        }
        const active = document.querySelector('a[aria-current="page"]');
        expect(active?.getAttribute('href')).toBe(`/workspace/${current}`);
        expect(active?.className).toContain('tf-icon-btn-active');
    });
});
