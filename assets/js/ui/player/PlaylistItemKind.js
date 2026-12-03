// @ts-check
/**
 * Which of the player's loaders a playlist item belongs to.
 *
 * selectItem is a two-hundred-and-sixty-line method, and most of its length is
 * the five ways an item can be opened: a live camera the screen recorder still
 * holds, a YouTube watch page, an HLS or live URL, a file that has to be
 * fetched first, and a file already in hand. Which one applies is decided by a
 * run of `if`s that each end in their own `return`, so the order is the
 * decision -- and nothing tested it.
 *
 * The order is not arbitrary. YouTube is checked before the stream test
 * because a watch page can be a live broadcast, and everything below the
 * YouTube branch assumes a fetchable media file: the cache path would download
 * HTML and the demuxer would reject it. The stream test is checked before the
 * fetch path for the same reason in reverse -- an HLS playlist is fetched by
 * the demuxer, not by us.
 *
 * Only the choice lives here. Every side effect -- the toast, the load guard,
 * the badge, the cache lookup -- stays in selectItem.
 */

/**
 * @param {object} video - the playlist item
 * @param {object} [context]
 * @param {boolean} [context.hasWebcamStream] - whether the screen recorder
 *        still holds the live stream this item refers to. Without it a webcam
 *        item cannot be restored, and it falls through to the ordinary paths
 *        exactly as it did before.
 * @returns {'needsReload'|'webcam'|'youtube'|'stream'|'image'|'fetch'|'local'}
 */
export function classifyPlaylistItem(video, { hasWebcamStream = false } = {}) {
    if (!video) return 'local';

    // A local file whose handle did not survive the reload cannot be opened at
    // all, so this comes first: nothing below could do anything with it.
    if (video.needsReload) return 'needsReload';

    if (video.isWebcam && hasWebcamStream) return 'webcam';

    if (video.isYouTube) return 'youtube';

    if (video.isLive || video.isStream || (video.url && video.url.includes('.m3u8'))) {
        return 'stream';
    }

    if (isGif(video)) return 'image';

    return video.blob_url ? 'local' : 'fetch';
}

/**
 * Whether the item is a GIF: the GIF tool puts its results in the playlist.
 * @param {object} item
 */
export function isGif(item) {
    return !!item?.isLocal && /\.gif$/i.test(item.title || '');
}

/**
 * Whether the item is sound without a picture: an audio file, or an audio
 * track a tool took out of a video.
 * @param {object} item
 */
export function isAudioItem(item) {
    return !!item && !item.isYouTube
        && (!!item.isAudio || !!item.isAudioOnly
            || /\.(mp3|m4a|aac|flac|wav|ogg|oga|opus|wma)$/i.test(item.title || ''));
}

/** File extensions a title ends with, and not "3.16 Channel" or "Vol. 2". */
const MEDIA_EXTENSION = /\.(mp4|m4v|mov|mkv|webm|avi|wmv|flv|ogv|3gp|3g2|ts|m2ts|mts|mpe?g|mp3|m4a|aac|flac|wav|ogg|oga|opus|wma|ac3|eac3|gif|m3u8)$/i;

/**
 * An item's title as the list shows it. A file's name is tidied up; a
 * channel's or a YouTube video's was written to be read, and is left alone.
 * @param {{title?: string, isStream?: boolean, isYouTube?: boolean}} item
 * @returns {string}
 */
export function displayTitle(item) {
    const title = item.title || 'Unknown Video';
    if (item.isStream || item.isYouTube) return title;
    return title
        .replace(MEDIA_EXTENSION, '')
        .replace(/[_-]/g, ' ')
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/**
 * Whether there is a file to download: a channel has no end, and a YouTube
 * item is a web page. Both buttons used to take the whole page there.
 * @param {object} item
 */
export function canDownloadItem(item) {
    const kind = classifyPlaylistItem(item);
    return kind !== 'stream' && kind !== 'youtube';
}
