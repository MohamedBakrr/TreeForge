import { Network, Puzzle, Shapes, TreeDeciduous } from 'lucide-react';
import { Link } from 'react-router-dom';

/**
 * Icon links between the four editor workspaces, shown in every workspace
 * header so you can jump straight from one editor to another (including the
 * CSP workspace) without going back home. The current workspace stays
 * visible as the active icon.
 */

export type WorkspaceId = 'bst' | 'custom' | 'graphs' | 'csp';

const WORKSPACES = [
    { id: 'bst', to: '/workspace/bst', label: 'Tree workspace', Icon: TreeDeciduous },
    { id: 'custom', to: '/workspace/custom', label: 'My own tree', Icon: Shapes },
    { id: 'graphs', to: '/workspace/graphs', label: 'Graph workspace', Icon: Network },
    { id: 'csp', to: '/workspace/csp', label: 'CSP workspace', Icon: Puzzle },
] as const;

export function WorkspaceNavIcons({ current }: { current: WorkspaceId }) {
    return (
        <>
            {WORKSPACES.map(({ id, to, label, Icon }) => {
                const active = id === current;
                return (
                    <Link
                        key={id}
                        to={to}
                        aria-label={label}
                        aria-current={active ? 'page' : undefined}
                        data-tip={label}
                        data-tip-pos="bottom"
                        className={`tf-tip tf-icon-btn hidden md:inline-flex${active ? ' tf-icon-btn-active' : ''}`}
                    >
                        <Icon aria-hidden="true" size={17} />
                    </Link>
                );
            })}
        </>
    );
}
