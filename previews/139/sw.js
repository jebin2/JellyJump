// JellyJump service worker.
//
// 1. Cross-origin isolation. Adds Cross-Origin-Opener/Embedder-Policy headers
//    to this site's responses, so the page is isolated even on static hosts
//    that cannot set headers (GitHub Pages). Isolation unlocks multi-threaded
//    WASM (SharedArrayBuffer), which roughly halves CPU subtitle
//    transcription time and speeds up mediabunny. `credentialless` keeps
//    cross-origin CDN/model downloads working without CORP headers on them.
//
// 2. Offline (ARCHITECTURE_PLAN.md Q4). After a first visit the player opens
//    and plays a local file with the network off:
//    - once the worker is active, the build's precache list is stored in the
//      background: the pages, the code they load at start and the chunks
//      they import directly (the player, the playlist, MediaBunny), and the
//      on-demand DTS and TrueHD decoders;
//    - a hashed build file (it never changes under its name) is answered from
//      the cache, and stored the first time it is fetched: a tool used once
//      works offline after;
//    - a page, or any other file of the site, comes from the network when
//      there is one, so a deploy shows at once, and from the cache when not.
//    The build writes BUILD below (vite.config.js, jellyjump-sw). Each build
//    changes this file, so the browser installs the new worker, which stores
//    the new build and drops what no build file is any more. version.json,
//    media (.mp4), source maps and range requests are never stored.
//
// A pull request's preview lives under previews/<n>/ with its own worker and
// caches; this one leaves those paths' caching alone.

/** @type {{id: string, precache: string[], files: string[]}|null} null in dev */
const BUILD = {"id":"pr139-9eac3b2e","precache":["assets/DecorationLayer-Dr8FJ418.js","assets/DiagnosticsView-BFus7w_l.js","assets/ErrorReporter-Bj4v5twH.js","assets/ErrorReporter-CkkKVcRy.css","assets/JobQueue-CHmLC00E.js","assets/Metrics-ouiUndF_.js","assets/Modal-DqMCOd5Y.js","assets/OverlayCompositor-DqSftLX7.js","assets/PieceStoreWorker-CoFMm2nj.js","assets/PlayerUIUpdates--4SXiRtp.js","assets/Playlist-fC5yTNuN.js","assets/Settings-b2PEDRij.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/WatchParty-DUf8YT7R.js","assets/coi-BtHHYjPU.js","assets/coi-DgKzoTlh.css","assets/createPlayer-BmLwTbcf.js","assets/dashboard-B1_zEZEE.css","assets/dashboard-DREV654z.js","assets/html-DFFdFZxp.js","assets/icons/jelly_jump_logo.png","assets/icons/sprite.svg","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/js/lib/gif.worker.js","assets/mediabunny-dts-Rk-X9kNv.js","assets/mediabunny-truehd-bqglLTzC.js","assets/player-CX-N_mb-.js","assets/player-CeefVdgN.css","assets/preload-helper-BRkTIR73.css","assets/preload-helper-DJtJrJDx.js","assets/reload-on-stale-chunks-BwABXiUX.js","assets/rolldown-runtime-DLP-1RW4.js","assets/templates/player-templates.html","assets/templates/playlist-templates.html","assets/templates/screenshot-templates.html","dashboard.html","favicon.ico","icon-192.png","icon-512.png","index.html","manifest.json","player.html"],"files":["assets/AudioVisualizer-C6KHhwqb.js","assets/BlurMenu-BAdwoLQh.js","assets/BoxEditorUtils-sS8LSvKh.js","assets/CancellableJob-c-yFN5KG.js","assets/CombineAVMenu-CHumGZ0q.js","assets/ConfirmDialog-BQ1zYiEQ.js","assets/ConvertMenu-_JHB8onV.js","assets/CropMenu-r0Gmzxcw.js","assets/CustomDropdown-CVU7lC-h.js","assets/CutDetectionMenu-CHWFlI_R.js","assets/DecorationLayer-Dr8FJ418.js","assets/DiagnosticsView-BFus7w_l.js","assets/EncryptMenu-Ibk8grgI.js","assets/ErrorReporter-Bj4v5twH.js","assets/ErrorReporter-CkkKVcRy.css","assets/ExportMenu-BNfGjkUa.js","assets/FileBlob-7MRLQ6TG-BvRk9kiK.js","assets/GifMenu-Dh3oCCw7.js","assets/InfoMenu-Dhgvzj2d.js","assets/JobQueue-CHmLC00E.js","assets/MediaProcessor-C8u3L-r4.js","assets/MenuJob-BBTQvIvc.js","assets/MergeMenu-DPC3neoa.js","assets/Metrics-ouiUndF_.js","assets/Modal-DqMCOd5Y.js","assets/MotionDetectionMenu-8BWh1RMV.js","assets/MoveButtons-OlolziKG.js","assets/MultiCutMenu-C349gMBV.js","assets/OptimizeMenu-Bq2PsIjh.js","assets/OverlayCompositor-DqSftLX7.js","assets/PieceStoreWorker-CoFMm2nj.js","assets/PlatformCrypto-CTH5TZoY.js","assets/PlayerUIUpdates--4SXiRtp.js","assets/Playlist-fC5yTNuN.js","assets/PreviewPlayer-lziSFmtt.js","assets/RecordMenu-tgmFOKB_.js","assets/RemoveBackgroundMenu-sXfShi6N.js","assets/ResizeMenu-D0lC0Zhd.js","assets/RotateMenu-B03EKnSZ.js","assets/ScreenRecorderMenu-y0YEzsBP.js","assets/Settings-b2PEDRij.js","assets/ShareMenu-DtjDqQMT.js","assets/ShareState-G2ndmBEV.js","assets/SidebarToggle-Bj5DDEgh.js","assets/SlideshowMenu-jl_fAtsY.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/SpeedReverseMenu-BKTgRF-T.js","assets/SubtitleConverter-uKUGhBrD.js","assets/SubtitleGenerator-CY5tLGPP.js","assets/ToolsMenu-Cx-Vul1p.js","assets/TrackManagerMenu-BODqDSwd.js","assets/TrimMenu-Dl9ajczS.js","assets/ValidationModal-BnHg5nfe.js","assets/WatchParty-DUf8YT7R.js","assets/WatchPartyMenu-BZTJ8lQJ.js","assets/WatermarkMenu-T9r9NVZA.js","assets/WhisperWorker-C7rFVe6W.js","assets/coi-BtHHYjPU.js","assets/coi-DgKzoTlh.css","assets/createPlayer-BmLwTbcf.js","assets/dashboard-B1_zEZEE.css","assets/dashboard-DREV654z.js","assets/detection-BuqhgWVp.js","assets/embed-DMyh_Y1E.js","assets/html-DFFdFZxp.js","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/media-worker-CenWPqj3.js","assets/mediabunny-aac-encoder-BZ1Ho9J7.js","assets/mediabunny-aac-encoder-CAKbzMGE.js","assets/mediabunny-dts-Rk-X9kNv.js","assets/mediabunny-flac-encoder--fBvVlwa.js","assets/mediabunny-flac-encoder-BlwJWwxF.js","assets/mediabunny-mp3-encoder-BAgZ4wsH.js","assets/mediabunny-mp3-encoder-BlSIXefj.js","assets/mediabunny-truehd-bqglLTzC.js","assets/ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm","assets/player-CX-N_mb-.js","assets/player-CeefVdgN.css","assets/preload-helper-BRkTIR73.css","assets/preload-helper-DJtJrJDx.js","assets/reload-on-stale-chunks-BwABXiUX.js","assets/rolldown-runtime-DLP-1RW4.js","assets/sha256-node-TNZ2WHTI-BvRk9kiK.js","assets/sha256-wrapper-DYTB3MXW-CXbZz7_I.js","assets/sprite-DJq0wWlQ.svg","assets/sub-paths-F6TP7MGR-BvRk9kiK.js","assets/watch-DUbCLqCp.js"]};

const SCOPE = self.registration.scope;
const PREFIX = `jj-offline:${SCOPE}:`;
const PRECACHE = `${PREFIX}precache:${BUILD?.id ?? 'dev'}`;
const RUNTIME = `${PREFIX}runtime`;
const HASHED = new Set((BUILD?.files ?? []).map((file) => new URL(file, SCOPE).href));

self.addEventListener('install', () => self.skipWaiting());

/** @type {Promise<void>|null} the precache being stored, in this run of the worker */
let precaching = null;

/**
 * Store the precache in the background. Not part of install or activate:
 * the page waits for the worker to be active (coi.js reloads then, to be
 * isolated), and a few megabytes would hold that reload up while the user is
 * already using the page. Each file on its own, and only those not stored
 * yet: a file that fails (a flaky network) is tried again the next time the
 * worker runs, and the worker stopped halfway picks up where it was.
 */
function ensurePrecached() {
    if (!BUILD) return Promise.resolve();
    const files = BUILD.precache;
    precaching ??= (async () => {
        const cache = await caches.open(PRECACHE);
        await Promise.all(files.map(async (file) => {
            const url = new URL(file, SCOPE).href;
            try {
                if (await cache.match(url)) return;
                const response = await fetch(url, { cache: 'no-cache' });
                if (keepable(response)) await cache.put(url, response);
            } catch { /* tried again the next time the worker runs */ }
        }));
    })();
    return precaching;
}

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        await self.clients.claim();
        if (!BUILD) return;
        // Earlier builds' precaches go; stored files stay while this build
        // still has them (a tool used last week), the rest go.
        for (const name of await caches.keys()) {
            if (name.startsWith(`${PREFIX}precache:`) && name !== PRECACHE) await caches.delete(name);
        }
        const runtime = await caches.open(RUNTIME);
        for (const request of await runtime.keys()) {
            if (isHashedPath(request.url) && !HASHED.has(request.url)) await runtime.delete(request);
        }
    })());
    // Started, not waited for (see ensurePrecached); the page's requests keep
    // the worker running until it is done.
    ensurePrecached();
});

self.addEventListener('fetch', (event) => {
    const req = event.request;

    // Range/`only-if-cached` requests in non-same-origin mode must pass through.
    if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;

    const url = new URL(req.url);

    // Only touch real network (http/https) responses. Never intercept blob:/data:
    // etc. — mediabunny reads video data through those and must not be re-wrapped.
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

    // Cross-origin requests (HF model, CDN wasm, remote video) are left alone;
    // `credentialless` COEP lets them load without CORP headers.
    if (url.origin !== self.location.origin) return;

    event.respondWith(respond(req, url).then(isolated));
    if (BUILD) event.waitUntil(ensurePrecached());
});

/**
 * @param {Request} req
 * @param {URL} url
 * @returns {Promise<Response>}
 */
async function respond(req, url) {
    if (!BUILD || !storable(req, url)) return fetch(req);
    const key = url.href.split('#')[0];
    if (HASHED.has(key)) {
        const hit = await caches.match(key);
        if (hit) return hit;
        const response = await fetch(req);
        if (keepable(response)) await put(key, response.clone());
        return response;
    }
    try {
        const response = await fetch(req);
        if (keepable(response)) await put(key, response.clone());
        return response;
    } catch (error) {
        // Offline: the stored copy, this build's own first (a page stored
        // under an earlier build may name files that are gone). The query is
        // not part of what a file is here: a page asked for with one
        // (player.html?debug=1) is the same page, and the templates are
        // fetched with ?v=<build> only to get past the HTTP cache.
        const options = { ignoreSearch: true };
        // A folder is its index.html: the site's root is the player, stored by that name.
        const page = url.pathname.endsWith('/') ? new URL('index.html', url).href : key;
        const hit = await (await caches.open(PRECACHE)).match(page, options) ?? await caches.match(page, options);
        if (hit) return hit;
        throw error;
    }
}

/**
 * @param {Request} req
 * @param {URL} url
 */
function storable(req, url) {
    if (req.method !== 'GET' || req.headers.has('range')) return false;
    if (!url.href.startsWith(SCOPE)) return false;
    const path = url.href.slice(SCOPE.length).split(/[?#]/)[0];
    if (path.startsWith('previews/')) return false;
    if (path === 'version.json' || path === 'sw.js') return false;
    return !/\.(mp4|map)$/i.test(path);
}

/**
 * A response worth storing: a whole same-origin one. A redirected one would
 * be refused when it answered a page load.
 * @param {Response} response
 */
function keepable(response) {
    return response.ok && response.type === 'basic' && !response.redirected && response.status === 200;
}

/** A file the build names with a content hash (assets/name-HASH.ext). */
function isHashedPath(href) {
    return /\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/i.test(href.split(/[?#]/)[0]);
}

/**
 * @param {string} key
 * @param {Response} response
 */
async function put(key, response) {
    try {
        await (await caches.open(RUNTIME)).put(key, response);
    } catch { /* storage full: served from the network as before */ }
}

/**
 * The response with the isolation headers. Redirects and opaque responses
 * cannot be rebuilt, so they pass as they are.
 * @param {Response} res
 */
function isolated(res) {
    if (res.status === 0 || res.type === 'opaqueredirect' || res.type === 'opaque') return res;
    const headers = new Headers(res.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
