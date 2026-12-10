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
const BUILD = {"id":"pr158-3dd89705","precache":["assets/DecorationLayer-CmyenF8t.js","assets/DiagnosticsView-B21if0_q.js","assets/ErrorReporter-CLck95ay.js","assets/ErrorReporter-CkkKVcRy.css","assets/JobQueue-CHRFknJZ.js","assets/Metrics-w_iKZAeB.js","assets/Modal-CbFTnLWH.js","assets/OverlayCompositor-DyThH_hl.js","assets/PieceStoreWorker-CoFMm2nj.js","assets/PlayerUIUpdates-cubn41An.js","assets/Playlist-D0I51wzh.js","assets/Settings-CBP-6m4Z.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/WatchParty-BfLycGYf.js","assets/coi-DNFx_yN2.js","assets/coi-DgKzoTlh.css","assets/createPlayer-CV5iJXUM.js","assets/dashboard-B1_zEZEE.css","assets/dashboard-CRXaDKqx.js","assets/html-DFFdFZxp.js","assets/icons/jelly_jump_logo.png","assets/icons/sprite.svg","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/js/lib/gif.worker.js","assets/mediabunny-Cj7PYtKa.js","assets/mediabunny-ac3-CeFwRXAW.js","assets/mediabunny-dts-B-fgueUW.js","assets/mediabunny-prores-CUI7zW_q.js","assets/mediabunny-truehd-D8lL3mZn.js","assets/player-_sWS152y.js","assets/player-e2F7owzc.css","assets/preload-helper-CyUX4WUw.js","assets/preload-helper-rskT_DQl.css","assets/reload-on-stale-chunks-DqqzhDRY.js","assets/rolldown-runtime-I1t7kcUN.js","assets/rolldown-runtime-P3Pd_6ND.js","assets/templates/player-templates.html","assets/templates/playlist-templates.html","assets/templates/screenshot-templates.html","dashboard.html","favicon.ico","icon-192.png","icon-512.png","index.html","manifest.json","player.html"],"files":["assets/AudioVisualizer-VwdXv4QL.js","assets/BlurMenu-DQX54xMN.js","assets/BoxEditorUtils-sS8LSvKh.js","assets/CancellableJob-BymK-e9-.js","assets/CombineAVMenu-D01O7bdD.js","assets/ConfirmDialog-BreMlinN.js","assets/ConvertMenu-D-c5BAvi.js","assets/CropMenu-D0Sdxn53.js","assets/CustomDropdown-CVU7lC-h.js","assets/CutDetectionMenu-5zevAaUj.js","assets/DecorationLayer-CmyenF8t.js","assets/DiagnosticsView-B21if0_q.js","assets/EmojiData-BlruBub5.js","assets/EmojiFluentMap-9PoH907x.js","assets/EncryptMenu-D6w88P1w.js","assets/ErrorReporter-CLck95ay.js","assets/ErrorReporter-CkkKVcRy.css","assets/ExportMenu-Dzl-MFL-.js","assets/FaceTracker-DhjMO18M.js","assets/FaceWorker-kM99XEJX.js","assets/FileBlob-7MRLQ6TG-BvRk9kiK.js","assets/GifMenu-DyfdQtbg.js","assets/InfoMenu-DM4ruhPv.js","assets/JobQueue-CHRFknJZ.js","assets/MediaProcessor-CETEkM8Y.js","assets/MenuJob-DBL6QEsL.js","assets/MergeMenu-hmOAy2-g.js","assets/Metrics-w_iKZAeB.js","assets/Modal-CbFTnLWH.js","assets/MotionDetectionMenu-DNdjtUVG.js","assets/MoveButtons-OlolziKG.js","assets/MultiCutMenu-BppHSQ8r.js","assets/OptimizeMenu-CEFI7OyI.js","assets/OverlayCompositor-DyThH_hl.js","assets/PieceStoreWorker-CoFMm2nj.js","assets/PlatformCrypto-BrGOENBe.js","assets/PlayerUIUpdates-cubn41An.js","assets/Playlist-D0I51wzh.js","assets/PreviewPlayer-lziSFmtt.js","assets/RecordMenu-B1tpovhU.js","assets/RemoveBackgroundMenu-BQr81iF1.js","assets/ResizeMenu-BWFzYJX7.js","assets/RotateMenu-DlynPNh7.js","assets/ScreenRecorderMenu-B9SkfnAf.js","assets/Settings-CBP-6m4Z.js","assets/ShareMenu-DOuHDE98.js","assets/ShareState-la_Ph21E.js","assets/SidebarToggle-Dejos0em.js","assets/SlideshowMenu-ug87Y_9P.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/SpeedReverseMenu-C4aI8hmx.js","assets/SubtitleConverter-CABUu5L9.js","assets/SubtitleGenerator-UpuYF2gL.js","assets/ToolsMenu-DvZYNJwU.js","assets/TrackManagerMenu-COFJHOGi.js","assets/TrimMenu-DmB-cANX.js","assets/ValidationModal-Drof4s__.js","assets/WatchParty-BfLycGYf.js","assets/WatchPartyMenu-C5C0yNmG.js","assets/WatermarkMenu-WeleH2r_.js","assets/WhisperWorker-C7rFVe6W.js","assets/blaze_face_short_range-CYqvruwv.tflite","assets/coi-DNFx_yN2.js","assets/coi-DgKzoTlh.css","assets/createPlayer-CV5iJXUM.js","assets/dashboard-B1_zEZEE.css","assets/dashboard-CRXaDKqx.js","assets/detection-ATxXsUE6.js","assets/embed-Cle1F6OM.js","assets/gif-BbM-xkpy.js","assets/html-DFFdFZxp.js","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/media-worker-DuQQsuvA.js","assets/mediabunny-Cj7PYtKa.js","assets/mediabunny-aac-encoder-CcQMwHY0.js","assets/mediabunny-ac3-CeFwRXAW.js","assets/mediabunny-dts-B-fgueUW.js","assets/mediabunny-flac-encoder-DE0RxpnU.js","assets/mediabunny-mp3-encoder-PIALwwvD.js","assets/mediabunny-prores-CUI7zW_q.js","assets/mediabunny-truehd-D8lL3mZn.js","assets/ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm","assets/player-_sWS152y.js","assets/player-e2F7owzc.css","assets/preload-helper-CyUX4WUw.js","assets/preload-helper-rskT_DQl.css","assets/reload-on-stale-chunks-DqqzhDRY.js","assets/rolldown-runtime-I1t7kcUN.js","assets/rolldown-runtime-P3Pd_6ND.js","assets/sha256-node-TNZ2WHTI-BvRk9kiK.js","assets/sha256-wrapper-DYTB3MXW-CXbZz7_I.js","assets/sprite-DJq0wWlQ.svg","assets/sub-paths-F6TP7MGR-BvRk9kiK.js","assets/vision_wasm_module_internal-BfM4hauK.wasm","assets/vision_wasm_module_internal-CGCZB7Rg.js","assets/watch-l1PHl124.js"]};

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
