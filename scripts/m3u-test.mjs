/**
 * Channel lists (M3U): reading the names, the folders they go in, checking
 * which ones work, and what the user is told when one does not play.
 *
 *   node scripts/m3u-test.mjs
 */
import { M3UParser } from '../assets/js/shared/utils/M3UParser.js';
import { channelItems, checkChannels } from '../assets/js/shared/services/ChannelList.js';
import { displayTitle, canDownloadItem } from '../assets/js/ui/player/PlaylistItemKind.js';
import { explainPlaybackFailure } from '../assets/js/ui/player/playbackFailure.js';

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

const LIST = `#EXTM3U
#EXTINF:-1 tvg-id="a" group-title="News",24/7 News, Live (720p)
https://tv.example/a.m3u8
#EXTINF:-1 tvg-id="b" http-user-agent="Mozilla/5.0 (X11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0" group-title="Animation;Kids",Toons [Not 24/7]
https://tv.example/b.m3u8
#EXTINF:-1 group-title="News",Second
https://tv.example/c.m3u8
#EXTINF:-1,Plain
https://tv.example/d.m3u8
`;

console.log('\nnames');
{
    const names = M3UParser.parse(LIST).map(c => c.name);
    check(names[0] === '24/7 News, Live (720p)', `a comma in the name stays (${names[0]})`);
    check(names[1] === 'Toons [Not 24/7]', `a comma in a quoted attribute does not start it (${names[1]})`);
    check(names[3] === 'Plain', 'a channel without attributes');
    check(M3UParser._nameOf('#EXTINF:-1 tvg-id="x group-title="News",Odd') === 'Odd', 'a quote left open does not lose it');
}

console.log('\nfolders');
{
    const items = channelItems(M3UParser.parse(LIST), 'https://lists.example/iptv/index.m3u');
    const named = channelItems(M3UParser.parse(LIST), 'https://lists.example/my_channels.m3u');
    check(items.every(i => i.path.split('/').length === 3), `a slash in a name makes no folder (${items.map(i => i.path)})`);
    check(items.every(i => i.path.startsWith('lists.example/')), 'a list called "index" is named after its site');
    check(named[0].path.startsWith('My channels/'), 'another after its file');
    check(items.map(i => i.title).join('|') === 'Toons [Not 24/7]|24/7 News, Live (720p)|Second|Plain',
        'in the order of the folders, so Next plays the one below, under the first of several groups');
}

console.log('\nchecking which work');
{
    const realFetch = globalThis.fetch;
    let running = 0, most = 0;
    const methods = new Set();
    globalThis.fetch = async (url, init) => {
        methods.add(init?.method ?? 'GET');
        most = Math.max(most, ++running);
        await new Promise(r => setTimeout(r, 5));
        running--;
        if (url.includes('cors')) throw new TypeError('Failed to fetch');
        return new Response('', { status: url.includes('gone') ? 404 : 200 });
    };
    const items = ['ok.m3u8', 'gone.m3u8', 'cors.m3u8', 'proxy.php?id=4'].map(u => ({ url: `https://tv.example/${u}` }));
    const result = await checkChannels(items);
    check(items.map(i => i.isBroken).join() === 'false,true,true,false', `told apart, whatever the address ends in (${items.map(i => i.isBroken)})`);
    check(result.valid === 2 && result.broken === 2, 'and counted');
    check([...methods].join() === 'GET', 'asked the way the player asks');

    const many = Array.from({ length: 200 }, (_, i) => ({ url: `https://tv.example/ok${i}.m3u8` }));
    const stop = new AbortController();
    await checkChannels(many, (done) => { if (done === 30) stop.abort(); }, stop.signal);
    const checked = many.filter(i => i.isBroken !== undefined).length;
    check(most > 4, `several at once (${most})`);
    check(checked >= 30 && checked < 60, `stopping stops it, and leaves the rest unmarked (${checked} of 200)`);

    // Every list has servers that are gone: waiting out each of their channels
    // was most of the time a check took.
    const realTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...rest) => realTimeout(fn, ms / 100, ...rest);
    const perServer = new Map();
    let all = 0, mostAll = 0, mostOne = 0, askedGone = 0;
    globalThis.fetch = (url, { signal }) => new Promise((resolve, reject) => {
        const { host } = new URL(url);
        const here = (perServer.get(host) ?? 0) + 1;
        perServer.set(host, here);
        mostOne = Math.max(mostOne, here);
        mostAll = Math.max(mostAll, ++all);
        const end = (how) => () => { if (perServer.get(host) !== null) { perServer.set(host, perServer.get(host) - 1); all--; } how(); };
        if (host === 'gone.example') { askedGone++; signal.addEventListener('abort', end(() => reject(new DOMException('', 'AbortError'))), { once: true }); }
        else realTimeout(end(() => resolve(new Response(''))), 5);
    });
    const mixed = Array.from({ length: 600 }, (_, i) => ({ url: i % 3 ? `https://s${i % 40}.example/${i}` : `https://gone.example/${i}` }));
    const mixedResult = await checkChannels(mixed);
    globalThis.setTimeout = realTimeout;
    check(mostAll > 30 && mostOne <= 6, `many at once, few on one server (${mostAll}, ${mostOne})`);
    check(askedGone < 20 && mixedResult.broken === 200 && mixedResult.valid === 400, `a server that never answers is given up on (asked ${askedGone} times for 200)`);
    check(mixed.every(i => i.isBroken === i.url.includes('gone')), 'and every channel is marked');
    globalThis.fetch = realFetch;
}

console.log('\nin the list');
{
    check(displayTitle({ title: '3.16 Channel (1080p) [Geo-blocked]', isStream: true }) === '3.16 Channel (1080p) [Geo-blocked]', 'a channel is called what it is called');
    check(displayTitle({ title: 'my_clip-one.MP4' }) === 'My Clip One', 'a file\'s name is tidied up');
    check(displayTitle({ title: 'Concert Vol. 2' }) === 'Concert Vol. 2', 'and keeps a dot that starts no extension');
    check(!canDownloadItem({ isStream: true }) && !canDownloadItem({ isYouTube: true }) && canDownloadItem({ title: 'a.mp4', url: 'https://x.example/a.mp4' }),
        'a channel and a YouTube video have no file to download');
}

console.log('\nwhy it did not play');
{
    const why = (item, error, page = 'https:') => explainPlaybackFailure(item, error, page);
    check(/http:\/\//.test(why({ url: 'http://tv.example/a.m3u8', isStream: true }, 'Failed to fetch')), 'an http address on a secure page');
    check(/off the air/.test(why({ url: 'http://tv.example/a.m3u8', isStream: true }, 'Failed to fetch', 'http:')), 'but not where that is allowed');
    check(/countries/.test(why({ url: 'https://tv.example/a.m3u8', isStream: true }, 'Error fetching: 403 Forbidden')), 'a channel limited to some countries');
    check(/machine/.test(why({ url: 'https://pc.example/api/stream/1', isRemoteLibrary: true }, 'Failed to fetch')), 'a shared library out of reach');
    check(/\(AVI\)/.test(why({ title: 'old.avi', url: 'https://pc.example/x' }, 'Input has an unsupported or unrecognizable format.')), 'a kind of file browsers cannot play');
    check(why({ title: 'a.mp4' }, 'This file is empty') === 'This file is empty', 'anything else as it was said');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
