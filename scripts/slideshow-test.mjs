/**
 * Tests slideshow canvas-size and codec planning (processing/slideshow/SlideshowPlan.js).
 *
 *   node scripts/slideshow-test.mjs
 */
import {
    SLIDESHOW_VIDEO_CODECS,
    toEvenUp,
    rawCanvasSize,
    candidateCanvasSizes,
    selectSlideshowEncoding,
} from '../assets/js/processing/slideshow/SlideshowPlan.js';

let pass = 0, fail = 0;
const check = (got, want, label) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); }
};

console.log('rawCanvasSize & toEvenUp');
check(toEvenUp(1), 2, '1 rounds up to 2');
check(toEvenUp(1919), 1920, 'odd width rounds up to even');
check(toEvenUp(1080), 1080, 'even height stays unchanged');
check(rawCanvasSize([{ width: 4032, height: 3024 }]), { width: 4032, height: 3024 }, 'single 12MP photo keeps native size');
check(
    rawCanvasSize([{ width: 3840, height: 2160 }, { width: 2160, height: 3840 }]),
    { width: 3840, height: 3840 },
    'mixed landscape + portrait takes max of each axis'
);
check(
    rawCanvasSize([{ width: 641, height: 479 }]),
    { width: 642, height: 480 },
    'odd image dimensions become even'
);

let zeroThrew = false;
try { rawCanvasSize([{ width: 0, height: 0 }]); } catch { zeroThrew = true; }
check(zeroThrew, true, 'zero-dimension images throw');

console.log('\ncandidateCanvasSizes');
const small = candidateCanvasSizes(400, 300);
check(small, [{ width: 400, height: 300 }], 'small image has no unnecessary downscales');

const phone12mp = candidateCanvasSizes(4032, 3024);
check(phone12mp[0], { width: 4032, height: 3024 }, 'starts with native 4032x3024');
check(phone12mp.every(s => s.width % 2 === 0 && s.height % 2 === 0), true, 'all candidates are even');
check(phone12mp[1].width * phone12mp[1].height <= 3840 * 2160, true, 'first fallback fits within 4K UHD pixel budget');
check(
    Math.abs((phone12mp[1].width / phone12mp[1].height) - (4032 / 3024)) < 0.01,
    true,
    'scaled candidate preserves 4:3 aspect ratio'
);

const pano = candidateCanvasSizes(12000, 400);
check(pano[1].width <= 3840 && pano[1].height >= 2, true, 'ultra-wide panorama clamps longest edge to 3840');

console.log('\nselectSlideshowEncoding');
check([...SLIDESHOW_VIDEO_CODECS], ['avc', 'vp9', 'av1'], 'prefers H.264, then VP9, then AV1');

// Typical Chromium OpenH264: rejects 4032x3024 (> ~8.9M px), accepts <= 4K UHD
const avcScaled = await selectSlideshowEncoding({
    width: 4032,
    height: 3024,
    canEncode: async (codec, w, h) => codec === 'avc' && w * h <= 3840 * 2160 && Math.max(w, h) <= 4096,
});
check(avcScaled.codec, 'avc', 'keeps avc by scaling 12MP photo into H.264 pixel ceiling');
check(avcScaled.width * avcScaled.height <= 3840 * 2160, true, 'picked size fits H.264 ceiling');

// Hardware encoder capped at 1080p
const mobile1080 = await selectSlideshowEncoding({
    width: 6000,
    height: 4000,
    canEncode: async (codec, w, h) => codec === 'avc' && w <= 1920 && h <= 1920 && w * h <= 1920 * 1080,
});
check(mobile1080.codec, 'avc', 'keeps avc on 1080p-capped encoders');
check(mobile1080.width * mobile1080.height <= 1920 * 1080, true, 'scales 24MP DSLR photo down to 1080p budget');

// Linux Chromium / Electron without H.264 encoder: falls back to VP9
const vp9Fallback = await selectSlideshowEncoding({
    width: 1920,
    height: 1080,
    canEncode: async (codec) => codec === 'vp9',
});
check(vp9Fallback, { codec: 'vp9', width: 1920, height: 1080 }, 'falls back to VP9 when avc is unavailable');

// Neither AVC nor VP9, only AV1
const av1Fallback = await selectSlideshowEncoding({
    width: 1280,
    height: 720,
    canEncode: async (codec) => codec === 'av1',
});
check(av1Fallback, { codec: 'av1', width: 1280, height: 720 }, 'falls back to AV1 when avc and vp9 are unavailable');

// No encoder at all throws a readable error
let noEncThrew = false;
try {
    await selectSlideshowEncoding({ width: 640, height: 480, canEncode: async () => false });
} catch (err) {
    noEncThrew = /cannot encode video/i.test(err.message);
}
check(noEncThrew, true, 'throws clear error when no codec can encode');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
