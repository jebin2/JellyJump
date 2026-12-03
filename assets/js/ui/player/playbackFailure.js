// @ts-check
/**
 * Why an item did not play, in the user's words.
 *
 * The player reports what the browser or the demuxer said ("Failed to
 * fetch", "Input has an unsupported or unrecognizable format."), which says
 * nothing to a person who pressed a channel.
 *
 * @param {{url?: string|null, title?: string, isStream?: boolean, isRemoteLibrary?: boolean}} item
 * @param {string} error - what the player reported
 * @param {string} [pageProtocol] - the page's own, `https:` on the live site
 * @returns {string}
 */
export function explainPlaybackFailure(item, error, pageProtocol = globalThis.location?.protocol) {
    const url = item.url ?? '';
    if (pageProtocol === 'https:' && /^http:\/\//i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)[:/]/i.test(url)) {
        return 'Its address starts with http://, which browsers block on a secure page like this one.';
    }
    const status = /\b(4\d\d|5\d\d)\b/.exec(error)?.[1];
    if (status === '403' || status === '451') {
        return item.isStream
            ? 'The channel refused to play here. Many are limited to some countries.'
            : `The server refused to send it (${status}).`;
    }
    if (status) return `The server answered with an error (${status}).`;
    if (/failed to fetch|networkerror|load failed|did not answer|err_network/i.test(error)) {
        if (item.isRemoteLibrary) return 'The machine sharing it cannot be reached. Is it on?';
        return item.isStream
            ? 'The channel is off the air, or does not allow playing on other sites.'
            : 'The server cannot be reached, or does not allow playing on other sites.';
    }
    if (/unsupported or unrecognizable format/i.test(error)) {
        const kind = /\.([a-z0-9]{2,4})$/i.exec((item.isStream ? url.split(/[?#]/)[0] : item.title) ?? '')?.[1];
        return `Browsers cannot play this kind of file${kind ? ` (${kind.toUpperCase()})` : ''}.`;
    }
    return error;
}
