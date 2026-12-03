// @ts-check
/**
 * MediaBunny Library Wrapper
 *
 * One set of WebCodecs-based plugins, used identically on desktop and in the
 * browser. Desktop once tried @mediabunny/server (FFmpeg via Node) first; that
 * was removed because it never worked — the package requires its own copy of
 * mediabunny from node_modules, so registering into it left this module's
 * instance untouched, which mediabunny itself reported with a "loaded twice"
 * warning and which the encodable-codec list confirmed was identical before and
 * after the call. It also dragged in node-av, ~170 MB of the desktop installer,
 * to do nothing.
 *
 * What loads when:
 *   eagerly     AC-3 and ProRes decoders — playback needs them the moment a
 *               track is opened.
 *   on demand   the MP3/FLAC/AAC encoders (~1.6 MB) via ensureEncoders(), and
 *               the DTS (~1.6 MB) and TrueHD (~730 KB) decoders via
 *               ensureDecodersFor(). All are awaited by the code that needs
 *               them, so a library with no DTS or TrueHD in it never pays for
 *               those decoders.
 */

import * as MediaBunny from '../../lib/mediabunny.js';
import { registerAc3Decoder } from '../../lib/mediabunny-ac3.js';
import { registerProresDecoder } from '../../lib/mediabunny-prores.js';
import { Logger } from '../utils/Logger.js';
import { installSoftwareFallback } from './VideoDecoderFallback.js';

// Match the project Logger convention: full logs in dev, errors only in production.
if (!Logger.isEnabled()) {
    MediaBunny.Logging.level = MediaBunny.LogLevel.Errors;
}

installSoftwareFallback();
registerAc3Decoder();
registerProresDecoder();

/** @type {Promise<void>|null} */
let encodersPromise = null;
const decoderPromises = new Map();

/**
 * Load and register one on-demand decoder plugin, at most once.
 *
 * A rejected load drops out of the cache so a transient network failure can be
 * retried; a settled one is kept, since registering the same decoder twice
 * achieves nothing.
 * @param {string} name
 * @param {() => Promise<unknown>} load
 */
function ensureDecoder(name, load) {
    let promise = decoderPromises.get(name);
    if (!promise) {
        promise = load().catch((error) => {
            decoderPromises.delete(name);
            throw error;
        });
        decoderPromises.set(name, promise);
    }
    return promise;
}

/**
 * Load and register the DTS decoder.
 *
 * DTS is the audio codec on Blu-ray discs, so it is the primary track on a
 * great many rips, and WebCodecs has no decoder for it — those files played as
 * video with permanent silence unless another audio track happened to be
 * present. Loaded on demand rather than eagerly because the decoder is ~1.6 MB
 * and most libraries never hit a DTS track at all.
 */
export function ensureDtsDecoder() {
    return ensureDecoder('dts', () => import('../../lib/mediabunny-dts.js')
        .then(({ registerDtsDecoder }) => registerDtsDecoder()));
}

/**
 * Load and register the Dolby TrueHD decoder.
 *
 * TrueHD is the other half of Blu-ray audio — where DTS discs carry DTS-HD,
 * Dolby discs carry TrueHD — so it fails in exactly the same way: WebCodecs
 * has no decoder, and the rip plays as video with permanent silence. Same
 * on-demand treatment, and cheaper to load than DTS at ~730 KB.
 */
export function ensureTrueHdDecoder() {
    return ensureDecoder('truehd', () => import('../../lib/mediabunny-truehd.js')
        .then(({ registerTrueHdDecoder }) => registerTrueHdDecoder()));
}

// Codec reported by the library -> name for logs, loader. Checked against every
// track a source opens with, so order and size do not matter.
const ON_DEMAND_DECODERS = [
    { codec: 'dts', label: 'DTS', ensure: ensureDtsDecoder },
    { codec: 'truehd', label: 'TrueHD', ensure: ensureTrueHdDecoder },
];

/**
 * The codec of a track, asked for the way the library wants to be asked.
 *
 * `track.codec` is a synchronous getter that *throws* when the codec is not
 * known yet, which is the case for every HLS track until a segment has been
 * read. Reading it here broke HLS outright: this function runs during setup
 * for every source, so the throw aborted track setup, leaving a stream with
 * no duration and no audio track while video frames still reached the canvas.
 * @param {any} track - a MediaBunny track (vendored, not type-checked)
 * @returns {Promise<string|null>}
 */
export async function codecOf(track) {
    if (!track) return null;
    try {
        if (typeof track.getCodec === 'function') return await track.getCodec();
        return track.codec ?? null;
    } catch {
        // A track that will not say what it is cannot be the one that needs
        // an extra decoder registered for it.
        return null;
    }
}

/**
 * Register any on-demand decoder these tracks need, before asking whether they
 * can be decoded. Answering that question without this reports DTS and TrueHD
 * as undecodable and is self-fulfilling: nothing ever loads the decoder.
 * @param {Array<any>} tracks
 */
export async function ensureDecodersFor(tracks) {
    const codecs = await Promise.all((tracks ?? []).map(codecOf));
    await Promise.all(
        ON_DEMAND_DECODERS
            .filter(({ codec }) => codecs.includes(codec))
            .map(({ label, ensure }) => ensure().catch((/** @type {Error} */ error) => {
                Logger.warn(`[MediaBunny] ${label} decoder failed to load:`, error.message);
            })),
    );
}

/**
 * Load and register the MP3/FLAC/AAC encoder plugins.
 * Must be awaited before any operation that encodes audio.
 *
 * AAC stands in for the whole set: it is the one codec these plugins add that
 * the server backend would also provide, so if it is already encodable the
 * backend is genuinely live and the plugins are redundant.
 */
export function ensureEncoders() {
    if (!encodersPromise) {
        encodersPromise = MediaBunny.canEncodeAudio('aac').then((haveNativeAac) => {
            if (haveNativeAac) {
                Logger.log('[MediaBunny] Native AAC encoder present — skipping browser encoder plugins');
                return;
            }
            return Promise.all([
                import('../../lib/mediabunny-mp3-encoder.js'),
                import('../../lib/mediabunny-flac-encoder.js'),
                import('../../lib/mediabunny-aac-encoder.js'),
            ]).then(([mp3, flac, aac]) => {
                mp3.registerMp3Encoder();
                flac.registerFlacEncoder();
                aac.registerAacEncoder();
            });
        }).catch((error) => {
            encodersPromise = null; // allow retry on transient load failure
            throw error;
        });
    }
    return encodersPromise;
}

export default MediaBunny;
export { MediaBunny };
