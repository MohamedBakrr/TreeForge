import { describe, expect, it } from 'vitest';
import { router } from './router';

/**
 * Route table contract: the graph lesson route and the graph workspace route
 * are registered alongside the tree routes (React Router ranks the static
 * "segments" above the dynamic tree params, so /workspace/graphs lands on the
 * graph workspace rather than a tree page).
 */
describe('router', () => {
    it('registers the graph lesson and graph workspace routes', () => {
        const paths = router.routes.map((route) => route.path);

        expect(paths).toContain('/learn/graphs/:algoId');
        expect(paths).toContain('/workspace/graphs');
        expect(paths).toContain('/learn/csp');
        expect(paths).toContain('/workspace/csp');
        expect(paths).toContain('/workspace/custom');
        expect(paths).toContain('/learn');
        expect(paths).toContain('/learn/:treeType');
        expect(paths).toContain('/workspace/:treeType');
        expect(paths).toContain('*');
    });
});
