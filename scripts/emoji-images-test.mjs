/**
 * Tests where each emoji's picture comes from (EmojiImages.js).
 *
 * What matters: every emoji the picker offers has a picture in every look,
 * so nobody picks one and gets a blank; a look that lacks an emoji (flags in
 * Noto's flat set and in Fluent) falls back to Noto 3D rather than the font;
 * and a painter's name ("crown") is never sent off as an emoji.
 *
 *   node scripts/emoji-images-test.mjs
 */
let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

const {
    emojiImageUrl, setEmojiStyle, getEmojiStyle, prepareEmojiStyle, isEmojiStyleReady, DEFAULT_EMOJI_STYLE,
    emojiKey, splitEmoji,
} = await import('../assets/js/shared/utils/EmojiImages.js');
const { SERVICES } = await import('../assets/js/shared/config/services.js');
const { EMOJI_GROUPS } = await import('../assets/js/ui/player/EmojiData.js');
const { FLUENT } = await import('../assets/js/shared/utils/EmojiFluentMap.js');

const all = EMOJI_GROUPS.flatMap(g => g.items.map(i => i.slice(0, i.indexOf(' '))));

check(getEmojiStyle() === DEFAULT_EMOJI_STYLE && DEFAULT_EMOJI_STYLE === 'noto3d', 'Noto 3D is the default look');
check(/@[0-9a-f]{40}\/$/.test(SERVICES.notoEmoji) && /@[0-9a-f]{40}\/$/.test(SERVICES.fluentEmoji),
    'both image sets are pinned to a commit');

// --- Noto -----------------------------------------------------------------------
check(emojiImageUrl('😀', 40) === `${SERVICES.notoEmoji}3D/png/72/emoji_u1f600.png`, 'a small emoji takes the 72px picture');
check(emojiImageUrl('😀', 160).endsWith('/3D/png/128/emoji_u1f600.png'), 'a rain piece takes the 128px picture');
check(emojiImageUrl('😀', 600).endsWith('/3D/png/512/emoji_u1f600.png'), 'a big sticker takes the 512px picture');
check(emojiImageUrl('❤️', 72).endsWith('/emoji_u2764.png'), 'U+FE0F is left out of the name, as Noto names its files');
check(emojiImageUrl('👩‍❤️‍👨', 72).endsWith('/emoji_u1f469_200d_2764_200d_1f468.png'), 'a joined sequence keeps its joiners');
check(emojiImageUrl('#️⃣', 72).endsWith('/emoji_u0023_20e3.png'), 'a keycap is an emoji too');
check(emojiImageUrl('crown', 96) === null && emojiImageUrl('@petal-rose', 96) === null && emojiImageUrl('', 96) === null,
    "a painter's name is never looked up as an emoji");
check(emojiImageUrl('😀', 72, 'noto2d').includes('/2D/png/72/'), 'Classic is Noto 2D');
check(emojiImageUrl('🇮🇳', 72, 'noto2d').includes('/3D/png/'), 'Classic has no flags; they come from Noto 3D');
check(emojiImageUrl('😀', 72, 'system') === null, 'the device look draws the font');

// --- Fluent -------------------------------------------------------------------
check(emojiImageUrl('😀', 72, 'fluent').includes('/3D/png/'), 'Fluent answers with Noto 3D until its map has loaded');
await prepareEmojiStyle('fluent');
check(isEmojiStyleReady('fluent'), 'Fluent is ready once its map is in');
check(emojiImageUrl('😀', 72, 'fluent') === `${SERVICES.fluentEmoji}assets/Grinning%20face/3D/grinning_face_3d.png`,
    "Fluent's picture is found by its folder");
check(emojiImageUrl('👍', 72, 'fluent').endsWith('/Thumbs%20up/Default/3D/thumbs_up_3d_default.png'),
    'an emoji with skin tones takes the default tone');
check(emojiImageUrl('🇮🇳', 72, 'fluent').startsWith(SERVICES.notoEmoji), 'Fluent has no flags; they come from Noto 3D');
check(Object.keys(FLUENT).length > 1500, `Fluent covers most of the picker (${Object.keys(FLUENT).length} of ${all.length})`);

// --- every emoji, every look ------------------------------------------------------
const looks = ['noto3d', 'noto2d', 'fluent'];
const blanks = looks.flatMap(look => all.filter(e => !emojiImageUrl(e, 72, look)).map(e => `${look}:${e}`));
check(blanks.length === 0, `every one of the ${all.length} emoji has a picture in every look${blanks.length ? ` (missing ${blanks.slice(0, 8).join(' ')})` : ''}`);
const once = new Set(all);
check(once.size === all.length, 'no emoji is offered twice');

// --- each pick keeps its set ----------------------------------------------------------
check(emojiKey('👑', 'fluent') === 'fluent:👑' && emojiKey('fluent:👑', 'noto2d') === 'noto2d:👑', 'a pick is the emoji and its set');
check(splitEmoji('fluent:👑').char === '👑' && splitEmoji('fluent:👑').look === 'fluent', 'a key splits back into emoji and set');
check(splitEmoji('👑').look === DEFAULT_EMOJI_STYLE, 'a bare emoji (packs, older scenes) is Noto 3D');
setEmojiStyle('fluent');
check(getEmojiStyle() === 'fluent', 'the pickers can show another set');
check(emojiImageUrl('noto2d:❤️', 72).includes('/2D/') && emojiImageUrl('fluent:👑', 72).startsWith(SERVICES.fluentEmoji)
    && emojiImageUrl('noto3d:😀', 72).includes('/3D/'), 'picks from different sets draw in their own sets, side by side');
check(emojiImageUrl('😀', 72).includes('/3D/'), 'switching what the pickers show leaves earlier picks alone');
check(emojiImageUrl('system:😀', 72) === null, "a pick from the device's set draws the font");
check(emojiImageUrl('noto3d:😀', 72, 'noto2d').includes('/2D/'), 'a grid can show any emoji in the set it is browsing');
setEmojiStyle('nonsense');
check(getEmojiStyle() === DEFAULT_EMOJI_STYLE, 'an unknown look goes back to the default');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
