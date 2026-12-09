// @ts-check
import { Logger } from '../../shared/utils/Logger.js';
import { getPlayerPlaybackTime, completePlayerMedia, schedulePlayerEndCheck } from '../playback/PlaybackState.js';
import { noteAudioStarted, noteAudioScheduled, noteAudioFinished, audioLeadLimit } from '../playback/BufferingGuard.js';

/** Margin (seconds) for treating drained audio at EOF as reaching container duration. */
const AUDIO_END_EPSILON_S = 0.15;


export async function initPlayerAudio(player) {
    if (player.audio.isOpen) return;

    const sampleRate = await player.media.sampleRate();
    player.audio.open(sampleRate, player.config.muted ? 0 : player.config.volume);

    if (!player.audioVisualizer && player.canvas) {
        // The bars are drawn by the UI (ui/player/AudioVisualizer.js),
        // handed in with the view; a player without one draws none.
        player.view?.createAudioVisualizer(player.canvas).then((visualizer) => {
            if (!player.audioVisualizer && player.canvas && player.audio.hasOutput) {
                player.audioVisualizer = visualizer;
                player.audio.connectListener(player.audioVisualizer);
            }
        });
    }

    player.isInitialized = true;
}

export async function startPlayerAudioVisualizer(player) {
    if (!player.isAudioMode) return;

    if (!player.audioVisualizer && player.canvas && player.view) {
        const visualizer = await player.view.createAudioVisualizer(player.canvas);
        if (!player.audioVisualizer) {
            player.audioVisualizer = visualizer;
            player.audio.connectListener(player.audioVisualizer);
        }
    }
    if (player.audioVisualizer) {
        player.audioVisualizer.start();
    }
}

/**
 * Apply the volume and mute to whichever engine is playing. Every volume and
 * mute change funnels through here, so this is the one place the YouTube
 * embed needs telling.
 */
export function syncPlayerVolume(player) {
    if (player.backend) return player.backend.syncVolume();
    return syncPlayerAudioGain(player);
}

export function syncPlayerAudioGain(player) {
    player.audio.setGain(player.config.muted ? 0 : player.config.volume);
}

export async function closePlayerAudioContext(player) {
    await player.audio.close();
}

export async function suspendPlayerAudioContext(player) {
    await player.audio.suspend();
}

export function stopPlayerQueuedAudio(player) {
    for (const node of player.queuedAudioNodes) {
        // stop() throws on a source that has already ended or never started;
        // either way it is silent, which is all this is for.
        try { node.stop(); } catch { /* already stopped */ }
    }
    player.queuedAudioNodes.clear();
}

export async function closePlayerAudioBufferIterator(player) {
    await player.audioBuffers.close();
}

export function closePlayerAudioBufferIteratorSoon(player) {
    player.audioBuffers.closeSoon();
}

export function restorePlayerAutoplayAudio(player, sourceLabel) {
    if (!player.stream?.wasMutedForAutoplay) return false;
    // The audio graph is this pipeline's output. Another engine has its own and
    // never builds one — requiring it here meant a video muted to get autoplay
    // past the browser could never be unmuted again.
    if (player.capabilities.audioGraph && !player.audio.hasOutput) return false;

    Logger.log(`[Autoplay] ${sourceLabel}, restoring audio...`);
    player.config.muted = false;
    // Through the player's own funnel, so whichever engine is playing is the
    // one that hears about it.
    syncPlayerVolume(player);
    player.stream.wasMutedForAutoplay = false;
    player.announce.volume();
    return true;
}

export async function runPlayerAudioIterator(player, iterator, anchorWall, anchorContent, prefetchedBuffer) {
    if (!player.media.decodesAudio || !iterator) return;

    // Recorded on the VOD anchor even for a live pump, which is how it has
    // always behaved: the live anchor is PlayerStream's, already set, and
    // nothing reads the VOD one while live. Preserved rather than changed.
    if (anchorWall !== undefined || anchorContent !== undefined) {
        player.playback.reanchor(anchorWall, anchorContent);
    }

    const myIterator = iterator;
    const isAnchored = anchorWall !== undefined && anchorContent !== undefined;

    let nextAudioTime;
    if (isAnchored && prefetchedBuffer) {
        nextAudioTime = anchorWall + (prefetchedBuffer.timestamp - anchorContent);
    } else if (isAnchored) {
        nextAudioTime = anchorWall + (player.audio.now - anchorWall);
    } else {
        nextAudioTime = player.audio.now + 0.1;
    }

    let sampleCount = 0;
    let firstSampleScheduled = false;
    let iteratorDone = false;
    const _audioLogTag = player.isLive ? 'Live' : 'VOD';

    const checkAudioDrained = () => {
        if (!iteratorDone || player.queuedAudioNodes.size > 0) return;
        if (!player.isPlaying || player.isLive || player.isStreamMode) return;
        if (!player.audioBuffers.holds(myIterator)) return;
        const duration = Number(player.duration);
        if (!Number.isFinite(duration) || duration <= 0) return;
        if (getPlayerPlaybackTime(player) >= duration - AUDIO_END_EPSILON_S) {
            completePlayerMedia(player);
        } else {
            // Audio track is shorter than the video track: let the timer finish the tail.
            schedulePlayerEndCheck(player);
        }
    };

    Logger.log(`[${_audioLogTag}:Audio] Iterator started — anchorWall=${anchorWall?.toFixed(3)}, anchorContent=${anchorContent?.toFixed(3)}, nextAudioTime=${nextAudioTime.toFixed(3)}, audioCtx=${player.audio.isOpen ? player.audio.now.toFixed(3) : undefined}, audioCtxState=${player.audio.state ?? undefined}`);

    const scheduleOne = ({ buffer, timestamp }) => {
        if (!player.isPlaying || !buffer) return;

        const audioSource = player.audio.createBufferSource();
        audioSource.buffer = buffer;
        audioSource.playbackRate.value = player.playbackRate;
        audioSource.connect(player.audio.input);

        // Use dynamic anchors for Live streams to keep in sync with video loop snaps
        const currentAnchorWall = player.isLive ? (player.stream?.anchor.wall ?? anchorWall) : anchorWall;
        const currentAnchorContent = player.isLive ? (player.stream?.anchor.content ?? anchorContent) : anchorContent;

        // Account for hardware output latency (usually 10-40ms)
        const outputLatency = player.audio.outputLatency;
        
        const targetTime = currentAnchorWall + (timestamp - currentAnchorContent) / player.playbackRate - outputLatency;
        
        if (!firstSampleScheduled) {
            firstSampleScheduled = true;
            Logger.log(`[${_audioLogTag}:Audio] First buffer — ts=${timestamp.toFixed(3)}, targetTime=${targetTime.toFixed(3)}, audioCtx=${player.audio.now.toFixed(3)}, latency=${(outputLatency * 1000).toFixed(1)}ms`);
        }

        const now = player.audio.now;
        if (targetTime >= now) {
            audioSource.start(targetTime);
        } else {
            const bufferOffset = (now - targetTime) * player.playbackRate;
            if (bufferOffset < buffer.duration) {
                audioSource.start(now, bufferOffset);
            } else {
                return;
            }
        }

        nextAudioTime = targetTime + buffer.duration / player.playbackRate;
        noteAudioScheduled(player, nextAudioTime);

        player.queuedAudioNodes.add(audioSource);
        audioSource.onended = () => {
            player.queuedAudioNodes.delete(audioSource);
            checkAudioDrained();
        };
    };

    noteAudioStarted(player);
    if (prefetchedBuffer) scheduleOne(prefetchedBuffer);
    let exhausted = true;

    try {
        for await (const bufferObj of myIterator) {
            if (!player.isPlaying) { exhausted = false; break; }

            sampleCount++;
            const { timestamp } = bufferObj;
            scheduleOne(bufferObj);

            if (sampleCount === 1) {
                Logger.log(`[${_audioLogTag}:Audio] First iterator buffer — ts=${timestamp.toFixed(3)}, audioCtx=${player.audio.isOpen ? player.audio.now.toFixed(3) : undefined}, nextAudioTime=${nextAudioTime.toFixed(3)}`);
            }
            if (sampleCount % 100 === 0) {
                Logger.log(`[${_audioLogTag}:Audio] ${sampleCount} buffers — ts=${timestamp.toFixed(3)}, audioCtx=${player.audio.isOpen ? player.audio.now.toFixed(3) : undefined}, nextAudioTime=${nextAudioTime.toFixed(3)}, bufferAhead=${((nextAudioTime - player.audio.now) * 1000).toFixed(0)}ms`);
            }

            if (player.isLive && player.audio.isOpen) {
                const liveAnchor = player.stream?.anchor;

                if (!liveAnchor?.isAnchored || (!liveAnchor.hasSnapped && timestamp > 1000000)) {
                    // Wait for anchor to be snapped by the video loop
                    if (sampleCount % 100 === 0) Logger.log(`[${_audioLogTag}:Audio] Waiting for snapped anchor...`);
                    await new Promise(r => setTimeout(r, 50));
                    continue;
                }

                const outputLatency = player.audio.outputLatency;
                const sampleTargetTime = liveAnchor.wall + (timestamp - liveAnchor.content) / player.playbackRate - outputLatency;
                const aheadMs = (sampleTargetTime - player.audio.now) * 1000;
                
                if (aheadMs > 150) {
                    const waitMs = Math.min(aheadMs - 150, 1000); // Limit wait to 1s to avoid long freezes
                    if (sampleCount % 200 === 0) {
                        Logger.log(`[${_audioLogTag}:Audio] Audio ${aheadMs.toFixed(0)}ms ahead — throttling ${waitMs.toFixed(0)}ms`);
                    }
                    await new Promise(r => setTimeout(r, waitMs));
                } else if (aheadMs < -5000 && player.isPlaying && player.isLive) {
                    // Only trigger a hard resync if we are MASSIVELY behind (> 2s).
                    // Minor lag should be handled by the catch-up logic in PlayerStream.
                    Logger.warn(`[${_audioLogTag}:Audio] Audio ${(-aheadMs).toFixed(0)}ms behind — triggering live resync`);
                    if (player.media.hasVideo) {
                        const currentLiveEdge = await player.media.liveEdge();
                        player.stream.liveStartTimestamp = currentLiveEdge ?? player.stream?.liveStartTimestamp;
                        Logger.log(`[${_audioLogTag}:Audio] Jumping to live edge: ${player.stream?.liveStartTimestamp?.toFixed(3)}`);
                    }
                    player.stream?.startLiveVideoLoop(true);
                    exhausted = false;
                    break;
                }
            }

            // Kept a few seconds ahead of the clock, more while it waits for
            // data and wants a bigger cushion before playing on (BufferingGuard).
            const lead = audioLeadLimit(player);
            if (!player.isLive && isAnchored && timestamp - getPlayerPlaybackTime(player) >= lead) {
                const aheadMs = (timestamp - getPlayerPlaybackTime(player)) * 1000;
                const waitMs = Math.min(aheadMs - (lead - 1) * 1000, 1000); // until a second under the limit, max 1s wait
                if (waitMs > 10) {
                    await new Promise(r => setTimeout(r, waitMs));
                }
            }
        }
        Logger.log(`[${_audioLogTag}:Audio] Iterator completed after ${sampleCount} buffers`);
        // The end of the file, not a stop: nothing more is coming to wait for.
        if (exhausted && player.audioBuffers.holds(myIterator)) {
            noteAudioFinished(player);
            iteratorDone = true;
            checkAudioDrained();
        }
    } catch (error) {
        if (error.name !== 'InputDisposedError' && !error.message?.includes('Input has been disposed')) {
            Logger.error(`[${_audioLogTag}:Audio] Iterator error after ${sampleCount} buffers:`, error);
        } else {
            Logger.log(`[${_audioLogTag}:Audio] Iterator stopped (input disposed) after ${sampleCount} buffers`);
        }
    } finally {
        Logger.log(`[${_audioLogTag}:Audio] Cleanup — sampleCount=${sampleCount}, isOurIterator=${player.audioBuffers.holds(myIterator)}`);
        await player.audioBuffers.closeIfHeld(myIterator);
    }
}

/**
 * The player's sound as a MediaStreamTrack, for recording or broadcasting it;
 * see AudioSession.tap.
 *
 * @param {Object} player
 * @param {{ beforeVolume?: boolean }} [options]
 * @returns {{ track: MediaStreamTrack, release: () => void } | null} null
 *   while the player has no audio graph
 */
export function tapPlayerAudio(player, options = {}) {
    return player.audio.tap(options);
}
