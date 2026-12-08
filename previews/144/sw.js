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
const BUILD = {"id":"pr144-af41ee51","precache":["assets/DecorationLayer-Dp43qIDq.js","assets/DiagnosticsView-BDMz49pk.js","assets/ErrorReporter-BcdJV84I.js","assets/ErrorReporter-CkkKVcRy.css","assets/JobQueue-BV_wzdZs.js","assets/Metrics-ouiUndF_.js","assets/Modal-fKVGGvxl.js","assets/OverlayCompositor-DkCJHGuN.js","assets/PieceStoreWorker-CoFMm2nj.js","assets/PlayerUIUpdates-BCMZIQAc.js","assets/Playlist-CysjknOg.js","assets/Settings-L0Qt3ygM.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/WatchParty-DL-1NR1p.js","assets/coi-DgKzoTlh.css","assets/coi-kV4Afblj.js","assets/createPlayer-IdhO9STF.js","assets/dashboard-B1_zEZEE.css","assets/dashboard-Dmk5SI3X.js","assets/html-DFFdFZxp.js","assets/icons/jelly_jump_logo.png","assets/icons/sprite.svg","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/js/lib/gif.worker.js","assets/mediabunny-dts-D-a-iNyz.js","assets/mediabunny-truehd-BVe6D75X.js","assets/player-BuD-TvQB.js","assets/player-CeefVdgN.css","assets/preload-helper-BRkTIR73.css","assets/preload-helper-DJtJrJDx.js","assets/reload-on-stale-chunks-BX09oGV0.js","assets/rolldown-runtime-DLP-1RW4.js","assets/templates/player-templates.html","assets/templates/playlist-templates.html","assets/templates/screenshot-templates.html","dashboard.html","favicon.ico","icon-192.png","icon-512.png","index.html","manifest.json","player.html"],"files":["assets/AudioVisualizer-Cjur697x.js","assets/BlurMenu-CI4Q9Vv2.js","assets/BoxEditorUtils-sS8LSvKh.js","assets/CancellableJob-CjHXv9-m.js","assets/CombineAVMenu-D_4E-4yb.js","assets/ConfirmDialog-Dh7DIkaB.js","assets/ConvertMenu-CwZkZroi.js","assets/CropMenu-B4wkEKvV.js","assets/CustomDropdown-CVU7lC-h.js","assets/CutDetectionMenu-Cyjp9RR-.js","assets/DecorationLayer-Dp43qIDq.js","assets/DiagnosticsView-BDMz49pk.js","assets/EncryptMenu-Gi5HGIn4.js","assets/ErrorReporter-BcdJV84I.js","assets/ErrorReporter-CkkKVcRy.css","assets/ExportMenu-CVpiyZDw.js","assets/FileBlob-7MRLQ6TG-BvRk9kiK.js","assets/GifMenu-B6yy0MRA.js","assets/InfoMenu-Cj5m6S9I.js","assets/JobQueue-BV_wzdZs.js","assets/MediaProcessor-Bwznm1Ei.js","assets/MenuJob-jxwcDLeI.js","assets/MergeMenu-DX3APFo8.js","assets/Metrics-ouiUndF_.js","assets/Modal-fKVGGvxl.js","assets/MotionDetectionMenu-D6oq1Eyg.js","assets/MoveButtons-OlolziKG.js","assets/MultiCutMenu-BEPzTXy0.js","assets/OptimizeMenu-BvdHyWOG.js","assets/OverlayCompositor-DkCJHGuN.js","assets/PieceStoreWorker-CoFMm2nj.js","assets/PlatformCrypto-Deg9s_m8.js","assets/PlayerUIUpdates-BCMZIQAc.js","assets/Playlist-CysjknOg.js","assets/PreviewPlayer-lziSFmtt.js","assets/RecordMenu-C4zAXzC8.js","assets/RemoveBackgroundMenu-C7AI7g3O.js","assets/ResizeMenu-BoqTmxFQ.js","assets/RotateMenu-BYX8zoKN.js","assets/ScreenRecorderMenu-Kzi06gGM.js","assets/Settings-L0Qt3ygM.js","assets/ShareMenu-Bsdu2D_u.js","assets/ShareState-CKccL9eR.js","assets/SidebarToggle-BaSEcOaK.js","assets/SlideshowMenu-CW64ONqd.js","assets/SpaceGrotesk-Bold-Bx5ssXV-.ttf","assets/SpaceGrotesk-Medium-DnsmCY5X.ttf","assets/SpaceGrotesk-Regular-DpFQlKNO.ttf","assets/SpaceGrotesk-SemiBold-DjqJml4C.ttf","assets/SpaceMono-Bold-Ca3FXji2.ttf","assets/SpaceMono-Regular-CWgeSjJ4.ttf","assets/SpeedReverseMenu-dpq4UCo3.js","assets/SubtitleConverter-uKUGhBrD.js","assets/SubtitleGenerator-BYhM__TF.js","assets/ToolsMenu-Boko9Vu3.js","assets/TrackManagerMenu-BtLOgF2R.js","assets/TrimMenu-rg503XFg.js","assets/ValidationModal-BDHAd8F9.js","assets/WatchParty-DL-1NR1p.js","assets/WatchPartyMenu-B44AihjL.js","assets/WatermarkMenu-C1jtOe9V.js","assets/WhisperWorker-C7rFVe6W.js","assets/coi-DgKzoTlh.css","assets/coi-kV4Afblj.js","assets/createPlayer-IdhO9STF.js","assets/dashboard-B1_zEZEE.css","assets/dashboard-Dmk5SI3X.js","assets/detection-CbjuFhEz.js","assets/embed-Bgakge10.js","assets/html-DFFdFZxp.js","assets/jelly_jump_logo-jF-iEcbg.gif","assets/jelly_jump_logo-qiMeMAa9.png","assets/jelly_play-BM5NAVCG.webp","assets/media-worker-Dt3YGQah.js","assets/mediabunny-aac-encoder-B-GeBGRX.js","assets/mediabunny-aac-encoder-bmoidKio.js","assets/mediabunny-dts-D-a-iNyz.js","assets/mediabunny-flac-encoder-B0JOfg-n.js","assets/mediabunny-flac-encoder-D3L0YzpR.js","assets/mediabunny-mp3-encoder-DlzXBgyT.js","assets/mediabunny-mp3-encoder-g7YttgOZ.js","assets/mediabunny-truehd-BVe6D75X.js","assets/ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm","assets/player-BuD-TvQB.js","assets/player-CeefVdgN.css","assets/preload-helper-BRkTIR73.css","assets/preload-helper-DJtJrJDx.js","assets/reload-on-stale-chunks-BX09oGV0.js","assets/rolldown-runtime-DLP-1RW4.js","assets/sha256-node-TNZ2WHTI-BvRk9kiK.js","assets/sha256-wrapper-DYTB3MXW-CXbZz7_I.js","assets/sprite-DJq0wWlQ.svg","assets/sub-paths-F6TP7MGR-BvRk9kiK.js","assets/watch-BpJnvERV.js"]};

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
