// @ts-check
/**
 * A VideoDecoder that moves to software when the hardware decoder fails.
 *
 * Some graphics drivers say they decode a codec and then fail on the first
 * frame. canDecode() believes them, so the video played its sound under a
 * black picture, and every export of it failed, while the browser's own
 * software decoder would have managed.
 *
 * It replaces the global, because MediaBunny makes all its decoders from
 * that: playback, reverse, scene detection and every conversion, on the page
 * and in the media worker. MediaBunny's `decoderOptions` reach only its sinks,
 * not a Conversion.
 *
 * Only a decoder that fails before its first frame is replaced. Later on, the
 * frames already handed out could not be told from the ones a second decoder
 * would send again. A caller that chose hardware or software keeps its choice.
 */
import { Logger } from '../utils/Logger.js';

/** @param {VideoDecoderConfig} config */
const keyOf = (config) => `${config.codec} ${config.codedWidth}x${config.codedHeight}`;

/**
 * @param {typeof VideoDecoder} Native
 * @returns {typeof VideoDecoder}
 */
export function withSoftwareFallback(Native) {
    /** What the hardware failed and software decoded: straight to software next time. */
    const softwareOnly = new Set();

    return class extends Native {
        /** @type {VideoDecoderInit} */
        #init;
        /** @type {VideoDecoder|null} the software decoder, once it has taken over */
        #software = null;
        /** @type {VideoDecoderConfig|null} set while a failure can still be recovered from */
        #config = null;
        /** @type {EncodedVideoChunk[]} what was sent before the first frame came back */
        #sent = [];

        /** @param {VideoDecoderInit} init */
        constructor(init) {
            super({
                output: (frame) => {
                    this.#settle();
                    init.output(frame);
                },
                error: (error) => {
                    if (!this.#takeOver(error)) init.error(error);
                },
            });
            this.#init = init;
        }

        /** No more falling back for this configuration. */
        #settle() {
            this.#config = null;
            this.#sent = [];
        }

        /**
         * @param {DOMException} cause - why the hardware decoder stopped
         * @returns {boolean} false when there is nothing to fall back to
         */
        #takeOver(cause) {
            const config = this.#config;
            const sent = this.#sent;
            this.#settle();
            if (!config) return false;

            let decoded = false;
            const software = new Native({
                output: (frame) => {
                    if (!decoded) {
                        decoded = true;
                        softwareOnly.add(keyOf(config));
                        Logger.warn(`[VideoDecoder] The hardware decoder failed on ${config.codec}; decoding in software`);
                    }
                    this.#init.output(frame);
                },
                // Both failed: the first reason is the one about this file.
                error: (error) => this.#init.error(decoded ? error : cause),
            });
            software.addEventListener('dequeue', () => this.dispatchEvent(new Event('dequeue')));
            this.#software = software;
            try {
                software.configure({ ...config, hardwareAcceleration: 'prefer-software' });
                for (const chunk of sent) software.decode(chunk);
                return true;
            } catch {
                if (software.state !== 'closed') software.close();
                return false;
            }
        }

        get state() { return this.#software ? this.#software.state : super.state; }

        get decodeQueueSize() { return this.#software ? this.#software.decodeQueueSize : super.decodeQueueSize; }

        /** @param {VideoDecoderConfig} config */
        configure(config) {
            this.#settle();
            const open = !config.hardwareAcceleration || config.hardwareAcceleration === 'no-preference';
            if (this.#software) {
                this.#software.configure(open ? { ...config, hardwareAcceleration: 'prefer-software' } : config);
            } else if (open && softwareOnly.has(keyOf(config))) {
                super.configure({ ...config, hardwareAcceleration: 'prefer-software' });
            } else {
                super.configure(config);
                if (open) this.#config = config;
            }
        }

        /** @param {EncodedVideoChunk} chunk */
        decode(chunk) {
            if (this.#software) {
                this.#software.decode(chunk);
                return;
            }
            super.decode(chunk);
            if (this.#config) this.#sent.push(chunk);
        }

        async flush() {
            if (this.#software) return this.#software.flush();
            try {
                await super.flush();
            } catch (error) {
                // The failure rejects this and calls error() in one go, in an
                // order the spec leaves open; let error() run first.
                await new Promise((resolve) => { setTimeout(resolve, 0); });
                const software = /** @type {VideoDecoder|null} */ (this.#software);
                if (software?.state !== 'configured') throw error;
                await software.flush();
            }
        }

        reset() {
            this.#settle();
            if (this.#software) this.#software.reset();
            else super.reset();
        }

        close() {
            this.#settle();
            if (this.#software) this.#software.close();
            else super.close();
        }
    };
}

/** Put the fallback in place of this page's, or this worker's, VideoDecoder. */
export function installSoftwareFallback() {
    if (typeof VideoDecoder === 'undefined') return;
    globalThis.VideoDecoder = withSoftwareFallback(VideoDecoder);
}
