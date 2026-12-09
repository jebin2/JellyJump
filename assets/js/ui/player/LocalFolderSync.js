// @ts-check
/**
 * Deduplication and refresh-sync logic for user-added local folders
 * (`<input type="file" webkitdirectory>`).
 *
 * Browsers such as iOS Safari cannot watch or silently re-read a local folder,
 * so re-picking a folder via "Add Folder" or a folder row's Refresh button
 * provides a fresh snapshot of every file inside it. These pure helpers
 * reconcile that snapshot against the existing playlist without duplicating
 * unchanged files or interrupting the currently playing track.
 */

/**
 * True for a user-added local item (not a remote library, M3U list, or desktop scan).
 * @param {any} item
 * @returns {boolean}
 */
export function isUserLocalItem(item) {
    return !!item?.isLocal && !item.isDiscovered && !item.isRemoteLibrary && !item.m3uSource;
}

/**
 * Extract the top-level folder name shared by every incoming folder item, or
 * null if the selection contains flat files or spans multiple root folders.
 * @param {Array<{ path?: string }>} items
 * @returns {string | null}
 */
export function commonRootFolder(items) {
    if (!items?.length) return null;
    /** @type {string | null} */
    let root = null;
    for (const item of items) {
        const path = item?.path || '';
        const slash = path.indexOf('/');
        if (slash <= 0) return null;
        const folder = path.slice(0, slash);
        if (root === null) root = folder;
        else if (root !== folder) return null;
    }
    return root;
}

/**
 * True when a top-level tree folder node contains only user-added local items
 * and should show a Refresh button on its header row.
 * @param {{ path?: string, items?: any[], children?: Record<string, any>, m3uSource?: string, remoteSource?: string }} folderData
 * @param {string} [discoveredFolderName]
 * @returns {boolean}
 */
export function isRefreshableLocalFolder(folderData, discoveredFolderName = '') {
    if (!folderData?.path || folderData.path.includes('/')) return false;
    if (folderData.m3uSource || folderData.remoteSource) return false;
    if (discoveredFolderName && folderData.path === discoveredFolderName) return false;

    let hasAny = false;
    const walk = (node) => {
        for (const item of node.items || []) {
            if (!isUserLocalItem(item)) return false;
            hasAny = true;
        }
        for (const child of Object.values(node.children || {})) {
            if (!walk(child)) return false;
        }
        return true;
    };
    return walk(folderData) && hasAny;
}

/**
 * Reconcile `incoming` local items against `existing` playlist items.
 *
 * - Merge mode (`targetFolder = null`, normal "Add Folder"): deduplicates
 *   incoming folder items (`path.includes('/')`) by `path`. Unchanged files
 *   keep their existing item (preserving id, thumbnail, duration, progress);
 *   `needsReload` items are revived with the new File; changed-size files are
 *   replaced in place; brand-new files are appended.
 * - Folder-sync mode (`targetFolder` set, folder row Refresh button): when the
 *   picked snapshot matches `targetFolder`, also removes user-local items
 *   under `targetFolder/` that are no longer present in the picked folder. If
 *   the user picked a different folder, falls back to merge mode without
 *   removing anything from `targetFolder`.
 *
 * @param {any[]} existing
 * @param {any[]} incoming
 * @param {{ targetFolder?: string | null }} [options]
 */
export function reconcileLocalFolder(existing, incoming, { targetFolder = null } = {}) {
    const incomingRoot = commonRootFolder(incoming);
    const matchesTarget = !!targetFolder && incomingRoot === targetFolder;
    const pickedDifferentFolder = targetFolder && !matchesTarget ? incomingRoot : null;

    /** Map of existing user-local folder item path -> index in `nextItems`. @type {Map<string, number>} */
    const existingByPath = new Map();
    const nextItems = [...existing];
    for (let i = 0; i < nextItems.length; i++) {
        const item = nextItems[i];
        if (isUserLocalItem(item) && typeof item.path === 'string' && item.path.includes('/')) {
            if (!existingByPath.has(item.path)) existingByPath.set(item.path, i);
        }
    }

    /** @type {any[]} */ const added = [];
    /** @type {any[]} */ const updated = [];
    /** @type {any[]} */ const revived = [];
    /** @type {any[]} */ const replaced = [];
    /** @type {any[]} */ const removed = [];
    /** @type {any[]} */ const discardedIncoming = [];
    /** @type {string[]} */ const staleBlobUrls = [];
    const incomingPaths = new Set();
    let unchangedCount = 0;

    for (const item of incoming) {
        const isFolderItem = typeof item?.path === 'string' && item.path.includes('/');
        if (!isFolderItem) {
            nextItems.push(item);
            added.push(item);
            continue;
        }
        incomingPaths.add(item.path);
        const matchIdx = existingByPath.get(item.path);
        if (matchIdx === undefined) {
            nextItems.push(item);
            added.push(item);
            existingByPath.set(item.path, nextItems.length - 1);
            continue;
        }

        const prev = nextItems[matchIdx];
        const sameSize = typeof prev.fileSize === 'number' && typeof item.fileSize === 'number'
            && prev.fileSize === item.fileSize;

        if (sameSize && !prev.needsReload) {
            unchangedCount++;
            discardedIncoming.push(item);
            continue;
        }

        if (sameSize && prev.needsReload) {
            if (prev.url && prev.url.startsWith('blob:')) staleBlobUrls.push(prev.url);
            const revivedItem = {
                ...prev,
                file: item.file,
                url: item.url,
                needsReload: false,
                isBroken: false,
                ...(item.subtitleFile ? { subtitleFile: item.subtitleFile } : {}),
            };
            nextItems[matchIdx] = revivedItem;
            revived.push(revivedItem);
            continue;
        }

        // File at the same path changed size: replace in place so folder order stays intact.
        replaced.push(prev);
        nextItems[matchIdx] = item;
        updated.push(item);
    }

    let finalItems = nextItems;
    if (matchesTarget) {
        const prefix = `${targetFolder}/`;
        finalItems = [];
        for (const item of nextItems) {
            const inTarget = isUserLocalItem(item) && typeof item.path === 'string' && item.path.startsWith(prefix);
            if (inTarget && !incomingPaths.has(item.path)) {
                removed.push(item);
            } else {
                finalItems.push(item);
            }
        }
    }

    return {
        nextItems: finalItems,
        added,
        updated,
        revived,
        replaced,
        removed,
        discardedIncoming,
        staleBlobUrls,
        unchangedCount,
        incomingRoot,
        pickedDifferentFolder,
    };
}

/**
 * Build a concise toast summary for a folder sync or deduplicated folder import.
 * Returns null for ordinary fresh additions where no special summary is needed.
 * @param {{
 *   folderName: string | null,
 *   addedCount: number,
 *   updatedCount: number,
 *   revivedCount: number,
 *   removedCount: number,
 *   unchangedCount: number,
 *   isSync: boolean,
 *   pickedDifferentFolder: string | null,
 * }} summary
 * @returns {string | null}
 */
export function formatFolderSyncToast(summary) {
    const {
        folderName, addedCount, updatedCount, revivedCount,
        removedCount, unchangedCount, isSync, pickedDifferentFolder,
    } = summary;

    if (pickedDifferentFolder && folderName) {
        return `Selected "${pickedDifferentFolder}" instead of "${folderName}" — added separately`;
    }
    if (!isSync && unchangedCount === 0 && updatedCount === 0 && revivedCount === 0 && removedCount === 0) {
        return null;
    }

    const label = folderName || 'Folder';
    const parts = [];
    if (addedCount > 0) parts.push(`+${addedCount} added`);
    if (updatedCount > 0) parts.push(`${updatedCount} updated`);
    if (revivedCount > 0) parts.push(`${revivedCount} restored`);
    if (removedCount > 0) parts.push(`${removedCount} removed`);

    if (parts.length === 0) {
        return `${label} is already up to date (${unchangedCount} ${unchangedCount === 1 ? 'item' : 'items'})`;
    }
    return `${label}: ${parts.join(', ')}`;
}
