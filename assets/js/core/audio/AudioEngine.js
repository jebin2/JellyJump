// @ts-check
import { AudioEqualizer } from './AudioEqualizer.js';
import { Logger } from '../../shared/utils/Logger.js';
import { getPlayerPlaybackTime } from '../playback/PlaybackState.js';
import { syncYouTubeAudio } from '../youtube/YouTubePlayback.js';
import { noteAudioStarted, noteAudioScheduled, noteAudioFinished, audioLeadLimit } from '../playback/BufferingGuard.js';


export async function initPlayerAudio(player) {
    if (player.isAudioInitialized) return;

    const AudioContext = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;   // older Safari
    const sampleRate = player.audioTrack ? await player.audioTrack.getSampleRate() : undefined;
    player.audioContext = sampleRate ? new AudioContext({ sampleRate }) : new AudioContext();

    player.gainNode = player.audioContext.createGain();
    // Everything the player plays meets here, after the equalizer and before
    // volume and mute. It exists so a recording can take the sound as played
    // without taking the viewer's volume with it.
    player.mixNode = player.audioContext.createGain();
    player.mixNode.connect(player.gainNode);

    if (player.config.controls.equalizer) {
        player.audioEqualizer = new AudioEqualizer(player.audioContext);
        player.audioEqualizer.init();
        const eqOutput = player.audioEqualizer.getOutputNode();

        // Source connection still happens later during audio scheduling.
        eqOutput.connect(player.mixNode);
    }

    player.gainNode.connect(player.audioContext.destination);
    player.gainNode.gain.value = player.config.muted ? 0 : player.config.volume;

    if (!player.audioVisualizer && player.canvas) {
        // The bars are drawn by the UI (ui/player/AudioVisualizer.js),
        // handed in with the view; a player without one draws none.
        player.view?.createAudioVisualizer(player.canvas).then((visualizer) => {
            if (!player.audioVisualizer && player.canvas && player.audioContext && player.gainNode) {
                player.audioVisualizer = visualizer;
                player.audioVisualizer.connect(player.audioContext, player.gainNode);
            }
        });
    }

    player.isInitialized = true;
    player.isAudioInitialized = true;
}

export async function startPlayerAudioVisualizer(player) {
    if (!player.isAudioMode) return;

    if (!player.audioVisualizer && player.canvas && player.view) {
        const visualizer = await player.view.createAudioVisualizer(player.canvas);
        if (!player.audioVisualizer) {
            player.audioVisualizer = visualizer;
            player.audioVisualizer.connect(player.audioContext, player.gainNode);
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
    if (player.engine === 'youtube') return syncYouTubeAudio(player);
    return syncPlayerAudioGain(player);
}

export function syncPlayerAudioGain(player) {
    if (!player.gainNode) return;
    player.gainNode.gain.value = player.config.muted ? 0 : player.config.volume;
}

export async function closePlayerAudioContext(player) {
    if (!player.audioContext) return;

    await player.audioContext.close();
    player.audioContext = null;
    player.gainNode = null;
    player.mixNode = null;
    player.isAudioInitialized = false;
}

export async function suspendPlayerAudioContext(player) {
    if (player.audioContext?.state !== 'running') return;
    await player.audioContext.suspend();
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
    // gainNode is this pipeline's output. Another engine has its own and never
    // builds one — requiring it here meant a video muted to get autoplay past
    // the browser could never be unmuted again.
    if (player.engine !== 'youtube' && !player.gainNode) return false;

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
    if (!player.audioSink || !iterator) return;

    // Recorded on the VOD anchor even for a live pump, which is how it has
    // always behaved: the live anchor is PlayerStream's, already set, and
    // nothing reads the VOD one while live. Preserved rather than changed.
    if (anchorWall !== undefined || anchorContent !== undefined) {
        player.vodAnchor.set(
            anchorWall !== undefined ? anchorWall : player.vodAnchor.wall,
            anchorContent !== undefined ? anchorContent : player.vodAnchor.content,
        );
    }

    const myIterator = iterator;
    const isAnchored = anchorWall !== undefined && anchorContent !== undefined;

    let nextAudioTime;
    if (isAnchored && prefetchedBuffer) {
        nextAudioTime = anchorWall + (prefetchedBuffer.timestamp - anchorContent);
    } else if (isAnchored) {
        nextAudioTime = anchorWall + (player.audioContext.currentTime - anchorWall);
    } else {
        nextAudioTime = (player.audioContext?.currentTime || 0) + 0.1;
    }

    let sampleCount = 0;
    let firstSampleScheduled = false;
    const _audioLogTag = player.isLive ? 'Live' : 'VOD';

    Logger.log(`[${_audioLogTag}:Audio] Iterator started — anchorWall=${anchorWall?.toFixed(3)}, anchorContent=${anchorContent?.toFixed(3)}, nextAudioTime=${nextAudioTime.toFixed(3)}, audioCtx=${player.audioContext?.currentTime?.toFixed(3)}, audioCtxState=${player.audioContext?.state}`);

    const scheduleOne = ({ buffer, timestamp }) => {
        if (!player.isPlaying || !buffer) return;

        const audioSource = player.audioContext.createBufferSource();
        audioSource.buffer = buffer;
        audioSource.playbackRate.value = player.playbackRate;

        if (player.audioEqualizer && player.audioEqualizer.isInitialized) {
            audioSource.connect(player.audioEqualizer.getInputNode());
        } else {
            audioSource.connect(player.mixNode);
        }

        // Use dynamic anchors for Live streams to keep in sync with video loop snaps
        const currentAnchorWall = player.isLive ? (player.stream?.anchor.wall ?? anchorWall) : anchorWall;
        const currentAnchorContent = player.isLive ? (player.stream?.anchor.content ?? anchorContent) : anchorContent;

        // Account for hardware output latency (usually 10-40ms)
        const outputLatency = player.audioContext.outputLatency || 0;
        
        const targetTime = currentAnchorWall + (timestamp - currentAnchorContent) / player.playbackRate - outputLatency;
        
        if (!firstSampleScheduled) {
            firstSampleScheduled = true;
            Logger.log(`[${_audioLogTag}:Audio] First buffer — ts=${timestamp.toFixed(3)}, targetTime=${targetTime.toFixed(3)}, audioCtx=${player.audioContext.currentTime.toFixed(3)}, latency=${(outputLatency * 1000).toFixed(1)}ms`);
        }

        if (targetTime >= player.audioContext.currentTime) {
            audioSource.start(targetTime);
        } else {
            const bufferOffset = (player.audioContext.currentTime - targetTime) * player.playbackRate;
            if (bufferOffset < buffer.duration) {
                audioSource.start(player.audioContext.currentTime, bufferOffset);
            } else {
                return;
            }
        }

        nextAudioTime = targetTime + buffer.duration / player.playbackRate;
        noteAudioScheduled(player, nextAudioTime);

        player.queuedAudioNodes.add(audioSource);
        audioSource.onended = () => player.queuedAudioNodes.delete(audioSource);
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
                Logger.log(`[${_audioLogTag}:Audio] First iterator buffer — ts=${timestamp.toFixed(3)}, audioCtx=${player.audioContext?.currentTime?.toFixed(3)}, nextAudioTime=${nextAudioTime.toFixed(3)}`);
            }
            if (sampleCount % 100 === 0) {
                Logger.log(`[${_audioLogTag}:Audio] ${sampleCount} buffers — ts=${timestamp.toFixed(3)}, audioCtx=${player.audioContext?.currentTime?.toFixed(3)}, nextAudioTime=${nextAudioTime.toFixed(3)}, bufferAhead=${((nextAudioTime - player.audioContext.currentTime) * 1000).toFixed(0)}ms`);
            }

            if (player.isLive && player.audioContext) {
                const liveAnchor = player.stream?.anchor;

                if (!liveAnchor?.isAnchored || (!liveAnchor.hasSnapped && timestamp > 1000000)) {
                    // Wait for anchor to be snapped by the video loop
                    if (sampleCount % 100 === 0) Logger.log(`[${_audioLogTag}:Audio] Waiting for snapped anchor...`);
                    await new Promise(r => setTimeout(r, 50));
                    continue;
                }

                const outputLatency = player.audioContext.outputLatency || 0;
                const sampleTargetTime = liveAnchor.wall + (timestamp - liveAnchor.content) / player.playbackRate - outputLatency;
                const aheadMs = (sampleTargetTime - player.audioContext.currentTime) * 1000;
                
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
                    if (player.videoTrack) {
                        const currentLiveEdge = await player.videoTrack.getDurationFromMetadata({ skipLiveWait: true });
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
        if (exhausted && player.audioBuffers.holds(myIterator)) noteAudioFinished(player);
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
 * The player's sound as a MediaStreamTrack, for recording or broadcasting it.
 *
 * `beforeVolume` takes it ahead of the volume control, so the viewer muting
 * or turning down the player does not silence a recording. Without it the tap
 * follows what comes out of the speakers. Either way the player's own
 * connection to the speakers is untouched.
 *
 * @param {Object} player
 * @param {{ beforeVolume?: boolean }} [options]
 * @returns {{ track: MediaStreamTrack, release: () => void } | null} null
 *   while the player has no audio graph
 */
export function tapPlayerAudio(player, { beforeVolume = false } = {}) {
    const { audioContext } = player;
    const node = beforeVolume ? player.mixNode : player.gainNode;
    if (!audioContext || !node) return null;

    const destination = audioContext.createMediaStreamDestination();
    node.connect(destination);
    const [track] = destination.stream.getAudioTracks();

    let released = false;
    const release = () => {
        if (released) return;
        released = true;
        try { node.disconnect(destination); } catch { /* the graph is already gone */ }
        destination.stream.getTracks().forEach(t => t.stop());
    };

    if (!track) {
        release();
        return null;
    }
    return { track, release };
}
