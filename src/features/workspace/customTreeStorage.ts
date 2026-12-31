import {
    CustomTreeModel,
    starterCustomTree,
    validateCustomTree,
} from '../../trees/general-tree/customTree';

/**
 * Persistence for the user's own general tree. Stored data is re-validated
 * through the engine on read; anything malformed falls back to the starter
 * tree with a notice instead of crashing the workspace.
 */

const STORAGE_KEY = 'treeforge:custom-tree:v1';

interface KeyValueStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

export function readCustomTree(
    providedStorage?: KeyValueStorage,
): { tree: CustomTreeModel; error: string | null } {
    try {
        const storage = providedStorage ?? window.localStorage;
        const serialized = storage.getItem(STORAGE_KEY);
        if (serialized === null) return { tree: starterCustomTree(), error: null };
        const tree = validateCustomTree(JSON.parse(serialized) as unknown);
        return tree
            ? { tree, error: null }
            : {
                tree: starterCustomTree(),
                error: 'Saved tree data is invalid. The starter tree has been restored.',
            };
    } catch {
        return {
            tree: starterCustomTree(),
            error: 'Saved tree data could not be read. The starter tree has been restored.',
        };
    }
}

export function writeCustomTree(
    tree: CustomTreeModel,
    providedStorage?: KeyValueStorage,
): string | null {
    try {
        const storage = providedStorage ?? window.localStorage;
        storage.setItem(STORAGE_KEY, JSON.stringify(tree));
        return null;
    } catch {
        return 'Tree changes could not be saved in this browser.';
    }
}
