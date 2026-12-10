import { Logger } from '../../shared/utils/Logger.js';
import { MediaBunny, ensureEncoders, codecOf } from '../../shared/media/MediaBunny.js';
import { AUDIO_BITRATE_BPS } from '../../shared/media/InputFactory.js';
import { addAudioSamples, stretchAudioBuffer } from '../../shared/media/AudioHelpers.js';
import { executeConversion, cancellableProgress, cancelUnfinished, throwIfCancelled } from '../../shared/utils/Cancellation.js';
import { copyMetadataTags } from '../shared/MetadataTags.js';
import { mixToStereo, planAudioExtraction } from './AudioPresets.js';
import { planVideo, estimateVideoBitrate } from './VideoPresets.js';

export async function extractTrackStreamCopy({ source, trackIndex, trackType, format, onProgress, signal }) {
    // Conversion auto-transcodes when the source codec doesn't fit the target container
    await ensureEncoders();
    const blobSource = source instanceof Blob ? new MediaBunny.BlobSource(source) : new MediaBunny.BufferSource(source);
    const input = new MediaBunny.Input({
        source: blobSource,
        formats: MediaBunny.ALL_FORMATS
    });

    let outputFormat;
    switch (format) {
        case 'mp4':
        case 'm4a':
            outputFormat = new MediaBunny.Mp4OutputFormat();
            break;
        case 'mp3':
            outputFormat = new MediaBunny.Mp3OutputFormat();
            break;
        case 'aac':
            outputFormat = new MediaBunny.AdtsOutputFormat();
            break;
        case 'wav':
            outputFormat = new MediaBunny.WavOutputFormat();
            break;
        case 'flac':
            outputFormat = new MediaBunny.FlacOutputFormat();
            break;
        default:
            throw new Error(`Unsupported format: ${format}`);
    }

    const output = new MediaBunny.Output({
        format: outputFormat,
        target: new MediaBunny.BufferTarget()
    });

    let conversion = null;

    try {
        const config = {
            input,
            output,
            video: (t, i) => {
                const keep = trackType === 'video' && (i - 1) === trackIndex;
                Logger.log(`[MediaProcessor] Video track ${i} (${t.codec}): ${keep ? 'KEEP' : 'DISCARD'}`);
                return keep ? {} : { discard: true };
            },
            audio: (t, i) => {
                const keep = trackType === 'audio' && (i - 1) === trackIndex;
                Logger.log(`[MediaProcessor] Audio track ${i} (${t.codec}): ${keep ? 'KEEP' : 'DISCARD'}`);
                return keep ? {} : { discard: true };
            }
        };

        conversion = await MediaBunny.Conversion.init(config);

        if (!conversion.isValid) {
            Logger.error('Conversion invalid:', conversion.discardedTracks);
            const reasons = conversion.discardedTracks.map(d => `${d.track.type}: ${d.reason}`).join(', ');
            throw new Error(`Cannot execute conversion: ${reasons}`);
        }

        if (onProgress) {
            conversion.onProgress = (fraction) => onProgress(fraction); // its second argument is a time, not a label
        }

        await executeConversion(conversion, signal);

        const mimeType = trackType === 'video' ? `video/${format}` : `audio/${format}`;
        return new Blob([output.target.buffer], { type: mimeType });
    } finally {
        // A conversion that fails or is cancelled can leave its output open.
        await cancelUnfinished(output);
        if (input && typeof input.dispose === 'function') {
            try {
                input.dispose();
            } catch (e) {
                Logger.warn('Error disposing input in extractTrack:', e);
            }
        }
    }
}

/**
 * One audio track, re-encoded to AAC stereo in an .m4a at `bitrate`: the
 * Best/Small/High presets of the tracks tool (see AudioPresets.js).
 *
 * The mixdown is done here, in `process`, rather than by asking the conversion
 * for two channels: the library's own mixer drops the centre of 7.1, which is
 * where the dialogue is. Stereo sources pass through untouched.
 * @param {Object} options
 * @param {Blob|ArrayBuffer} options.source
 * @param {number} options.trackIndex - among the audio tracks, from 0
 * @param {number} options.bitrate - bits per second
 * @param {(fraction: number) => void} [options.onProgress]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<Blob>}
 */
export async function extractAudioEncoded({ source, trackIndex, bitrate, onProgress, signal }) {
    await ensureEncoders();
    const blobSource = source instanceof Blob ? new MediaBunny.BlobSource(source) : new MediaBunny.BufferSource(source);
    const input = new MediaBunny.Input({ source: blobSource, formats: MediaBunny.ALL_FORMATS });
    const output = new MediaBunny.Output({ format: new MediaBunny.Mp4OutputFormat(), target: new MediaBunny.BufferTarget() });

    try {
        // Same numbering as the tool's cards, and as extractTrackStreamCopy.
        const audioTracks = await input.getAudioTracks();
        const chosen = audioTracks[trackIndex];
        if (!chosen) throw new Error(`Audio track ${trackIndex + 1} not found`);

        const conversion = await MediaBunny.Conversion.init({
            input,
            output,
            video: { discard: true },
            audio: (track) => (track === chosen ? aacStereoConfig(chosen, bitrate) : { discard: true }),
        });

        if (!conversion.isValid) {
            const reasons = conversion.discardedTracks
                .filter(d => d.track === chosen)
                .map(d => d.reason).join(', ');
            throw new Error(`Cannot encode this audio track${reasons ? `: ${reasons}` : ''}`);
        }

        if (onProgress) conversion.onProgress = (fraction) => onProgress(fraction);
        await executeConversion(conversion, signal);
        return new Blob([output.target.buffer], { type: 'audio/mp4' });
    } finally {
        await cancelUnfinished(output);
        try { input.dispose?.(); } catch (e) { Logger.warn('Error disposing input in extractAudioEncoded:', e); }
    }
}

/**
 * A Conversion's audio options for AAC stereo at `bitrate`, mixing anything
 * with more or fewer than two channels down (or up, for mono) with
 * AudioPresets' mixdown.
 * @param {any} track - a MediaBunny audio track
 * @param {number} bitrate
 */
function aacStereoConfig(track, bitrate) {
    const config = { codec: /** @type {const} */ ('aac'), bitrate, forceTranscode: true };
    if (track.numberOfChannels === 2) return config;
    return { ...config, process: mixSampleToStereo, processedNumberOfChannels: 2 };
}

/** @param {any} sample a MediaBunny AudioSample, any number of channels */
function mixSampleToStereo(sample) {
    const frames = sample.numberOfFrames;
    const planes = [];
    for (let ch = 0; ch < sample.numberOfChannels; ch++) {
        const plane = new Float32Array(frames);
        sample.copyTo(plane, { planeIndex: ch, format: 'f32-planar' });
        planes.push(plane);
    }
    const [left, right] = mixToStereo(planes, frames);
    const data = new Float32Array(frames * 2);
    data.set(left, 0);
    data.set(right, frames);
    return new MediaBunny.AudioSample({
        data,
        format: 'f32-planar',
        numberOfChannels: 2,
        sampleRate: sample.sampleRate,
        timestamp: sample.timestamp,
    });
}

/**
 * Whether a frame of this video actually decodes. Asked because canDecode()
 * says yes to 10-bit HEVC that then fails on its first frame; a copy is the
 * only thing that works for such a video.
 * @param {any} track - a MediaBunny video track
 */
async function decodesHere(track) {
    try {
        const first = await track.getFirstTimestamp();
        const sample = await new MediaBunny.VideoSampleSink(track).getSample(first + 1);
        sample?.close();
        return !!sample;
    } catch (e) {
        Logger.warn('[TrackExtraction] Video does not decode here, copying it instead:', e?.message);
        return false;
    }
}

/**
 * What a video preset is made of for this file, as planVideo sees it: the
 * video's codec, size, frame rate, and its own bitrate, which is the file's
 * minus its audio. Measured from the file, not taken from the playlist.
 * @param {any} videoTrack
 * @param {any[]} audioTracks
 * @param {number} fileBytes
 * @param {number} duration
 */
async function describeVideo(videoTrack, audioTracks, fileBytes, duration) {
    const audio = await Promise.all(audioTracks.map(async (t) => ({
        channels: t.numberOfChannels,
        bitrate: await t.computePacketStats(200).then((/** @type {any} */ st) => st.averageBitrate).catch(() => 0),
    })));
    const stats = await videoTrack.computePacketStats(300).catch(() => null);
    const decodable = await decodesHere(videoTrack);
    return {
        codec: await codecOf(videoTrack),
        codecString: await videoTrack.getCodecParameterString().catch(() => null),
        width: videoTrack.displayWidth || videoTrack.codedWidth,
        height: videoTrack.displayHeight || videoTrack.codedHeight,
        fps: stats?.averagePacketRate ?? null,
        bitrate: estimateVideoBitrate(fileBytes, duration, audio) || stats?.averageBitrate || 0,
        decodable,
    };
}

/**
 * A video track saved as a whole, playable file by a video preset: the video
 * (as is, or re-encoded to H.264, as planVideo decides for this file) with one
 * audio track as AAC stereo, in an .mp4. Subtitles and the other audio
 * tracks are left out.
 *
 * Written to `writable` when given — a file the user picked, so a film never
 * has to fit in memory — otherwise into memory and returned as a Blob.
 * @param {Object} options
 * @param {Blob|ArrayBuffer} options.source
 * @param {number} options.trackIndex - among the video tracks, from 0
 * @param {string} options.presetId - see VideoPresets.js
 * @param {number} [options.audioTrackIndex] - among the audio tracks, from 0; default the first
 * @param {any} [options.writable] - a FileSystemWritableFileStream
 * @param {(fraction: number, label?: string) => void} [options.onProgress]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<{ blob: Blob|null, plan: import('./VideoPresets.js').VideoPlan }>}
 */
export async function extractVideoPreset({ source, trackIndex, presetId, audioTrackIndex, writable, onProgress, signal }) {
    await ensureEncoders();
    const blobSource = source instanceof Blob ? new MediaBunny.BlobSource(source) : new MediaBunny.BufferSource(source);
    const input = new MediaBunny.Input({ source: blobSource, formats: MediaBunny.ALL_FORMATS });
    const target = writable ? new MediaBunny.StreamTarget(writable, { chunked: true }) : new MediaBunny.BufferTarget();
    // The index at the front, for playback while it downloads, needs the whole
    // file in memory; a file written to disk has it at the end instead, which
    // every player opens just the same.
    const output = new MediaBunny.Output({ format: new MediaBunny.Mp4OutputFormat({ fastStart: writable ? false : 'in-memory' }), target });

    try {
        const videoTracks = await input.getVideoTracks();
        const video = videoTracks[trackIndex];
        if (!video) throw new Error(`Video track ${trackIndex + 1} not found`);
        const audioTracks = await input.getAudioTracks();
        // The first, as the tool's card says: it is the main one in nearly every release.
        const audio = audioTracks[audioTrackIndex ?? 0] ?? null;

        onProgress?.(0, 'Looking at the video…');
        const duration = await input.computeDuration();
        const fileBytes = source instanceof Blob ? source.size : source.byteLength;
        const src = await describeVideo(video, audioTracks, fileBytes, duration);
        const plan = planVideo(presetId, src);
        Logger.log(`[TrackExtraction] ${presetId}: ${plan.mode}` +
            (plan.mode === 'encode' ? ` H.264 ${plan.width}x${plan.height} @ ${((plan.bitrate ?? 0) / 1e6).toFixed(2)} Mbps` : '') +
            ` (source ${src.codec} ${src.width}x${src.height} ~${(src.bitrate / 1e6).toFixed(2)} Mbps)`);

        /** @type {any} */
        let audioConfig = { discard: true };
        if (audio && plan.audioBitrate) {
            const keepAsIs = planAudioExtraction('best', { codec: await codecOf(audio), channels: audio.numberOfChannels }).bitrate === null;
            audioConfig = keepAsIs ? {} : aacStereoConfig(audio, plan.audioBitrate);
        }

        const conversion = await MediaBunny.Conversion.init({
            input,
            output,
            video: (track) => {
                if (track !== video) return { discard: true };
                if (plan.mode !== 'encode') return {};
                return {
                    codec: 'avc',
                    bitrate: plan.bitrate ?? undefined,
                    forceTranscode: true,
                    ...(plan.width !== src.width || plan.height !== src.height ? { width: plan.width, height: plan.height, fit: 'fill' } : {}),
                };
            },
            audio: (track) => (track === audio ? audioConfig : { discard: true }),
        });

        if (!conversion.isValid) {
            const reasons = conversion.discardedTracks
                .filter(d => d.track === video || d.track === audio)
                .map(d => `${d.track.type}: ${d.reason}`).join(', ');
            throw new Error(`Cannot make this video${reasons ? ` (${reasons})` : ''}`);
        }

        if (onProgress) {
            const started = performance.now();
            conversion.onProgress = (fraction) => {
                const elapsed = (performance.now() - started) / 1000;
                const left = fraction > 0.01 ? elapsed * (1 - fraction) / fraction : NaN;
                onProgress(fraction, Number.isFinite(left) ? `${formatEta(left)} left` : undefined);
            };
        }
        await executeConversion(conversion, signal);
        const blob = writable ? null : new Blob([/** @type {any} */ (target).buffer], { type: 'video/mp4' });
        return { blob, plan };
    } finally {
        await cancelUnfinished(output);
        try { input.dispose?.(); } catch (e) { Logger.warn('Error disposing input in extractVideoPreset:', e); }
    }
}

/** @param {number} sec */
function formatEta(sec) {
    if (sec >= 3600) return `${Math.floor(sec / 3600)}h ${Math.round((sec % 3600) / 60)}m`;
    if (sec >= 60) return `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s`;
    return `${Math.max(1, Math.round(sec))}s`;
}

export async function extractTrackWithSpeed({ source, trackIndex, trackType, format, speed, bitrate = AUDIO_BITRATE_BPS, onProgress: reportProgress, signal }) {
    // Checked at every progress report, which this pipeline makes per frame.
    const onProgress = cancellableProgress(reportProgress, signal);
    await ensureEncoders();
    Logger.log(`[MediaProcessor] Extracting ${trackType} track ${trackIndex} with speed ${speed}x`);

    const blobSource = source instanceof Blob ? new MediaBunny.BlobSource(source) : new MediaBunny.BufferSource(source);
    const input = new MediaBunny.Input({
        source: blobSource,
        formats: MediaBunny.ALL_FORMATS
    });

    let output = null;
    let canvasSource = null;
    let audioSource = null;

    try {
        if (trackType === 'video') {
            const videoTracks = await input.getVideoTracks();
            if (trackIndex >= videoTracks.length) {
                throw new Error(`Video track ${trackIndex} not found`);
            }
            const videoTrack = videoTracks[trackIndex];

            const width = videoTrack.displayWidth || videoTrack.codedWidth;
            const height = videoTrack.displayHeight || videoTrack.codedHeight;
            const duration = await videoTrack.computeDuration();
            const firstTimestamp = await videoTrack.getFirstTimestamp();

            let sourceFps = 30;
            try {
                const metrics = await videoTrack.computeFrameRateMetrics();
                sourceFps = metrics.bestGuessFrameRate || 30;
            } catch (e) {
                Logger.warn('[MediaProcessor] Could not compute frame rate, defaulting to 30fps');
            }

            const outputDuration = duration / speed;
            const outputFps = sourceFps;
            const frameDuration = 1 / outputFps;
            const totalOutputFrames = Math.ceil(outputDuration * outputFps);

            Logger.log(`[MediaProcessor] Video: ${width}x${height}, ${duration.toFixed(2)}s -> ${outputDuration.toFixed(2)}s at ${speed}x`);

            const outputFormat = format === 'webm' ? new MediaBunny.WebMOutputFormat() : new MediaBunny.Mp4OutputFormat();
            output = new MediaBunny.Output({
                format: outputFormat,
                target: new MediaBunny.BufferTarget()
            });

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });

            canvasSource = new MediaBunny.CanvasSource(canvas, {
                codec: format === 'webm' ? 'vp9' : 'avc',
                quality: MediaBunny.QUALITY_HIGH,
            });

            output.addVideoTrack(canvasSource);
            // The source's title and cover art, as a Conversion would keep them.
            await copyMetadataTags(input, output);
            await output.start();

            const videoSink = new MediaBunny.VideoSampleSink(videoTrack);
            const timestampGenerator = (async function* () {
                for (let outputFrame = 0; outputFrame < totalOutputFrames; outputFrame++) {
                    const outputProgress = outputFrame / totalOutputFrames;
                    const sourceTime = duration * outputProgress;
                    yield firstTimestamp + sourceTime;
                }
            })();

            let outputTimestamp = 0;
            let frameCount = 0;

            for await (const sample of videoSink.samplesAtTimestamps(timestampGenerator)) {
                if (!sample) continue;

                sample.draw(ctx, 0, 0, width, height);
                await canvasSource.add(outputTimestamp, frameDuration);
                outputTimestamp += frameDuration;
                sample.close();
                frameCount++;

                if (onProgress) {
                    onProgress(frameCount / totalOutputFrames);
                }
            }

            Logger.log(`[MediaProcessor] Encoded ${frameCount} video frames`);
            canvasSource.close();
            await output.finalize();

            return new Blob([output.target.buffer], { type: `video/${format}` });
        }

        const audioTracks = await input.getAudioTracks();
        if (trackIndex >= audioTracks.length) {
            throw new Error(`Audio track ${trackIndex} not found`);
        }
        const audioTrack = audioTracks[trackIndex];

        const audioSink = new MediaBunny.AudioSampleSink(audioTrack);
        const samples = [];
        try {
            for await (const sample of audioSink.samples()) {
                samples.push(sample);
                throwIfCancelled(signal);
            }
        } catch (error) {
            for (const sample of samples) sample.close();
            throw error;
        }

        Logger.log(`[MediaProcessor] Collected ${samples.length} audio samples for speed adjustment`);

        let outputFormat;
        switch (format) {
            case 'm4a':
                outputFormat = new MediaBunny.Mp4OutputFormat();
                break;
            case 'mp3':
                outputFormat = new MediaBunny.Mp3OutputFormat();
                break;
            case 'aac':
                outputFormat = new MediaBunny.AdtsOutputFormat();
                break;
            case 'wav':
                outputFormat = new MediaBunny.WavOutputFormat();
                break;
            case 'flac':
                outputFormat = new MediaBunny.FlacOutputFormat();
                break;
            default:
                outputFormat = new MediaBunny.Mp4OutputFormat();
        }

        output = new MediaBunny.Output({
            format: outputFormat,
            target: new MediaBunny.BufferTarget()
        });

        // Pick a codec the target container can actually hold: MP3 only accepts
        // mp3 and WAV only accepts PCM, so a fixed list would hand them AAC and
        // the muxer would reject it. Asking the format keeps this correct for
        // every container without a lookup table to maintain.
        const codec = await MediaBunny.getFirstEncodableAudioCodec(outputFormat.getSupportedAudioCodecs());
        if (!codec) {
            throw new Error(`No encodable audio codec for ${format} output`);
        }

        // Bitrate is meaningless for lossless and PCM codecs.
        const isLossless = codec === 'flac' || MediaBunny.PCM_AUDIO_CODECS.includes(codec);
        audioSource = new MediaBunny.AudioSampleSource(isLossless
            ? { codec }
            : { codec, quality: new MediaBunny.Quality({ bitrate }) });
        output.addAudioTrack(audioSource);
        // The source's title and cover art, as a Conversion would keep them.
        await copyMetadataTags(input, output);
        await output.start();

        let outputTimestamp = 0;
        const totalSamples = samples.length;

        for (let i = 0; i < samples.length; i++) {
            const sample = samples[i];
            const buffer = sample.toAudioBuffer();

            let finalBuffer = buffer;
            try {
                finalBuffer = await stretchAudioBuffer(buffer, speed);
            } catch (e) {
                Logger.warn('[MediaProcessor] Audio time-stretch failed, using original:', e);
            }

            outputTimestamp = await addAudioSamples(audioSource, finalBuffer, outputTimestamp);
            sample.close();

            if (onProgress && i % 100 === 0) {
                onProgress(i / totalSamples);
            }
        }

        Logger.log('[MediaProcessor] Audio speed adjustment complete');
        audioSource.close();
        await output.finalize();

        if (onProgress) onProgress(1.0);

        return new Blob([output.target.buffer], { type: `audio/${format}` });
    } finally {
        await cancelUnfinished(output);
        if (input && typeof input.dispose === 'function') {
            try { input.dispose(); } catch (e) { Logger.warn('Error disposing input:', e); }
        }
    }
}
