import { GitBranch } from 'lucide-react';

export function RepositoryLink() {
    return (
        <a
            href="https://github.com/MohamedBakrr/treeforge"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open the TreeForge GitHub repository in a new tab"
            className="tf-button tf-button-secondary min-h-10 shrink-0 px-3 sm:px-4"
        >
            <GitBranch aria-hidden="true" size={16} />
            <span className="hidden sm:inline">GitHub</span>
        </a>
    );
}
