// @ts-check
/**
 * FilterSets - one-tap scenes: a colour grade, something in the air, a frame
 * and the finishing light, chosen to go together.
 *
 * Each is only data. Applying one goes through the same VideoFilters and
 * DecorationLayer calls the individual controls use, so a set is never a
 * special case anywhere else -- the export, the screenshot and the preview
 * all see an ordinary combination of ordinary settings, and anything a set
 * turned on can be tweaked or turned off by hand afterwards.
 */
import { ensureGradeFilter, gradeMatrix } from './VideoFilters.js';

/**
 * @typedef {Object} FilterSet
 * @property {string} id
 * @property {string} name
 * @property {string} emoji
 * @property {string} blurb
 * @property {Object} look - VideoFilters state (grade, gradeIntensity, sliders, effect)
 * @property {Object} scene - DecorationLayer state
 */

/** @type {FilterSet[]} */
export const FILTER_SETS = [
    {
        id: 'datenight', name: 'Date Night', emoji: '💘', blurb: 'Rosé tones, falling rose petals, hearts in the corners',
        look: { grade: 'rose', gradeIntensity: 85, saturation: 108 },
        scene: { rain: 'roses', density: 45, border: 'heartcorner', finishes: ['glow'] },
    },
    {
        id: 'sakura', name: 'Sakura Dream', emoji: '🌸', blurb: 'Soft pastels and cherry blossoms drifting down',
        look: { grade: 'pastel', gradeIntensity: 70, brightness: 104 },
        scene: { rain: 'sakura', density: 70, border: 'floral', finishes: ['glow'] },
    },
    {
        id: 'golden', name: 'Golden Hour', emoji: '🌅', blurb: 'Warm sunset light, glowing bokeh, a gold frame',
        look: { grade: 'golden', gradeIntensity: 100, contrast: 104 },
        scene: { rain: 'bokeh', density: 34, border: 'gold', finishes: ['leak'] },
    },
    {
        id: 'forever', name: 'Forever Yours', emoji: '💍', blurb: 'Blush glow, glossy hearts and a caption in gold',
        look: { grade: 'blush', gradeIntensity: 90 },
        scene: { rain: 'hearts', density: 28, border: 'gold', caption: 'Forever yours ♡', finishes: ['glow'] },
    },
    {
        id: 'starry', name: 'Starry Night', emoji: '✨', blurb: 'Moonlit blues with sparkles twinkling everywhere',
        look: { grade: 'moonlight', gradeIntensity: 80 },
        scene: { rain: 'sparkles', density: 80, border: 'sparkle', finishes: ['vignette'] },
    },
    {
        id: 'memory', name: 'Our Memory', emoji: '📸', blurb: 'A film-toned instant photo with your words on it',
        look: { grade: 'film', gradeIntensity: 100 },
        scene: { border: 'polaroid', caption: 'us ♡', finishes: ['grain', 'leak'] },
    },
    {
        id: 'neon', name: 'Neon Love', emoji: '💜', blurb: 'Glowing neon frame with hearts floating up',
        look: { grade: 'lavender', gradeIntensity: 90, contrast: 110 },
        scene: { rain: 'loveup', density: 26, border: 'neonlove', finishes: ['vignette'] },
    },
    {
        id: 'cozyrain', name: 'Cozy Rain', emoji: '🌧️', blurb: 'Moody cinematic grade, real rain, wide-screen bars',
        look: { grade: 'cinematic', gradeIntensity: 100, brightness: 94 },
        scene: { rain: 'rain', density: 170, wind: -0.3, border: 'cinema', finishes: ['vignette'] },
    },
    {
        id: 'winter', name: 'Winter Wonderland', emoji: '❄️', blurb: 'Frosty light and soft snowflakes',
        look: { grade: 'moonlight', gradeIntensity: 50, brightness: 108 },
        scene: { rain: 'snow', density: 120, border: 'winter' },
    },
    {
        id: 'fairy', name: 'Fairy Garden', emoji: '🦋', blurb: 'Butterflies, flowers and a sunlit leak',
        look: { grade: 'golden', gradeIntensity: 60 },
        scene: { rain: 'butterflies', density: 14, border: 'floral', finishes: ['leak'] },
    },
    {
        id: 'summer', name: 'Summer Night', emoji: '🌙', blurb: 'Fireflies drifting in a warm, dark evening',
        look: { grade: 'cinematic', gradeIntensity: 70, brightness: 92 },
        scene: { rain: 'fireflies', density: 50, finishes: ['vignette'] },
    },
    {
        id: 'celebrate', name: 'Celebration', emoji: '🎆', blurb: 'Fireworks over a cinema-wide picture',
        look: { grade: 'pop', gradeIntensity: 55 },
        scene: { rain: 'fireworks', density: 56, border: 'cinema' },
    },
    {
        id: 'birthday', name: 'Birthday', emoji: '🎂', blurb: 'Confetti, balloons and a big happy birthday',
        look: { grade: 'pop', gradeIntensity: 70 },
        scene: { rain: 'confetti', density: 90, border: 'party', caption: 'Happy Birthday! 🎉', captionStyle: 'bold' },
    },
    {
        id: 'oldfilm', name: 'Old Film', emoji: '🎞️', blurb: 'Vintage tones on a rolling strip of film',
        look: { grade: 'vintage', gradeIntensity: 100 },
        scene: { border: 'film', finishes: ['grain', 'vignette'] },
    },
];

/** Every look key a set may carry, with the value that means "untouched". */
const LOOK_DEFAULTS = {
    brightness: 100, contrast: 100, saturation: 100, sepia: 0, grayscale: 0, hueRotate: 0,
    blur: 0, invert: 0, effect: null, grade: null, gradeIntensity: 100,
};

/**
 * A set's look as a CSS / canvas filter string, for drawing its preview.
 * @param {Object} look
 */
export function lookFilter(look) {
    const l = { ...LOOK_DEFAULTS, ...look };
    const tokens = [];
    if (l.grade) {
        const id = `jj-grade-${l.grade}-${Math.round(l.gradeIntensity)}`;
        ensureGradeFilter(id, gradeMatrix(l.grade, l.gradeIntensity));
        tokens.push(`url(#${id})`);
    }
    if (l.brightness !== 100) tokens.push(`brightness(${l.brightness / 100})`);
    if (l.contrast !== 100) tokens.push(`contrast(${l.contrast / 100})`);
    if (l.saturation !== 100) tokens.push(`saturate(${l.saturation / 100})`);
    return tokens.join(' ') || 'none';
}

/**
 * Put a set on the player. Replaces whatever look and scene were there, but
 * keeps a caption the person typed themselves -- a set should not delete
 * someone's "I love you" to put its own words in.
 *
 * @param {any} player
 * @param {FilterSet} set
 * @param {{keepCaption?: string}} [options]
 */
export function applyFilterSet(player, set, { keepCaption } = {}) {
    player.videoFilters?.setState({ ...LOOK_DEFAULTS, ...set.look });
    const scene = { ...set.scene };
    if (keepCaption) scene.caption = keepCaption;
    player.decorations?.applyState(scene);
}

/**
 * Back to a plain picture: no look, nothing in the air, no frame.
 * @param {any} player
 * @param {{keepCaption?: string}} [options]
 */
export function clearFilterSet(player, { keepCaption } = {}) {
    player.videoFilters?.reset();
    player.decorations?.applyState({ caption: keepCaption || '' });
}
