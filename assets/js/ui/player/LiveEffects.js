/**
 * Everything the Effects panel puts on the picture, taken off and given back
 * as one piece.
 *
 * A camera recording films the canvas, so the effects are already in the
 * file. When it is played back they must not be drawn a second time on top
 * -- that showed every sticker and prop from the first second, wherever and
 * whenever they had really been added. So stopping a camera take puts the
 * effects away, and the next camera take gets them back.
 *
 * Stickers are left out of the hand-back: they were placed for that take.
 */

/**
 * @typedef {object} EffectsSnapshot
 * @property {ReturnType<import('./VideoFilters.js').VideoFilters['getState']>} looks
 * @property {ReturnType<import('./DecorationLayer.js').DecorationLayer['getState']>} scene
 * @property {Record<string, string|null>} faces
 */

/** @param {any} player */
export function hasLiveEffects(player) {
    return !!(player.videoFilters?.isActive() || player.decorations?.isActive()
        || player.faces?.isActive() || player.stickers?.stickers.length);
}

/**
 * Take every effect off the picture.
 * @param {any} player
 * @returns {EffectsSnapshot|null} what was on, or null when nothing was
 */
export function takeEffects(player) {
    if (!hasLiveEffects(player)) return null;
    const snapshot = {
        looks: player.videoFilters?.getState(),
        scene: player.decorations?.getState(),
        faces: player.faces?.getState() || {},
    };
    player.videoFilters?.reset();
    player.decorations?.clear();
    player.faces?.clear();
    player.stickers?.clear();
    announce(player);
    return snapshot;
}

/**
 * Put back what takeEffects() took, unless something new was picked since.
 * @param {any} player
 * @param {EffectsSnapshot|null} snapshot
 * @returns {boolean} whether anything was put back
 */
export function restoreEffects(player, snapshot) {
    if (!snapshot || hasLiveEffects(player)) return false;
    if (snapshot.looks) player.videoFilters?.setState(snapshot.looks);
    if (snapshot.scene) player.decorations?.applyState(snapshot.scene);
    for (const [slot, key] of Object.entries(snapshot.faces)) player.faces?.setProp(slot, key);
    announce(player);
    return true;
}

/** The panel redraws its buttons on this. */
function announce(player) {
    player.container?.dispatchEvent(new CustomEvent('effectschange'));
}
