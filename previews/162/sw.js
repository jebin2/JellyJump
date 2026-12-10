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
const BUILD = {"id":"pr162-d7ac19c5","precache":["assets/DecorationLayer-DVTQdkXe.js","assets/DiagnosticsView-C9iRwi8N.js","assets/ErrorReporter-CBnfkIBo.js","assets/ErrorReporter-CkkKVcRy.css","assets/JobQueue-DYzsqhGl.js","assets/Metrics-w_iKZAeB.js","assets/Modal-BuCqCGad.js","assets/OverlayCompositor-BUiUZPBf.js","assets/PieceStoreWorker-CoFMm2nj.js","assets/PlayerUIUpdates-mg1EyJuG.js","assets/Playlist-gXS_oeW-.js","assets/Settings-diHbXefr.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/WatchParty-D8Gp-gZH.js","assets/coi-DLFHOR0D.js","assets/coi-DgKzoTlh.css","assets/createPlayer-CakcjQQO.js","assets/dashboard-B1_zEZEE.css","assets/dashboard-CcevMWvU.js","assets/html-DFFdFZxp.js","assets/icons/jelly_jump_logo.png","assets/icons/sprite.svg","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/js/lib/gif.worker.js","assets/mediabunny-Cj7PYtKa.js","assets/mediabunny-ac3-CeFwRXAW.js","assets/mediabunny-dts-B-fgueUW.js","assets/mediabunny-prores-CUI7zW_q.js","assets/mediabunny-truehd-D8lL3mZn.js","assets/player-CTgdXHoJ.js","assets/player-e2F7owzc.css","assets/preload-helper-Bb7VqYh9.js","assets/preload-helper-xvaZsz8j.css","assets/reload-on-stale-chunks-CKPFv5LI.js","assets/rolldown-runtime-I1t7kcUN.js","assets/rolldown-runtime-P3Pd_6ND.js","assets/templates/player-templates.html","assets/templates/playlist-templates.html","assets/templates/screenshot-templates.html","dashboard.html","favicon.ico","icon-192.png","icon-512.png","index.html","manifest.json","player.html"],"files":["assets/AudioVisualizer-DurvTIgi.js","assets/BlurMenu-Cj13aOTW.js","assets/BoxEditorUtils-sS8LSvKh.js","assets/CancellableJob-4Gnb9b59.js","assets/CombineAVMenu-BvPc_SQH.js","assets/ConfirmDialog-CugRb4Ey.js","assets/ConvertMenu-DW9aWvSP.js","assets/CropMenu-BHfX0lK3.js","assets/CustomDropdown-CVU7lC-h.js","assets/CutDetectionMenu-BpHtY8uv.js","assets/DecorationLayer-DVTQdkXe.js","assets/DiagnosticsView-C9iRwi8N.js","assets/EmojiData-BlruBub5.js","assets/EmojiFluentMap-9PoH907x.js","assets/EncryptMenu-D3YLefE4.js","assets/ErrorReporter-CBnfkIBo.js","assets/ErrorReporter-CkkKVcRy.css","assets/ExportMenu-D1jKJ7Mw.js","assets/FaceTracker-BI-xtn_1.js","assets/FaceWorker-u3RvtM1F.js","assets/FileBlob-7MRLQ6TG-BvRk9kiK.js","assets/GifMenu-BjX8_z39.js","assets/InfoMenu-BfbRz5fu.js","assets/JobQueue-DYzsqhGl.js","assets/MediaProcessor-dEvIEm1v.js","assets/MenuJob-DM1fJmCw.js","assets/MergeMenu-B7dqJunv.js","assets/Metrics-w_iKZAeB.js","assets/Modal-BuCqCGad.js","assets/MotionDetectionMenu-CWngHukn.js","assets/MoveButtons-OlolziKG.js","assets/MultiCutMenu-CJCVF7E4.js","assets/OptimizeMenu-C1W9zNqv.js","assets/OverlayCompositor-BUiUZPBf.js","assets/PieceStoreWorker-CoFMm2nj.js","assets/PlatformCrypto-DgLLtMRi.js","assets/PlayerUIUpdates-mg1EyJuG.js","assets/Playlist-gXS_oeW-.js","assets/PreviewPlayer-lziSFmtt.js","assets/RecordMenu-CZHTB1ae.js","assets/RemoveBackgroundMenu-CLOumkHV.js","assets/ResizeMenu-D97Ig6m-.js","assets/RotateMenu-DRGKBa9e.js","assets/ScreenRecorderMenu-CQmhBtd2.js","assets/Settings-diHbXefr.js","assets/ShareMenu-Df_GWVCY.js","assets/ShareState-BfvlTzbK.js","assets/SidebarToggle-BNDce6l_.js","assets/SlideshowMenu-Cin2-CQH.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/SpeedReverseMenu-C5oyFhNj.js","assets/SubtitleConverter-CABUu5L9.js","assets/SubtitleGenerator-DSdHYzZ4.js","assets/ToolsMenu-DEuH6eR_.js","assets/TrackManagerMenu-BsmF1-mH.js","assets/TrimMenu-DOiJap-d.js","assets/ValidationModal-IX52BG8q.js","assets/WatchParty-D8Gp-gZH.js","assets/WatchPartyMenu-DTDL5uLh.js","assets/WatermarkMenu-B55pMhCq.js","assets/WhisperWorker-C7rFVe6W.js","assets/coi-DLFHOR0D.js","assets/coi-DgKzoTlh.css","assets/createPlayer-CakcjQQO.js","assets/dashboard-B1_zEZEE.css","assets/dashboard-CcevMWvU.js","assets/detection-BGYGsRW1.js","assets/embed-DAeiKybo.js","assets/face_landmarker-y6w30NYK.task","assets/gif-BbM-xkpy.js","assets/html-DFFdFZxp.js","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/media-worker-1QCrgiUE.js","assets/mediabunny-Cj7PYtKa.js","assets/mediabunny-aac-encoder-CcQMwHY0.js","assets/mediabunny-ac3-CeFwRXAW.js","assets/mediabunny-dts-B-fgueUW.js","assets/mediabunny-flac-encoder-DE0RxpnU.js","assets/mediabunny-mp3-encoder-PIALwwvD.js","assets/mediabunny-prores-CUI7zW_q.js","assets/mediabunny-truehd-D8lL3mZn.js","assets/ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm","assets/player-CTgdXHoJ.js","assets/player-e2F7owzc.css","assets/preload-helper-Bb7VqYh9.js","assets/preload-helper-xvaZsz8j.css","assets/reload-on-stale-chunks-CKPFv5LI.js","assets/rolldown-runtime-I1t7kcUN.js","assets/rolldown-runtime-P3Pd_6ND.js","assets/sha256-node-TNZ2WHTI-BvRk9kiK.js","assets/sha256-wrapper-DYTB3MXW-CXbZz7_I.js","assets/sprite-DJq0wWlQ.svg","assets/sub-paths-F6TP7MGR-BvRk9kiK.js","assets/vision_wasm_module_internal-BfM4hauK.wasm","assets/vision_wasm_module_internal-CGCZB7Rg.js","assets/watch-tqhn1hIR.js"]};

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
