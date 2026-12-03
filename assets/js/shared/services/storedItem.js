// @ts-check
/** @typedef {import('../types.js').PlaylistItem} PlaylistItem */

/**
 * What is saved of a playlist item, in the browser and on desktop alike. Not
 * its file, which is kept apart, and not what only this page knows (blob
 * addresses).
 * @param {PlaylistItem} item
 */
export function storedItem(item) {
    return {
        id: item.id,
        title: item.title,
        duration: item.duration,
        thumbnail: item.thumbnail,
        isLocal: item.isLocal,
        path: item.path,
        // Keep URL for remote items, clear for local
        url: item.isLocal ? '' : item.url,
        originalIndex: item.originalIndex,
        fileSize: item.fileSize,
        fileType: item.fileType,
        mimeType: item.mimeType,
        localPath: item.localPath,
        optimizeDeclined: item.optimizeDeclined,
        // What the item is. Without these a channel came back as a file, and
        // as part of no list: it could not be reloaded, and adding the list
        // again made a second copy of it.
        ...(item.isStream ? { isStream: true } : {}),
        ...(item.isLive ? { isLive: true } : {}),
        ...(item.m3uSource ? { m3uSource: item.m3uSource } : {}),
        ...(item.isYouTube ? { isYouTube: true, youtubeId: item.youtubeId, youtubeStart: item.youtubeStart } : {}),
        // Found by checking a list, which takes minutes.
        ...(item.isBroken && item.isStream ? { isBroken: true, errorMessage: item.errorMessage } : {}),
    };
}
