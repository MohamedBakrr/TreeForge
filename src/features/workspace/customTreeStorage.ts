import {
    CustomTreeModel,
    starterCustomTree,
    validateCustomTree,
} from '../../trees/general-tree/customTree';
import {
    readWorkspaceState,
    writeWorkspaceState,
    type KeyValueStorage,
    type WriteStateResult,
} from '../../app/workspaceState';

/**
 * Persistence for the user's own general tree. Stored data is re-validated
 * through the engine on read; anything malformed falls back to the starter
 * tree with a notice instead of crashing the workspace.
 */

const STORAGE_KEY = 'treeforge:custom-tree:v1';

export function readCustomTree(
    providedStorage?: KeyValueStorage,
): { tree: CustomTreeModel; error: string | null } {
    // Envelope-aware read; legacy raw saves (pre-envelope) still load.
    const { data, invalid } = readWorkspaceState(
        STORAGE_KEY,
        (value) => validateCustomTree(value),
        providedStorage,
    );
    if (data) return { tree: data, error: null };
    return {
        tree: starterCustomTree(),
        error: invalid
            ? 'Saved tree data is invalid. The starter tree has been restored.'
            : null,
    };
}

/**
 * Autosave. 'stale' means another tab saved a newer tree after this tab
 * loaded; the write is refused instead of overwriting it.
 */
export function writeCustomTree(
    tree: CustomTreeModel,
    providedStorage?: KeyValueStorage,
): WriteStateResult {
    return writeWorkspaceState(STORAGE_KEY, tree, providedStorage);
}
