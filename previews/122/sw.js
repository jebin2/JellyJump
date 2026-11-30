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
const BUILD = {"id":"pr122-20c0b1d6","precache":["assets/DecorationLayer-CN_nKroq.js","assets/DiagnosticsView-D94tpotH.js","assets/ErrorReporter-BaVQay44.js","assets/ErrorReporter-CkkKVcRy.css","assets/JobQueue-CMxM6f1K.js","assets/Logger-DLY377-8.js","assets/MetadataService-CplKRMmh.js","assets/Metrics-BvVG6ZZO.js","assets/Modal-DfNejKuF.js","assets/OverlayCompositor-BYRrg8U4.js","assets/PieceStoreWorker-B5EsCZLn.js","assets/Playlist-wzgtl4ob.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/StreamDetector-3W-bWTV_.js","assets/Templates-DuKuTQ0b.js","assets/WatchParty-CT65BYBt.js","assets/coi-BETsJV49.js","assets/coi-DgKzoTlh.css","assets/createPlayer-CvIXxdTg.js","assets/dashboard-CV4EScCw.css","assets/dashboard-qefu0KP-.js","assets/html-BLzzGjX8.js","assets/icons/jelly_jump_logo.png","assets/icons/sprite.svg","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/js/lib/gif.worker.js","assets/mediabunny-dts-cqKxgGQJ.js","assets/mediabunny-truehd-bOY260d4.js","assets/player-BkbowUBs.css","assets/player-DnrknqN2.js","assets/preload-helper-B8YEJJ5A.css","assets/preload-helper-qai7ov5E.js","assets/reload-on-stale-chunks-CvSg50Ut.js","assets/rolldown-runtime-CEoa-xHZ.js","assets/templates/player-templates.html","assets/templates/playlist-templates.html","assets/templates/screenshot-templates.html","dashboard.html","favicon.ico","icon-192.png","icon-512.png","index.html","manifest.json","player.html"],"files":["assets/AudioVisualizer-2v6RbTIs.js","assets/BlurMenu-DwcCLAKm.js","assets/BoxEditorUtils-B_XI4FH-.js","assets/CancellableJob-DrFVqIMM.js","assets/CombineAVMenu-DJ7DSBWK.js","assets/ConfirmDialog-D3PvwBx9.js","assets/ConvertMenu-DCukPhg1.js","assets/CropMenu-B7Tjce6o.js","assets/CustomDropdown-Cs7Q8MM2.js","assets/CutDetectionMenu-BIopULsy.js","assets/DecorationLayer-CN_nKroq.js","assets/DiagnosticsView-D94tpotH.js","assets/EncryptMenu-DQbcQLSV.js","assets/ErrorReporter-BaVQay44.js","assets/ErrorReporter-CkkKVcRy.css","assets/ExportMenu-BP5FDxs5.js","assets/FileBlob-7MRLQ6TG-BvRk9kiK.js","assets/GifMenu-DVapZGrS.js","assets/InfoMenu-DF1Ui894.js","assets/JobQueue-CMxM6f1K.js","assets/Logger-DLY377-8.js","assets/MediaProcessor-BFBXuAcP.js","assets/MenuJob-B3l5K370.js","assets/MergeMenu-CO76e4jI.js","assets/MetadataService-CplKRMmh.js","assets/Metrics-BvVG6ZZO.js","assets/Modal-DfNejKuF.js","assets/MotionDetectionMenu-O_KBgJM6.js","assets/MultiCutMenu-DAoLpfO_.js","assets/OptimizeMenu-BJ3M8Cn3.js","assets/OverlayCompositor-BYRrg8U4.js","assets/PieceStoreWorker-B5EsCZLn.js","assets/PlatformCrypto-BDHEVV2t.js","assets/Playlist-wzgtl4ob.js","assets/PreviewPlayer-C4lUVsTQ.js","assets/RecordMenu-CQaU6pj7.js","assets/RemoveBackgroundMenu-pXypMZh1.js","assets/ResizeMenu-Cy4sltNW.js","assets/RotateMenu-B_PqA2N1.js","assets/ScreenRecorderMenu-5tpGB22j.js","assets/ShareMenu-B0lbChAW.js","assets/ShareState-Tmp9GWfs.js","assets/SidebarToggle-B-6RJOjE.js","assets/SlideshowMenu-oBddXOMT.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/SpeedReverseMenu-hL8s80hv.js","assets/StreamDetector-3W-bWTV_.js","assets/SubtitleConverter-DGtgNNM5.js","assets/SubtitleGenerator-DPjU2K0n.js","assets/Templates-DuKuTQ0b.js","assets/ToolsMenu-DlAd6YkT.js","assets/TrackManagerMenu-CVsOdmZq.js","assets/TrimMenu-DvMffwUP.js","assets/ValidationModal-DxwlAL7n.js","assets/WatchParty-CT65BYBt.js","assets/WatchPartyMenu-C4noNaep.js","assets/WatermarkMenu-DlyUyp_v.js","assets/WhisperWorker-D_y01kRL.js","assets/coi-BETsJV49.js","assets/coi-DgKzoTlh.css","assets/createPlayer-CvIXxdTg.js","assets/dashboard-CV4EScCw.css","assets/dashboard-qefu0KP-.js","assets/detection-OfbkIyPX.js","assets/embed-9jIQWVFU.js","assets/html-BLzzGjX8.js","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/media-worker-D3d1UwKj.js","assets/mediabunny-aac-encoder-BVVOMiQJ.js","assets/mediabunny-aac-encoder-eQZ7z7S-.js","assets/mediabunny-dts-cqKxgGQJ.js","assets/mediabunny-flac-encoder-BKWJJKQM.js","assets/mediabunny-flac-encoder-DH1omHLj.js","assets/mediabunny-mp3-encoder-BQxcz2cH.js","assets/mediabunny-mp3-encoder-Bm99pJ1V.js","assets/mediabunny-truehd-bOY260d4.js","assets/ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm","assets/player-BkbowUBs.css","assets/player-DnrknqN2.js","assets/preload-helper-B8YEJJ5A.css","assets/preload-helper-qai7ov5E.js","assets/reload-on-stale-chunks-CvSg50Ut.js","assets/rolldown-runtime-CEoa-xHZ.js","assets/sha256-node-TNZ2WHTI-BvRk9kiK.js","assets/sha256-wrapper-DYTB3MXW-BiAm_zHy.js","assets/sprite-DJq0wWlQ.svg","assets/sub-paths-F6TP7MGR-BvRk9kiK.js","assets/watch-BdX3Sy1B.js"]};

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
