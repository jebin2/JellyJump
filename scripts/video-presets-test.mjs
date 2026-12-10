/**
 * Tests what the Video & Audio Tracks tool makes of a video by each preset
 * (processing/tracks/VideoPresets.js), on the kinds of file a library holds.
 *
 *   node scripts/video-presets-test.mjs
 */
import {
    VIDEO_PRESETS, DEFAULT_VIDEO_PRESET, videoPreset, planVideo, canReencode, scaledSize, targetBitrate,
    estimateVideoBitrate, estimateVideoBytes,
} from '../assets/js/processing/tracks/VideoPresets.js';

let pass = 0, fail = 0;
const check = (got, want, label) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); }
};

// Real files, as ffprobe and the app describe them.
const webDl = { codec: 'avc', codecString: 'avc1.4d4028', width: 1920, height: 1080, fps: 23.976, bitrate: 4_500_000 };
const fansub = { codec: 'avc', codecString: 'avc1.640028', width: 1920, height: 1080, fps: 23.976, bitrate: 7_500_000 };
const x265 = { codec: 'hevc', codecString: 'hev1.2.4.L120.90', width: 1920, height: 958, fps: 23.976, bitrate: 2_800_000 };
const hevc8 = { codec: 'hevc', codecString: 'hvc1.1.6.L120.90', width: 1920, height: 1080, fps: 24, bitrate: 3_000_000 };
const dvdRip = { codec: 'avc', codecString: 'avc1.4d401e', width: 720, height: 304, fps: 23.976, bitrate: 650_000 };
const uhd = { codec: 'avc', codecString: 'avc1.640033', width: 3840, height: 2160, fps: 24, bitrate: 20_000_000 };
const vp9 = { codec: 'vp9', codecString: 'vp09.00.40.08', width: 1920, height: 1080, fps: 30, bitrate: 2_000_000 };
const hi10 = { codec: 'avc', codecString: 'avc1.6e0028', width: 1920, height: 1080, fps: 24, bitrate: 6_000_000 };

console.log('the presets');
check(DEFAULT_VIDEO_PRESET, 'best', 'Best is picked to begin with');
check(VIDEO_PRESETS.map(p => p.id), ['best', 'small', 'high', 'raw'], 'Best, Small, High and Raw, as for audio');
check(videoPreset('nonsense').id, 'best', 'an unknown preset is Best');

console.log('sizes and bitrates');
check(scaledSize(1920, 1080, 1080), { width: 1920, height: 1080, scaled: false }, '1080p stays 1080p');
check(scaledSize(3840, 2160, 1080), { width: 1920, height: 1080, scaled: true }, '4K comes down to 1080p');
check(scaledSize(1920, 958, 720), { width: 1444, height: 720, scaled: true }, 'scope 1080p to 720 lines, both sides even');
check(scaledSize(1080, 1920, 720), { width: 720, height: 1280, scaled: true }, 'portrait counts its shorter side');
check(scaledSize(720, 304, 1080), { width: 720, height: 304, scaled: false }, 'never scaled up');
check(targetBitrate(4_000_000, 1920, 1080, 24), 4_000_000, 'Best: 4 Mbps for 1080p24, where it measured ~41 dB');
check(targetBitrate(4_000_000, 720, 304, 24) > 700_000, true, 'a small picture gets more bits per pixel, not starved');
check(targetBitrate(4_000_000, 1920, 1080, 60) > targetBitrate(4_000_000, 1920, 1080, 24) * 1.9, true, '60 fps gets more, though not 2.5 times more');
check(targetBitrate(4_000_000, 1920, 1080, null), targetBitrate(4_000_000, 1920, 1080, 24), 'an unknown frame rate counts as 24');
check(targetBitrate(4_000_000, 160, 90, 24), 300_000, 'never under 300 kbps');

console.log('what can be re-encoded here');
check([webDl, fansub, hevc8, vp9, dvdRip].map(canReencode), [true, true, true, true, true], '8-bit H.264, HEVC and VP9');
check([canReencode(x265), canReencode(hi10)], [false, false], 'not 10-bit HEVC or H.264: they fail on the first frame');
check(canReencode({ ...webDl, decodable: false }), false, 'nor anything the browser says it cannot decode');

console.log('Best');
check(planVideo('best', webDl).mode, 'copy', 'a lean 1080p H.264 web release keeps its video: re-encoding would save almost nothing');
check(planVideo('best', webDl).audioBitrate, 192_000, 'its audio still made small');
const fs = planVideo('best', fansub);
check([fs.mode, fs.width, fs.height, fs.bitrate], ['encode', 1920, 1080, 3_997_000], 'a heavy 7.5 Mbps H.264 comes down to ~4 Mbps');
check(planVideo('best', x265).mode, 'copy', '10-bit x265 is copied: nothing here can decode it');
check(planVideo('best', x265).note.includes("can't be re-encoded"), true, 'and says why');
const h = planVideo('best', hevc8);
check([h.mode, h.bitrate], ['encode', 4_000_000], 'HEVC that decodes goes to H.264 so it plays everywhere');
const v = planVideo('best', vp9);
check([v.mode, v.bitrate], ['encode', 3_600_000], 'VP9 to H.264, capped at what the source could use (2 Mbps VP9 x1.8)');
// Big Buck Bunny, 2.93 Mbps 1080p30 x264, to 720p: measured starved at 1.3 Mbps (31 dB).
const bbb = planVideo('small', { codec: 'avc', codecString: 'avc1.640028', width: 1920, height: 1080, fps: 30, bitrate: 2_930_000 });
check([bbb.mode, bbb.height, bbb.bitrate > 1_900_000], ['encode', 720, true], `a lean source scaled down is not starved (${(bbb.bitrate / 1e6).toFixed(2)} Mbps)`);
check(planVideo('best', dvdRip).mode, 'copy', 'a small DVD rip is already small');
const u = planVideo('best', uhd);
check([u.mode, u.width, u.height, u.bitrate], ['encode', 1920, 1080, 4_000_000], '4K H.264 to 1080p at ~4 Mbps');
check(planVideo('best', { ...webDl, bitrate: 0 }).mode, 'copy', 'H.264 of unknown bitrate is copied rather than guessed at');

console.log('Small and High');
const s = planVideo('small', webDl);
check([s.mode, s.height, s.bitrate, s.audioBitrate], ['encode', 720, 1_903_730, 128_000], 'Small: 720p at ~1.9 Mbps, audio 128k');
check(planVideo('small', dvdRip).mode, 'copy', 'Small does not re-encode what is smaller already');
check(planVideo('high', webDl).mode, 'copy', 'High copies the web release: it is under 6 Mbps');
const hf = planVideo('high', fansub);
check([hf.mode, hf.bitrate], ['encode', 5_995_499], 'High re-encodes the 7.5 Mbps one at ~6 Mbps');
check(planVideo('raw', fansub), { mode: 'raw', width: 1920, height: 1080, bitrate: null, audioBitrate: null, note: '' }, 'Raw is the video track alone, as before');

console.log('estimates');
// Crew Girl S01E01: 2.40 GiB, 3340 s, two 5.1 E-AC-3 tracks of 640k and 768k.
const crew = estimateVideoBitrate(2_582_026_035, 3340, [{ channels: 6, bitrate: 640_000 }, { channels: 6, bitrate: 768_000 }]);
check(crew > 4_000_000 && crew < 5_000_000, true, `the video's own bitrate from the file size (${(crew / 1e6).toFixed(2)} Mbps)`);
check(estimateVideoBitrate(null, 3340, []), 0, 'unknown without a size');
check(estimateVideoBitrate(1000, 10, [{ channels: 6 }]), 0, 'never below zero');
const bytes = estimateVideoBytes(planVideo('best', { ...webDl, bitrate: crew }), crew, 3340, { codec: 'eac3', channels: 6 });
check(bytes > 1.7e9 && bytes < 2.1e9, true, `Crew Girl by Best: ~${(bytes / 2 ** 30).toFixed(2)} GiB from 2.40`);
const enc = estimateVideoBytes(planVideo('small', webDl), webDl.bitrate, 3340, { codec: 'eac3', channels: 6 });
check(Math.round(enc / 1e6), 857, 'by Small, ~860 MB');
check(estimateVideoBytes(planVideo('raw', webDl), webDl.bitrate, 3340, null), null, 'no estimate for Raw');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
