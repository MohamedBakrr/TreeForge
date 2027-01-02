import { ArrowRight } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { RepositoryLink } from './RepositoryLink';

/**
 * Shared site chrome: one sticky header and one footer for every page, so the
 * journey (learn → build trees → build graphs) reads the same everywhere.
 */

const NAV_ITEMS = [
    { to: '/learn', label: 'Learn' },
    { to: '/workspace/bst', label: 'Tree workspace' },
    { to: '/workspace/custom', label: 'My own tree' },
    { to: '/workspace/graphs', label: 'Graph workspace' },
    { to: '/workspace/csp', label: 'CSP workspace' },
] as const;

export function SiteHeader() {
    return (
        <header className="sticky top-0 z-40 border-b border-border-main/70 bg-main-bg/85 backdrop-blur-md">
            <div className="mx-auto flex h-[68px] max-w-[1360px] items-center justify-between gap-3 px-[var(--page-gutter)]">
                <Link to="/" aria-label="TreeForge home" className="flex shrink-0 items-center gap-3">
                    <img src="/treeforge.svg" alt="" className="h-9 w-9" />
                    <span className="hidden font-display text-sm font-bold tracking-[0.18em] text-text-primary min-[420px]:inline">
                        TREE<span className="text-accent-lime">FORGE</span>
                    </span>
                </Link>

                <nav aria-label="Main navigation" className="flex items-center gap-1 sm:gap-2">
                    {NAV_ITEMS.map((item) => (
                        <NavLink
                            key={item.to}
                            to={item.to}
                            className={`tf-nav-link ${item.to === '/learn' ? '' : 'hidden md:inline-block'}`}
                            end={item.to === '/learn'}
                        >
                            {item.label}
                        </NavLink>
                    ))}
                    <RepositoryLink />
                    <Link
                        to="/workspace/graphs"
                        className="tf-button tf-button-primary min-h-10 shrink-0 whitespace-nowrap px-3 sm:px-4 md:hidden"
                    >
                        Build <ArrowRight aria-hidden="true" size={15} />
                    </Link>
                </nav>
            </div>
        </header>
    );
}

export function SiteFooter() {
    return (
        <footer className="border-t border-border-main">
            <div className="mx-auto grid max-w-[1360px] gap-8 px-[var(--page-gutter)] py-10 sm:grid-cols-[1.2fr_1fr_1fr]">
                <div>
                    <p className="font-display text-sm font-bold tracking-[0.18em]">
                        TREE<span className="text-accent-lime">FORGE</span>
                    </p>
                    <p className="mt-3 max-w-xs text-sm leading-6 text-text-muted">
                        A hands-on visual lab for trees, graph search, game trees, and CSPs. Build the structure,
                        run the algorithm, watch every decision.
                    </p>
                </div>
                <nav aria-label="Learn" className="text-sm">
                    <p className="tf-eyebrow">Learn</p>
                    <div className="mt-3 space-y-2 text-text-secondary">
                        <p><Link className="transition-colors hover:text-accent-lime" to="/learn">Learning guide</Link></p>
                        <p><Link className="transition-colors hover:text-accent-lime" to="/learn/bst">Binary search trees</Link></p>
                        <p><Link className="transition-colors hover:text-accent-lime" to="/learn/graphs/dijkstra">Dijkstra</Link></p>
                        <p><Link className="transition-colors hover:text-accent-lime" to="/learn/graphs/astar">A* search</Link></p>
                        <p><Link className="transition-colors hover:text-accent-lime" to="/learn/csp">Constraint satisfaction</Link></p>
                    </div>
                </nav>
                <nav aria-label="Workspaces" className="text-sm">
                    <p className="tf-eyebrow">Build</p>
                    <div className="mt-3 space-y-2 text-text-secondary">
                        <p><Link className="transition-colors hover:text-accent-lime" to="/workspace/bst">BST workspace</Link></p>
                        <p><Link className="transition-colors hover:text-accent-lime" to="/workspace/avl">AVL workspace</Link></p>
                        <p><Link className="transition-colors hover:text-accent-lime" to="/workspace/custom">Build your own tree</Link></p>
                        <p><Link className="transition-colors hover:text-accent-lime" to="/workspace/graphs">Graph workspace</Link></p>
                        <p><Link className="transition-colors hover:text-accent-lime" to="/workspace/csp">CSP workspace</Link></p>
                    </div>
                </nav>
            </div>
        </footer>
    );
}
