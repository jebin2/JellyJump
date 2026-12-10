/**
 * Tests what the Video & Audio Tracks tool saves an audio track as, and the
 * stereo mixdown its encoding presets use
 * (processing/tracks/AudioPresets.js).
 *
 *   node scripts/audio-presets-test.mjs
 */
import {
    AUDIO_PRESETS, DEFAULT_AUDIO_PRESET, audioPreset, planAudioExtraction, rawFormatFor,
    estimateAudioBytes, formatAudioSize, stereoMatrix, mixGain, softLimit, mixToStereo,
} from '../assets/js/processing/tracks/AudioPresets.js';

let pass = 0, fail = 0;
const check = (got, want, label) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); }
};
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

console.log('the presets');
check(DEFAULT_AUDIO_PRESET, 'best', 'Best is picked to begin with');
check(AUDIO_PRESETS.map(p => p.id), ['best', 'small', 'high', 'raw'], 'Best, Small, High and Raw, in that order');
check(AUDIO_PRESETS.map(p => p.bitrate), [192000, 128000, 256000, null], 'their bitrates; Raw has none');
check(audioPreset('nonsense').id, 'best', 'an unknown preset is Best');

console.log('what a preset does to a track');
const eac3 = { codec: 'eac3', codecString: 'ec-3', channels: 6 };
const truehd = { codec: 'truehd', channels: 8 };
const aacStereo = { codec: 'aac', codecString: 'mp4a.40.2', channels: 2 };
const aac51 = { codec: 'aac', codecString: 'mp4a.40.2', channels: 6 };
const opus = { codec: 'opus', channels: 2 };
check(planAudioExtraction('best', eac3), { format: 'm4a', bitrate: 192000, note: '' }, 'Best re-encodes 5.1 E-AC-3 to AAC 192k');
check(planAudioExtraction('best', truehd), { format: 'm4a', bitrate: 192000, note: '' }, 'and 7.1 TrueHD');
check(planAudioExtraction('best', opus), { format: 'm4a', bitrate: 192000, note: '' }, 'and stereo Opus, which not everything plays');
check(planAudioExtraction('best', aac51).bitrate, 192000, 'and 5.1 AAC, which not everything plays either');
check(planAudioExtraction('best', aacStereo).bitrate, null, 'but copies AAC stereo: re-encoding it only loses quality');
check(planAudioExtraction('best', { codec: 'aac', channels: 1 }).bitrate, null, 'and AAC mono');
check(planAudioExtraction('small', aacStereo).bitrate, 128000, 'Small re-encodes even AAC stereo: a size was asked for');
check(planAudioExtraction('high', eac3).bitrate, 256000, 'High is 256k');
check(planAudioExtraction('raw', eac3), { format: 'm4a', bitrate: null, note: '' }, 'Raw copies E-AC-3 into an .m4a');
check([{ codec: 'mp3' }, { codec: 'flac' }, { codec: 'pcm-s16' }, { codec: '' }, { codec: 'dts' }].map(rawFormatFor),
    ['mp3', 'flac', 'wav', 'wav', 'm4a'], 'Raw keeps each codec in a container that holds it');

console.log('sizes');
check(estimateAudioBytes(192000, 7200), 176256000, 'two hours at 192k');
check(formatAudioSize(estimateAudioBytes(192000, 7200)), '~168 MB', 'reads as megabytes');
check([estimateAudioBytes(null, 60), estimateAudioBytes(192000, NaN), estimateAudioBytes(192000, 0)], [null, null, null], 'no estimate without a bitrate and a duration');
check(formatAudioSize(null), '', 'and nothing shown for it');
check(formatAudioSize(2 * 1024 ** 3), '~2.0 GB', 'gigabytes');

console.log('the mixdown');
const H = Math.SQRT1_2;
check(stereoMatrix(1), { left: [1], right: [1] }, 'mono goes to both sides');
check(stereoMatrix(2), { left: [1, 0], right: [0, 1] }, 'stereo stays as it is');
check(stereoMatrix(6), { left: [1, 0, H, 0, H, 0], right: [0, 1, H, 0, 0, H] }, '5.1: centre and surrounds at -3 dB, no LFE');
check(stereoMatrix(8), { left: [1, 0, H, 0, H, 0, H, 0], right: [0, 1, H, 0, 0, H, 0, H] }, '7.1 keeps the centre, where the dialogue is');
check(stereoMatrix(4), { left: [1, 0, H, 0], right: [0, 1, 0, H] }, 'quad has no centre');
check(stereoMatrix(5), { left: [1, 0, H, H, 0], right: [0, 1, H, 0, H] }, '5.0');
check([mixGain(1), mixGain(2), near(mixGain(6), H)], [1, 1, true], 'only multichannel is turned down, by 3 dB');

console.log('the limiter');
check([softLimit(0), softLimit(0.5), softLimit(-0.89)], [0, 0.5, -0.89], 'leaves everything up to -1 dBFS alone');
check([softLimit(2.4) <= 1, softLimit(2.4) > 0.99, softLimit(-5) >= -1, softLimit(1e9) <= 1], [true, true, true, true], 'never goes past full scale');
check(softLimit(-1.2), -softLimit(1.2), 'symmetric');
const d = 1e-6;
check(near((softLimit(0.89 + d) - softLimit(0.89)) / d, 1, 1e-3), true, 'no corner at the knee');
let rising = true, neverQuieter = true;
for (let x = 0; x < 1.5; x += 0.01) if (softLimit(x + 0.01) <= softLimit(x)) rising = false;
for (let x = 0; x < 10; x += 0.01) if (softLimit(x + 0.01) < softLimit(x)) neverQuieter = false;
check([rising, neverQuieter], [true, true], 'louder in is louder out, and never quieter even far past the knee');

console.log('mixing samples');
const frames = 4;
const plane = (...v) => Float32Array.from(v);
const silent = () => new Float32Array(frames);
const centreOnly = [silent(), silent(), plane(0.5, -0.5, 0, 0.25), silent(), silent(), silent()];
const [cl, cr] = mixToStereo(centreOnly, frames);
check([...cl].map(v => +v.toFixed(4)), [0.25, -0.25, 0, 0.125], 'dialogue in the centre reaches the left');
check([...cr], [...cl], 'and the right, equally');
const lfeOnly = [silent(), silent(), silent(), plane(1, 1, 1, 1), silent(), silent()];
check([...mixToStereo(lfeOnly, frames)[0]], [0, 0, 0, 0], 'the LFE is left out');
const loud = Array.from({ length: 8 }, () => plane(1, -1, 1, -1));
const [ll, lr] = mixToStereo(loud, frames);
check([...ll, ...lr].every(v => Math.abs(v) <= 1), true, 'every 7.1 channel at full scale still does not clip');
const [ml, mr] = mixToStereo([plane(0.3, -0.6, 0, 0.1)], frames);
check([[...ml], [...mr]].map(a => a.map(v => +v.toFixed(4))), [[0.3, -0.6, 0, 0.1], [0.3, -0.6, 0, 0.1]], 'mono is copied to both sides at the same level');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
