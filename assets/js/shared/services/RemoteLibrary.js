// @ts-check
/** @typedef {import('../types.js').NewPlaylistItem} NewPlaylistItem */
import { fetchWithPolicy } from '../net/fetchWithPolicy.js';
import { Logger } from '../utils/Logger.js';
import { Settings } from '../settings/Settings.js';
import { parseLinkListFile, linkListFolderName } from '../utils/LinkListFile.js';
import { buildYouTubeItem } from '../utils/YouTubeUrl.js';

/**
 * RemoteLibrary
 * Turns a JellyJump share link into playlist items.
 *
 * A share link is not a media URL: opening it returns a page, and handing it to
 * the demuxer produces "unsupported or unrecognizable format" — the file it
 * fetched was HTML. So it has to be recognised before the normal URL path gets
 * hold of it.
 *
 * Items point at the server's stream endpoint and play through the existing
 * remote-URL path, which issues range requests rather than downloading whole
 * files. Nothing is persisted: the library lives on the other machine, and a
 * saved copy would come back as broken entries whenever that machine is off.
 */

/**
 * Cheap, specific signal: our links always carry a token.
 * @param {string} rawUrl
 * @returns {boolean}
 */
export function looksLikeShareLink(rawUrl) {
    try {
        const url = new URL(rawUrl);
        return (url.protocol === 'https:' || url.protocol === 'http:') && !!url.searchParams.get('token');
    } catch {
        return false;
    }
}

/**
 * Confirm a URL is a JellyJump library and return what it says about itself.
 * @returns {Promise<{ok: boolean, name?: string, count?: number, error?: string}>}
 */
/**
 * Is this host somewhere on the viewer's own network rather than the open
 * internet? Tailnet names, .local names and the RFC1918 ranges.
 */
function isPrivateHost(hostname = '') {
    const h = hostname.toLowerCase();
    return h === 'localhost'
        || h.endsWith('.ts.net')          // Tailscale
        || h.endsWith('.local')
        || /^127\./.test(h)
        || /^10\./.test(h)
        || /^192\.168\./.test(h)
        || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
}

/**
 * Why a library could not be reached, when the browser can tell us more than
 * "failed". Both cases here are policies rather than faults, and both have a
 * different way out, so saying which one it is saves the user guessing.
 * @param {URL} url the library's address
 * @returns {string} a parenthetical to append, or ''
 */
export function reachHint(url) {
    if (url.protocol === 'http:' && globalThis.location?.protocol === 'https:') {
        return ' (this page is https, so it cannot load an http library)';
    }
    // Local Network Access: a page served from the public internet may not reach
    // a device on the viewer's own network until they allow it, and the request
    // fails before any status comes back — so this is indistinguishable from the
    // host being down unless it is named. Confirmed in practice: granting the
    // permission is what fixes it, so that is what this says first. A tailnet
    // address is classed as local whatever the hostname looks like, because the
    // browser goes by the address it resolves to.
    if (isPrivateHost(url.hostname) && !isPrivateHost(globalThis.location?.hostname ?? '')) {
        return ' — your browser is blocking this page from reaching a device on your own '
            + 'network. Allow local network access for this site (your browser may ask, or '
            + 'you can set it under this site\'s permissions), or open the share link '
            + 'directly instead of this page';
    }
    return '';
}

/**
 * @param {string} rawUrl
 */
export async function probe(rawUrl) {
    let url;
    try {
        url = new URL(rawUrl);
    } catch {
        return { ok: false, error: 'Not a valid URL' };
    }

    const token = url.searchParams.get('token');
    if (!token) return { ok: false, error: 'Link has no token' };

    try {
        const response = await fetchWithPolicy(`${url.origin}/api/info`, { timeoutMs: 8000, headers: bearer(token) });
        if (response.status === 401) return { ok: false, error: 'This link is no longer valid' };
        if (!response.ok) return { ok: false, error: `Server responded ${response.status}` };

        const info = await response.json();
        if (typeof info?.count !== 'number') return { ok: false, error: 'Not a JellyJump library' };
        return { ok: true, name: info.name || url.hostname, count: info.count };
    } catch (error) {
        // A blocked mixed-content request, a request the browser refused for
        // reaching a private address, and a host that is simply down all land
        // here, and the difference matters to the user.
        return { ok: false, error: `Could not reach the library${reachHint(url)}` };
    }
}

/**
 * Fetch the listing and shape it into playlist items.
 * @param {string} rawUrl
 * @returns {Promise<NewPlaylistItem[]>}
 */
export async function fetchItems(rawUrl) {
    const url = new URL(rawUrl);
    const token = url.searchParams.get('token');

    const response = await fetchWithPolicy(`${url.origin}/api/library`, { headers: bearer(token) });
    if (!response.ok) throw new Error(`Library request failed (${response.status})`);

    const data = await response.json();
    const serverName = data.name || url.hostname;
    const items = Array.isArray(data.items) ? data.items : [];
    const lists = Array.isArray(data.linkLists) ? data.linkLists : [];

    const shaped = items.map((/** @type {any} */ item) => shapeItem(item, url, token, serverName, rawUrl));
    for (const list of lists) shaped.push(...shapeLinkList(list, serverName, rawUrl));

    Logger.log(`[RemoteLibrary] ${shaped.length} item(s) from ${serverName}`);

    return shaped;
}

/**
 * A .jjlist from the other machine, as playlist items.
 *
 * The host sends the file's text rather than parsed entries, so the rules for
 * reading one live in a single module instead of being restated in a process
 * that cannot import it. These play through YouTube like any other YouTube
 * item — there is no file on the other machine to stream, and nothing is
 * fetched from it for them.
 * @param {any} list - a link list from the listing
 * @param {string} serverName
 * @param {string} rawUrl
 * @returns {NewPlaylistItem[]}
 */
function shapeLinkList(list, serverName, rawUrl) {
    const folder = linkListFolderName(list.name || 'Links');

    return parseLinkListFile(list.text).map((entry) => buildYouTubeItem(entry, entry.url, {
        title: entry.name,
        path: [serverName, folder, entry.name || entry.id].join('/'),
        extra: {
            // Grouped with the rest of the library, so the folder's reload and
            // remove act on these too.
            remoteSource: rawUrl,
            remoteServer: serverName,
            // These belong to the other machine's library exactly as its video
            // files do, and this is the flag that keeps a library out of local
            // storage. Without it they were the one part of a shared library
            // that got saved: on the next launch they came back from the
            // database and were then fetched again, so the folder was already
            // on screen before the listing started -- no loading row, and every
            // entry listed twice once it finished.
            isRemoteLibrary: true,
        },
    }));
}

/**
 * The token goes in a header, not the URL: URLs end up in logs, history and
 * bug reports. The server takes it either way.
 * @param {string|null} token
 */
function bearer(token) {
    return { Authorization: `Bearer ${token}` };
}

/**
 * A file's stream URL, with its own key when the server gave one.
 * @param {URL} url - the share link
 * @param {{id: string, sig?: string}} entry
 * @param {string|null} token
 */
function streamUrl(url, entry, token) {
    const key = entry.sig ? `sig=${encodeURIComponent(entry.sig)}` : `token=${encodeURIComponent(token ?? '')}`;
    return `${url.origin}/api/stream/${entry.id}?${key}`;
}

/**
 * Where to download an item's file from. A library is asked to send it as a
 * download, or the browser opens the video instead of saving it; one shared by
 * an older version ignores that.
 * @param {{url?: string|null, isRemoteLibrary?: boolean}} item
 * @returns {string}
 */
export function downloadAddress(item) {
    const address = item.url ?? '';
    if (!item.isRemoteLibrary) return address;
    const url = new URL(address);
    url.searchParams.set('download', '1');
    return url.href;
}

/**
 * One listing entry as a playlist item. Shared by both fetch paths so a
 * streamed library and a whole-response one are indistinguishable afterwards.
 * @param {any} item - one entry of the listing
 * @param {URL} url
 * @param {string|null} token
 * @param {string} serverName
 * @param {string} rawUrl
 * @returns {NewPlaylistItem}
 */
function shapeItem(item, url, token, serverName, rawUrl) {
    return {
        title: item.name,
        // MediaBunny's UrlSource makes its own range requests and cannot send
        // headers, so the URL carries a key: the file's own (sig), which opens
        // only it, or the token from a server too old to sign.
        url: streamUrl(url, item, token),
        duration: '',
        thumbnail: '',
        isLocal: false,
        isStream: false,
        isRemoteLibrary: true,
        needsReload: false,
        fileSize: item.size,
        // Grouped under the server so remote files are visibly not local ones.
        path: [serverName, item.folder, item.name].filter(Boolean).join('/'),
        remoteId: item.id,
        // Lets the folder offer a refresh: the listing is a snapshot, and the
        // other machine keeps scanning after it was taken.
        remoteSource: rawUrl,
        remoteServer: serverName,
        ...(Array.isArray(item.subtitles) && item.subtitles.length > 0
            ? {
                subtitleUrls: item.subtitles.map((/** @type {any} */ subtitle) => streamUrl(url, subtitle, token)),
            }
            : {}),
    };
}

/**
 * Fetch the listing progressively, handing over each batch as it arrives.
 *
 * fetchItems waits for the whole response, so nothing appears until the last
 * byte lands. A library of tens of thousands of files is megabytes, and over a
 * tailnet that is a long stare at an empty playlist for a request that was
 * always going to succeed.
 *
 * The host is a different machine on whatever build it happens to be running,
 * so the streaming endpoint may simply not be there. Anything other than a
 * readable NDJSON stream — a 404 from an older host, an unreachable one, a
 * captive portal answering 200 with a login page — falls back to fetchItems,
 * which either succeeds or throws an error worth showing. Callers do not have
 * to care which path ran.
 *
 * @param {string} rawUrl
 * @param {(items: NewPlaylistItem[]) => void} onBatch - called with each batch, in order
 * @returns {Promise<{total: number, expected: number|null, complete: boolean}>}
 *   how many arrived, how many the host said it had, and whether the stream
 *   ended where it should have. A caller that added items as they arrived needs
 *   `complete` to know whether what it is showing is the whole library.
 */
export async function fetchItemsStreaming(rawUrl, onBatch) {
    const url = new URL(rawUrl);
    const token = url.searchParams.get('token');
    const endpoint = `${url.origin}/api/library/stream`;

    const wholeResponse = async () => {
        const all = await fetchItems(rawUrl);
        if (all.length) onBatch(all);
        return { total: all.length, expected: all.length, complete: true };
    };

    let response;
    try {
        // Not retried: the plain endpoint below is the fallback.
        response = await fetchWithPolicy(endpoint, { retries: 0, headers: bearer(token) });
    } catch {
        // Unreachable host, blocked mixed content, CORS. The plain endpoint
        // fails the same way and reports it properly, so let it.
        return wholeResponse();
    }

    if (!response.ok || !response.body) return wholeResponse();

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    /** @type {any} */
    let header = null;
    let total = 0;
    /** @type {NewPlaylistItem[]} */
    let batch = [];

    const flush = () => {
        if (!batch.length) return;
        onBatch(batch);
        batch = [];
    };

    // Set when the first line is not a library header, meaning whatever
    // answered is not speaking NDJSON. Checked here rather than only after the
    // chunk so that not one item from a bogus stream is ever handed over — the
    // fallback would then add them a second time.
    let bogus = false;

    const consume = (/** @type {string} */ line) => {
        if (bogus || !line) return;
        let parsed;
        try {
            parsed = JSON.parse(line);
        } catch {
            // Mid-stream this is a truncated line from a host that died; on the
            // first line it means this is not our NDJSON at all.
            if (!header) bogus = true;
            return;
        }
        if (!header) {
            if (typeof parsed?.count !== 'number') {
                bogus = true;
                return;
            }
            header = parsed;
            return;
        }
        if (parsed?.kind === 'linklist') {
            const expanded = shapeLinkList(parsed, header.name || url.hostname, rawUrl);
            batch.push(...expanded);
            total += expanded.length;
            return;
        }
        batch.push(shapeItem(parsed, url, token, header.name || url.hostname, rawUrl));
        total++;
        // Handed over in batches rather than per item: the caller re-renders on
        // each one, and a render per file would spend the whole download
        // rebuilding the tree.
        if (batch.length >= 250) flush();
    };

    let complete = false;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            let newline;
            while ((newline = buffer.indexOf('\n')) !== -1) {
                consume(buffer.slice(0, newline));
                buffer = buffer.slice(newline + 1);
            }

            // A proxy or captive portal answering 200 with a page. Nothing has
            // been handed over, so the plain endpoint can still be tried
            // cleanly — stop reading the rest of whatever this is.
            if (bogus) {
                reader.cancel().catch(() => {});
                Logger.warn('[RemoteLibrary] Streaming endpoint did not answer with a library, falling back');
                return wholeResponse();
            }

            flush();
        }
        consume(buffer.trim());
        flush();
        complete = true;
    } catch (error) {
        // The connection dropped partway. What arrived is real and already
        // handed over, so it is kept rather than discarded — but the caller is
        // told this is not the whole library, because silently showing a
        // fraction of someone's files as if it were all of them is worse than
        // saying so.
        flush();
        Logger.warn(`[RemoteLibrary] Listing stopped after ${total} item(s):`, /** @type {Error|undefined} */ (error)?.message || error);
    }

    // A response short enough to end inside the first chunk reaches here rather
    // than the in-loop check above.
    if (bogus || !header) return wholeResponse();

    const expected = typeof header.count === 'number' ? header.count : null;
    // The host keeps scanning while it serves, so arriving with more than the
    // header promised is normal and not a truncation.
    if (complete && expected !== null && total < expected) complete = false;

    Logger.log(`[RemoteLibrary] ${total} item(s) streamed from ${header?.name || url.hostname}`
        + (complete ? '' : ` (incomplete, expected ${expected ?? '?'})`));
    return { total, expected, complete };
}


/**
 * Share links to restore on next load.
 *
 * The link is saved rather than the items it produced. Items point at another
 * machine, so a saved copy comes back stale — files renamed or deleted there
 * would linger here as entries that fail when clicked. Re-fetching from the
 * link gives whatever is actually on the other machine now, and costs one
 * request.
 *
 * The link contains the token, so this is a credential at rest. It sits beside
 * the rest of the app's local state, which is the same exposure as the saved
 * playlist itself.
 */
/**
 * The machine a share link points at, for saying which library is missing
 * without putting its token on screen — the link is a credential.
 * @param {string} rawUrl
 * @returns {string}
 */
export function hostOf(rawUrl) {
    try {
        return new URL(rawUrl).host;
    } catch {
        return 'that machine';
    }
}

export function savedLinks() {
    try {
        const raw = Settings.get('remoteLibraries');
        return Array.isArray(raw) ? raw : [];
    } catch {
        return [];
    }
}

/**
 * @param {string} rawUrl
 */
export function rememberLink(rawUrl) {
    const links = savedLinks();
    if (links.includes(rawUrl)) return;
    links.push(rawUrl);
    try {
        Settings.set('remoteLibraries', links);
    } catch {
        // Storage full or blocked; the library still works this session.
    }
}

/**
 * @param {string} rawUrl
 */
export function forgetLink(rawUrl) {
    try {
        Settings.set('remoteLibraries', savedLinks().filter(l => l !== rawUrl));
        const names = { ...savedNames() };
        delete names[rawUrl];
        Settings.set('remoteLibraryNames', names);
    } catch {
        // Nothing to do; it simply stays remembered.
    }
}

/** @returns {Record<string, string>} */
function savedNames() {
    try {
        const raw = Settings.get('remoteLibraryNames');
        return raw && typeof raw === 'object' ? raw : {};
    } catch {
        return {};
    }
}

/**
 * Keep a library's name, so it can be shown by name while its machine is out
 * of reach -- when there is no listing to take the name from.
 * @param {string} rawUrl
 * @param {string} name
 */
export function rememberName(rawUrl, name) {
    if (!name || savedNames()[rawUrl] === name) return;
    try {
        Settings.set('remoteLibraryNames', { ...savedNames(), [rawUrl]: name });
    } catch {
        // Storage full or blocked; the host stands in for the name.
    }
}

/**
 * A library's name as last seen, or its host when it was never reached.
 * @param {string} rawUrl
 */
export function nameOf(rawUrl) {
    return savedNames()[rawUrl] || hostOf(rawUrl);
}
