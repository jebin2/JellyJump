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
const BUILD = {"id":"pr162-f6b810f3","precache":["assets/DecorationLayer-C1thkiFi.js","assets/DiagnosticsView-Bffmaqr6.js","assets/ErrorReporter-CkkKVcRy.css","assets/ErrorReporter-DoxuvECR.js","assets/JobQueue-B3Vge3y5.js","assets/Metrics-w_iKZAeB.js","assets/Modal-C76OOLAY.js","assets/OverlayCompositor-C4A9x3FI.js","assets/PieceStoreWorker-CoFMm2nj.js","assets/PlayerUIUpdates-PXLxp-uO.js","assets/Playlist-BWZQtVFK.js","assets/Settings-uqD-C9_h.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/WatchParty-aM3Ibiqh.js","assets/coi-DSgdz8CX.js","assets/coi-DgKzoTlh.css","assets/createPlayer-DXIocLEx.js","assets/dashboard-B1_zEZEE.css","assets/dashboard-nBsOCcTR.js","assets/html-DFFdFZxp.js","assets/icons/jelly_jump_logo.png","assets/icons/sprite.svg","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/js/lib/gif.worker.js","assets/mediabunny-Cj7PYtKa.js","assets/mediabunny-ac3-CeFwRXAW.js","assets/mediabunny-dts-B-fgueUW.js","assets/mediabunny-prores-CUI7zW_q.js","assets/mediabunny-truehd-D8lL3mZn.js","assets/player-COrSs0ob.js","assets/player-e2F7owzc.css","assets/preload-helper-Bb7VqYh9.js","assets/preload-helper-xvaZsz8j.css","assets/reload-on-stale-chunks-BCxJRf3G.js","assets/rolldown-runtime-I1t7kcUN.js","assets/rolldown-runtime-P3Pd_6ND.js","assets/templates/player-templates.html","assets/templates/playlist-templates.html","assets/templates/screenshot-templates.html","dashboard.html","favicon.ico","icon-192.png","icon-512.png","index.html","manifest.json","player.html"],"files":["assets/AudioVisualizer-CAbMmTEr.js","assets/BlurMenu-tAmsLI9I.js","assets/BoxEditorUtils-sS8LSvKh.js","assets/CancellableJob-BDZZo7SU.js","assets/CombineAVMenu-CAm7zVuE.js","assets/ConfirmDialog-DQi8FfHq.js","assets/ConvertMenu-Bwn9kPqw.js","assets/CropMenu-5XhT6p8P.js","assets/CustomDropdown-CVU7lC-h.js","assets/CutDetectionMenu-3_luhDxe.js","assets/DecorationLayer-C1thkiFi.js","assets/DiagnosticsView-Bffmaqr6.js","assets/EmojiData-BlruBub5.js","assets/EmojiFluentMap-9PoH907x.js","assets/EncryptMenu-D9C4r9-S.js","assets/ErrorReporter-CkkKVcRy.css","assets/ErrorReporter-DoxuvECR.js","assets/ExportMenu-CpqGcTHK.js","assets/FaceTracker-DhjMO18M.js","assets/FaceWorker-kM99XEJX.js","assets/FileBlob-7MRLQ6TG-BvRk9kiK.js","assets/GifMenu-CqccYblw.js","assets/InfoMenu-B_yAmsJv.js","assets/JobQueue-B3Vge3y5.js","assets/MediaProcessor-CEeJkLvM.js","assets/MenuJob-yXLBYVNb.js","assets/MergeMenu-CuR4h4q8.js","assets/Metrics-w_iKZAeB.js","assets/Modal-C76OOLAY.js","assets/MotionDetectionMenu-CLNNv3rc.js","assets/MoveButtons-OlolziKG.js","assets/MultiCutMenu-B4GyOyjm.js","assets/OptimizeMenu-CvTnurLj.js","assets/OverlayCompositor-C4A9x3FI.js","assets/PieceStoreWorker-CoFMm2nj.js","assets/PlatformCrypto-DKapwuJ6.js","assets/PlayerUIUpdates-PXLxp-uO.js","assets/Playlist-BWZQtVFK.js","assets/PreviewPlayer-lziSFmtt.js","assets/RecordMenu-iL6-M33j.js","assets/RemoveBackgroundMenu-BudTdJD2.js","assets/ResizeMenu-ywXRyquj.js","assets/RotateMenu-Bb8mTUwt.js","assets/ScreenRecorderMenu-B_DUwFkd.js","assets/Settings-uqD-C9_h.js","assets/ShareMenu-DfdnMf0B.js","assets/ShareState-2aGkqgnU.js","assets/SidebarToggle-DchPPx_a.js","assets/SlideshowMenu-1vCOxbmy.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/SpeedReverseMenu-DyMX6NcT.js","assets/SubtitleConverter-CABUu5L9.js","assets/SubtitleGenerator-BMPWFL4S.js","assets/ToolsMenu-5MZJDBjZ.js","assets/TrackManagerMenu-BguXMVhi.js","assets/TrimMenu-Ci7OaTMe.js","assets/ValidationModal-DMn-6lJ_.js","assets/WatchParty-aM3Ibiqh.js","assets/WatchPartyMenu-BdpngFtE.js","assets/WatermarkMenu-eomNPhaP.js","assets/WhisperWorker-C7rFVe6W.js","assets/blaze_face_short_range-CYqvruwv.tflite","assets/coi-DSgdz8CX.js","assets/coi-DgKzoTlh.css","assets/createPlayer-DXIocLEx.js","assets/dashboard-B1_zEZEE.css","assets/dashboard-nBsOCcTR.js","assets/detection-CYO7suUa.js","assets/embed-B3CuTHL3.js","assets/gif-BbM-xkpy.js","assets/html-DFFdFZxp.js","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/media-worker-DgAdLJVC.js","assets/mediabunny-Cj7PYtKa.js","assets/mediabunny-aac-encoder-CcQMwHY0.js","assets/mediabunny-ac3-CeFwRXAW.js","assets/mediabunny-dts-B-fgueUW.js","assets/mediabunny-flac-encoder-DE0RxpnU.js","assets/mediabunny-mp3-encoder-PIALwwvD.js","assets/mediabunny-prores-CUI7zW_q.js","assets/mediabunny-truehd-D8lL3mZn.js","assets/ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm","assets/player-COrSs0ob.js","assets/player-e2F7owzc.css","assets/preload-helper-Bb7VqYh9.js","assets/preload-helper-xvaZsz8j.css","assets/reload-on-stale-chunks-BCxJRf3G.js","assets/rolldown-runtime-I1t7kcUN.js","assets/rolldown-runtime-P3Pd_6ND.js","assets/sha256-node-TNZ2WHTI-BvRk9kiK.js","assets/sha256-wrapper-DYTB3MXW-CXbZz7_I.js","assets/sprite-DJq0wWlQ.svg","assets/sub-paths-F6TP7MGR-BvRk9kiK.js","assets/vision_wasm_module_internal-BfM4hauK.wasm","assets/vision_wasm_module_internal-CGCZB7Rg.js","assets/watch-DL03Idd6.js"]};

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
