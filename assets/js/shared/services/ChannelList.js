// @ts-check
import { generateId } from '../utils/mediaUtils.js';

/** @typedef {import('../types.js').PlaylistItem} PlaylistItem */

/**
 * Channel lists (M3U, IPTV) in the playlist: which folder each channel goes
 * in, and which of them can be played. Reading the file itself is M3UParser's.
 */

/** Channels checked at the same time by checkChannels. */
const CHECKS_AT_ONCE = 48;
/**
 * Of those, on one server. A browser opens six connections to one at most;
 * more would wait for their turn while their time ran out.
 */
const CHECKS_PER_SERVER = 6;
/** How long a channel has to answer when checked, in ms. */
const CHECK_MS = 8000;
/** A server that let this many run out of time, and answered none, is off. */
const SILENT_SERVER = 6;

/**
 * A name as one part of a path: a slash in it ("[Not 24/7]") is not a folder.
 * @param {string} name
 */
const pathPart = (name) => name.replaceAll('/', '\u2215');

/**
 * The folder an M3U list goes in: its file's name, or the site it came from
 * when that name says nothing.
 * @param {string} url
 * @returns {string}
 */
function m3uFolderName(url) {
    const { pathname, hostname } = new URL(url);
    const file = pathname.split('/').pop() ?? '';
    let name = file;
    try { name = decodeURIComponent(file); } catch { /* not encoded; as it is */ }
    name = name.replace(/\.m3u8?$/i, '').replace(/_/g, ' ').trim();
    if (!name || /^(index|playlist|list|get)(\.php)?$/i.test(name)) return hostname;
    return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * The channels of a list as playlist items, in folders by group.
 * @param {import('../utils/M3UParser.js').Channel[]} channels
 * @param {string} url - of the list
 * @returns {PlaylistItem[]}
 */
export function channelItems(channels, url) {
    const playlistName = m3uFolderName(url);

    // Convert channels to playlist items with folder hierarchy
    const items = channels.map(channel => {
        const channelName = channel.name || 'Unknown Channel';
        // Playlist/Group/Channel. A channel in several groups
        // ("Animation;Kids") goes in the first: a folder for every
        // combination made 190 of them out of 30 groups.
        const group = channel.group.split(';')[0].trim() || 'Uncategorized';
        const path = [playlistName, group, channelName].map(pathPart).join('/');

        return {
            id: channel.id || generateId(),
            title: channelName,
            url: channel.url,
            blob_url: channel.url,
            duration: 'LIVE',
            thumbnail: channel.logo || '',
            isLocal: false,
            isStream: true,
            isLive: true,
            file: null,
            fileType: 'application/vnd.apple.mpegurl',
            mimeType: 'application/vnd.apple.mpegurl',
            path: path,
            m3uSource: url,
            m3uData: {
                tvgId: channel.tvgId,
                tvgName: channel.tvgName,
                language: channel.language,
                country: channel.country,
                group: channel.group
            }
        };
    });
    // As the list shows them, so Next plays the one below.
    return items.map((item, i) => ({ item, i, folder: item.path.split('/')[1] }))
        .sort((a, b) => a.folder.localeCompare(b.folder) || a.i - b.i)
        .map(({ item }) => item);
}

/**
 * Whether a stream can be read from here. Asked the way the player asks:
 * a server that does not let other sites read it cannot be played either,
 * and some refuse HEAD while they answer GET.
 * @param {string} url - Stream URL to check
 * @param {AbortSignal} [signal] - stops the check; the answer then means nothing
 * @returns {Promise<'yes'|'no'|'silent'>} silent: nothing came back in time
 */
async function canReadStream(url, signal) {
    const controller = new AbortController();
    const stop = () => controller.abort();
    let silent = false;
    const timer = setTimeout(() => { silent = true; stop(); }, CHECK_MS);
    signal?.addEventListener('abort', stop, { once: true });
    try {
        return (await fetch(url, { signal: controller.signal })).ok ? 'yes' : 'no';
    } catch {
        return silent ? 'silent' : 'no';
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', stop);
        // The answer is in; a live stream's body would never end.
        controller.abort();
    }
}

/** @param {string|null|undefined} url */
function serverOf(url) {
    try { return new URL(url ?? '').host; } catch { return ''; }
}

/**
 * Check which of a list of streams can be read, many at a time but few on
 * any one server, and mark each one (`isBroken`). Those not reached when it
 * is stopped are left as they were.
 * @param {PlaylistItem[]} items
 * @param {(done: number, item: PlaylistItem, isBroken: boolean) => void} [onProgress]
 * @param {AbortSignal} [signal]
 * @returns {Promise<{total: number, broken: number, valid: number}>} Results summary
 */
export async function checkChannels(items, onProgress, signal) {
    const results = { total: items.length, broken: 0, valid: 0 };

    /** @typedef {{waiting: PlaylistItem[], running: number, silent: number, answered: boolean}} Server */
    /** @type {Map<string, Server>} those with channels left, the next to ask first */
    const servers = new Map();
    for (const item of items) {
        const name = serverOf(item.url);
        const server = servers.get(name) ?? { waiting: [], running: 0, silent: 0, answered: false };
        server.waiting.push(item);
        servers.set(name, server);
    }
    for (const server of servers.values()) server.waiting.reverse(); // taken from the end

    /** @param {PlaylistItem} item @param {boolean} isValid */
    const mark = (item, isValid) => {
        item.isBroken = !isValid;
        if (isValid) results.valid++;
        else results.broken++;
        onProgress?.(results.valid + results.broken, item, !isValid);
    };

    /** The next channel to check, or null while every server left is busy. */
    const take = () => {
        for (const [name, server] of servers) {
            if (server.running >= CHECKS_PER_SERVER) continue;
            const item = /** @type {PlaylistItem} */ (server.waiting.pop());
            // To the back of the line: every server gets its turn.
            servers.delete(name);
            if (server.waiting.length) servers.set(name, server);
            return { item, server, name };
        }
        return null;
    };

    await /** @type {Promise<void>} */ (new Promise((resolve) => {
        let running = 0;
        const fill = () => {
            while (!signal?.aborted && running < CHECKS_AT_ONCE) {
                const next = take();
                if (!next) break;
                running++;
                next.server.running++;
                check(next).finally(() => {
                    running--;
                    next.server.running--;
                    fill();
                });
            }
            if (running === 0) resolve();
        };
        const check = async (/** @type {NonNullable<ReturnType<typeof take>>} */ { item, server, name }) => {
            const answer = await canReadStream(item.url ?? '', signal);
            if (signal?.aborted) return;
            if (answer === 'silent') server.silent++;
            else server.answered = true;
            mark(item, answer === 'yes');
            if (server.silent >= SILENT_SERVER && !server.answered) {
                servers.delete(name);
                for (const other of server.waiting.splice(0)) mark(other, false);
            }
        };
        fill();
    }));
    return results;
}
