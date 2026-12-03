/**
 * Tests the time fields' parsing and printing, what Multi-Cut keeps and
 * what Motion counts as a change (shared/utils/mediaUtils.js).
 *
 *   node scripts/media-utils-test.mjs
 */
import { changedShare, formatTime, keptSegments, parseTime } from '../assets/js/shared/utils/mediaUtils.js';

let pass = 0, fail = 0;
const check = (got, want, label) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); }
};

console.log('times');
check(formatTime(5.9996), '0:06.000', 'rounding carries into the seconds');
check(formatTime(3599.9999), '1:00:00.000', 'and into the hours');
check(formatTime(65.5), '1:05.500', 'minutes, seconds, milliseconds');
check(formatTime(NaN), '--:--', 'no time');
check([parseTime('1:02:03.5'), parseTime('1:05.500'), parseTime('7'), parseTime('0:01,250'), parseTime(' 12 ')],
    [3723.5, 65.5, 7, 1.25, 12], 'the ways a time is written');
check(['abc', '', '1:xx', '--:--', '1:2:3:4', '-5'].map(parseTime), [null, null, null, null, null, null], 'what is not a time is null, not 0');

console.log('what Multi-Cut keeps');
const s = (start, end) => ({ start, end });
check(keptSegments([s(2, 4)], 12), [s(0, 2), s(4, 12)], 'one cut');
check(keptSegments([s(0, 3), s(9, 12)], 12), [s(3, 9)], 'both ends');
check(keptSegments([s(0, 10), s(2, 4)], 12), [s(10, 12)], 'a cut inside another brings nothing back');
check(keptSegments([s(5, 8), s(3, 6)], 12), [s(0, 3), s(8, 12)], 'overlapping, out of order');
check(keptSegments([s(0, 12)], 12), [], 'all of it');

console.log('what counts as motion');
const frame = (lit, level = 255) => new Uint8ClampedArray(400).map((_, i) => (Math.floor(i / 4) < lit ? level : 0));
check(changedShare(frame(0), frame(5)), 0.05, 'a small thing moving is its share of the picture');
check(changedShare(frame(0), frame(100, 8)), 0, 'compression noise all over is not');
check(changedShare(frame(0), new Uint8ClampedArray(4)), 1, 'another size is another picture');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
