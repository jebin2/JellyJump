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
const BUILD = {"id":"pr127-1f0a8653","precache":["assets/DecorationLayer-jnsTRBo7.js","assets/DiagnosticsView-B3rbI9-A.js","assets/ErrorReporter-C-9whD-l.js","assets/ErrorReporter-CkkKVcRy.css","assets/JobQueue-B0vD9wFQ.js","assets/Logger-Csw73IdG.js","assets/MetadataService-BnMbQP8d.js","assets/Metrics-BvVG6ZZO.js","assets/Modal-X4Dj0iXZ.js","assets/OverlayCompositor-BtwOuI2e.js","assets/PieceStoreWorker-B5EsCZLn.js","assets/Playlist-BRaCi-iw.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/StreamDetector-JfhcuJ0M.js","assets/Templates-DuKuTQ0b.js","assets/WatchParty-D7cwp4gF.js","assets/coi-DH6M33kZ.js","assets/coi-DgKzoTlh.css","assets/createPlayer-CrdvoQps.js","assets/dashboard-CV4EScCw.css","assets/dashboard-OlSrKVKC.js","assets/html-BLzzGjX8.js","assets/icons/jelly_jump_logo.png","assets/icons/sprite.svg","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/js/lib/gif.worker.js","assets/mediabunny-dts-C8M0oQI5.js","assets/mediabunny-truehd-BRhm-I9f.js","assets/player-BkbowUBs.css","assets/player-fbNGQ6PO.js","assets/preload-helper-B8YEJJ5A.css","assets/preload-helper-qai7ov5E.js","assets/reload-on-stale-chunks-Ba5VYi4z.js","assets/rolldown-runtime-CEoa-xHZ.js","assets/templates/player-templates.html","assets/templates/playlist-templates.html","assets/templates/screenshot-templates.html","dashboard.html","favicon.ico","icon-192.png","icon-512.png","index.html","manifest.json","player.html"],"files":["assets/AudioVisualizer-CIR_94-N.js","assets/BlurMenu-CKgJDm7B.js","assets/BoxEditorUtils-B_XI4FH-.js","assets/CancellableJob-ByflDUcC.js","assets/CombineAVMenu-CP6d2f5X.js","assets/ConfirmDialog-QdJ6xU5P.js","assets/ConvertMenu-DRE2UYJM.js","assets/CropMenu-g3-jHvgm.js","assets/CustomDropdown-Cs7Q8MM2.js","assets/CutDetectionMenu-CYGx6-PL.js","assets/DecorationLayer-jnsTRBo7.js","assets/DiagnosticsView-B3rbI9-A.js","assets/EncryptMenu-CYblsWHE.js","assets/ErrorReporter-C-9whD-l.js","assets/ErrorReporter-CkkKVcRy.css","assets/ExportMenu-CzX0XsWn.js","assets/FileBlob-7MRLQ6TG-BvRk9kiK.js","assets/GifMenu-BgPL7mmx.js","assets/InfoMenu-BSXDy4QP.js","assets/JobQueue-B0vD9wFQ.js","assets/Logger-Csw73IdG.js","assets/MediaProcessor-D9VNkn9s.js","assets/MenuJob-D27A9SrD.js","assets/MergeMenu-CxsTyFDO.js","assets/MetadataService-BnMbQP8d.js","assets/Metrics-BvVG6ZZO.js","assets/Modal-X4Dj0iXZ.js","assets/MotionDetectionMenu-C34e0Hs4.js","assets/MultiCutMenu-Bk1Q2ClB.js","assets/OptimizeMenu-CwlAA22o.js","assets/OverlayCompositor-BtwOuI2e.js","assets/PieceStoreWorker-B5EsCZLn.js","assets/PlatformCrypto-DYXNwYt8.js","assets/Playlist-BRaCi-iw.js","assets/PreviewPlayer-C4lUVsTQ.js","assets/RecordMenu-BIdCcdM_.js","assets/RemoveBackgroundMenu-C_AxQulS.js","assets/ResizeMenu-ft7vaHLc.js","assets/RotateMenu-k7zti_R1.js","assets/ScreenRecorderMenu-DUQz2AWh.js","assets/ShareMenu--DaTigD2.js","assets/ShareState-CPua2zks.js","assets/SidebarToggle-WKaEJQy6.js","assets/SlideshowMenu-Bp_Gcb1X.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/SpeedReverseMenu-CO4MwR7a.js","assets/StreamDetector-JfhcuJ0M.js","assets/SubtitleConverter-DGtgNNM5.js","assets/SubtitleGenerator-BjJKEkcF.js","assets/Templates-DuKuTQ0b.js","assets/ToolsMenu-CBnZ_AiX.js","assets/TrackManagerMenu-DClyxJzG.js","assets/TrimMenu-DUECA5dx.js","assets/ValidationModal-DxwlAL7n.js","assets/WatchParty-D7cwp4gF.js","assets/WatchPartyMenu-B2jxpUPw.js","assets/WatermarkMenu-CEL3N3Is.js","assets/WhisperWorker-D_y01kRL.js","assets/coi-DH6M33kZ.js","assets/coi-DgKzoTlh.css","assets/createPlayer-CrdvoQps.js","assets/dashboard-CV4EScCw.css","assets/dashboard-OlSrKVKC.js","assets/detection-DOVy_99Z.js","assets/embed-Bq817GTl.js","assets/html-BLzzGjX8.js","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/media-worker-9M2DxkOZ.js","assets/mediabunny-aac-encoder-B0a1_z90.js","assets/mediabunny-aac-encoder-CPFOuBRQ.js","assets/mediabunny-dts-C8M0oQI5.js","assets/mediabunny-flac-encoder-BffLrCYc.js","assets/mediabunny-flac-encoder-bGDSxSVR.js","assets/mediabunny-mp3-encoder-B_vFHmKg.js","assets/mediabunny-mp3-encoder-tiXxJPvM.js","assets/mediabunny-truehd-BRhm-I9f.js","assets/ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm","assets/player-BkbowUBs.css","assets/player-fbNGQ6PO.js","assets/preload-helper-B8YEJJ5A.css","assets/preload-helper-qai7ov5E.js","assets/reload-on-stale-chunks-Ba5VYi4z.js","assets/rolldown-runtime-CEoa-xHZ.js","assets/sha256-node-TNZ2WHTI-BvRk9kiK.js","assets/sha256-wrapper-DYTB3MXW-BiAm_zHy.js","assets/sprite-DJq0wWlQ.svg","assets/sub-paths-F6TP7MGR-BvRk9kiK.js","assets/watch-MuyoPXSS.js"]};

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
