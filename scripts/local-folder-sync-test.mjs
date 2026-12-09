/**
 * Deduplication and refresh-sync tests for user-added local folders
 * (ui/player/LocalFolderSync.js).
 *
 *   node scripts/local-folder-sync-test.mjs
 */
import {
    commonRootFolder,
    isUserLocalItem,
    isRefreshableLocalFolder,
    reconcileLocalFolder,
    formatFolderSyncToast,
} from '../assets/js/ui/player/LocalFolderSync.js';

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

function makeLocal(id, path, fileSize, extra = {}) {
    return {
        id,
        title: path.split('/').at(-1),
        path,
        fileSize,
        isLocal: true,
        needsReload: false,
        url: `blob:test/${id}`,
        file: { name: path.split('/').at(-1), size: fileSize },
        ...extra,
    };
}

console.log('\nfolder classification');
{
    check(commonRootFolder([makeLocal('1', 'Music/a.mp3', 100), makeLocal('2', 'Music/Sub/b.mp3', 200)]) === 'Music',
        'detects shared root folder across nested subfolders');
    check(commonRootFolder([makeLocal('1', 'Music/a.mp3', 100), makeLocal('2', 'Videos/b.mp4', 200)]) === null,
        'returns null when items span multiple root folders');
    check(commonRootFolder([makeLocal('1', 'flat.mp3', 100)]) === null,
        'returns null for flat files without a folder');

    const localFolder = {
        path: 'Music',
        items: [makeLocal('1', 'Music/a.mp3', 100)],
        children: { Sub: { path: 'Music/Sub', items: [makeLocal('2', 'Music/Sub/b.mp3', 200)], children: {} } },
    };
    check(isRefreshableLocalFolder(localFolder, 'Discovered'), 'top-level user local folder gets Refresh button');
    check(!isRefreshableLocalFolder({ ...localFolder, path: 'Music/Sub' }, 'Discovered'), 'nested subfolder does not get Refresh button');
    check(!isRefreshableLocalFolder({ ...localFolder, path: 'Discovered' }, 'Discovered'), 'desktop Discovered folder does not get local Refresh button');
    check(!isRefreshableLocalFolder({ ...localFolder, remoteSource: 'https://x' }, 'Discovered'), 'remote library folder uses its own reload');
    check(!isRefreshableLocalFolder({ ...localFolder, m3uSource: 'https://x.m3u' }, 'Discovered'), 'M3U folder uses its own reload');
    check(!isRefreshableLocalFolder({ path: 'Mix', items: [{ id: 'y', isLocal: false }], children: {} }), 'non-local folder does not get local Refresh button');
    check(!isUserLocalItem({ isLocal: true, isDiscovered: true }), 'desktop scan items are not user-added local items');
}

console.log('\nAdd Folder deduplicates re-picked folders');
{
    const existing = [
        makeLocal('old-1', 'Music/a.mp3', 1000, { duration: '3:20', thumbnail: 'thumb-a' }),
        makeLocal('old-2', 'Music/b.mp3', 2000),
    ];
    const incoming = [
        makeLocal('new-1', 'Music/a.mp3', 1000), // unchanged
        makeLocal('new-2', 'Music/b.mp3', 2500), // size changed -> updated
        makeLocal('new-3', 'Music/c.mp3', 3000), // brand new
    ];
    const r = reconcileLocalFolder(existing, incoming);
    check(r.nextItems.length === 3, 'keeps 3 items without duplicating Music/a.mp3');
    check(r.nextItems[0].id === 'old-1' && r.nextItems[0].thumbnail === 'thumb-a', 'preserves existing item id and metadata for unchanged file');
    check(r.discardedIncoming.length === 1 && r.discardedIncoming[0].id === 'new-1', 'marks duplicate incoming item for blob URL cleanup');
    check(r.updated.length === 1 && r.nextItems[1].id === 'new-2', 'replaces changed-size file in place');
    check(r.replaced.length === 1 && r.replaced[0].id === 'old-2' && r.removed.length === 0, 'marks replaced file for storage cleanup without counting it as removed');
    check(r.added.length === 1 && r.nextItems[2].id === 'new-3', 'appends newly added file');
    check(r.unchangedCount === 1, 'tracks unchanged count');

    const msg = formatFolderSyncToast({
        folderName: 'Music',
        addedCount: r.added.length,
        updatedCount: r.updated.length,
        revivedCount: r.revived.length,
        removedCount: r.removed.length,
        unchangedCount: r.unchangedCount,
        isSync: false,
        pickedDifferentFolder: r.pickedDifferentFolder,
    });
    check(msg === 'Music: +1 added, 1 updated', 'formats concise change summary toast');
}

console.log('\nre-picking a folder revives needsReload items without duplicating');
{
    const existing = [
        makeLocal('old-1', 'Music/a.mp3', 1000, { needsReload: true, url: 'blob:stale/1', file: null }),
    ];
    const incoming = [
        makeLocal('new-1', 'Music/a.mp3', 1000),
    ];
    const r = reconcileLocalFolder(existing, incoming);
    check(r.nextItems.length === 1 && r.nextItems[0].id === 'old-1', 'keeps original id when reviving needsReload item');
    check(r.nextItems[0].needsReload === false && r.nextItems[0].url === 'blob:test/new-1', 'attaches fresh file and blob URL');
    check(r.staleBlobUrls.includes('blob:stale/1') && r.revived.length === 1, 'returns stale blob URL for cleanup and counts revived');
}

console.log('\nRefresh button syncs added and removed files inside the target folder only');
{
    const existing = [
        makeLocal('other-1', 'Podcasts/ep1.mp3', 500),
        makeLocal('old-1', 'Music/a.mp3', 1000),
        makeLocal('old-2', 'Music/deleted.mp3', 2000),
    ];
    const incoming = [
        makeLocal('new-1', 'Music/a.mp3', 1000),
        makeLocal('new-3', 'Music/fresh.mp3', 3000),
    ];
    const r = reconcileLocalFolder(existing, incoming, { targetFolder: 'Music' });
    check(r.nextItems.map(i => i.path).join(',') === 'Podcasts/ep1.mp3,Music/a.mp3,Music/fresh.mp3',
        'removes deleted Music file while keeping unrelated Podcasts folder and unchanged Music/a.mp3');
    check(r.removed.length === 1 && r.removed[0].id === 'old-2', 'returns deleted file for blob + storage cleanup');
    check(r.added.length === 1 && r.added[0].id === 'new-3', 'adds new file');
    check(r.pickedDifferentFolder === null, 'matches target folder');
}

console.log('\npicking a different folder during Refresh does not wipe the target folder');
{
    const existing = [
        makeLocal('old-1', 'Music/a.mp3', 1000),
    ];
    const incoming = [
        makeLocal('new-1', 'Videos/clip.mp4', 4000),
    ];
    const r = reconcileLocalFolder(existing, incoming, { targetFolder: 'Music' });
    check(r.removed.length === 0 && r.nextItems.length === 2, 'keeps Music intact and adds Videos separately');
    check(r.pickedDifferentFolder === 'Videos', 'reports the mismatched folder name');
    const msg = formatFolderSyncToast({
        folderName: 'Music',
        addedCount: r.added.length,
        updatedCount: 0,
        revivedCount: 0,
        removedCount: 0,
        unchangedCount: 0,
        isSync: true,
        pickedDifferentFolder: r.pickedDifferentFolder,
    });
    check(msg === 'Selected "Videos" instead of "Music" — added separately', 'explains mismatched folder pick');
}

console.log('\nflat single-file picks remain unaffected');
{
    const existing = [makeLocal('old-1', 'song.mp3', 1000)];
    const incoming = [makeLocal('new-1', 'song.mp3', 1000)];
    const r = reconcileLocalFolder(existing, incoming);
    check(r.nextItems.length === 2 && r.added.length === 1 && r.unchangedCount === 0,
        'flat single files still append as before');
    const upToDate = formatFolderSyncToast({
        folderName: 'Music', addedCount: 0, updatedCount: 0, revivedCount: 0,
        removedCount: 0, unchangedCount: 5, isSync: true, pickedDifferentFolder: null,
    });
    check(upToDate === 'Music is already up to date (5 items)', 'shows up-to-date message when nothing changed');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
