/**
 * Tests the software fallback for a hardware video decoder that fails on its
 * first frame (shared/media/VideoDecoderFallback.js), with a made-up
 * VideoDecoder: a real broken driver cannot be had on demand.
 *
 *   node scripts/video-decoder-fallback-test.mjs
 */
import { withSoftwareFallback } from '../assets/js/shared/media/VideoDecoderFallback.js';

let pass = 0, fail = 0;
const check = (ok, label) => {
    if (ok) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label}`); }
};

/** Decodes a task later. `broken(mode, index)` says which chunks fail. */
function makeNative(broken) {
    const configured = [];
    class FakeDecoder extends EventTarget {
        #init; #state = 'unconfigured'; #mode = ''; #queue = 0; #count = 0; #flushes = [];
        constructor(init) { super(); this.#init = init; }
        get state() { return this.#state; }
        get decodeQueueSize() { return this.#queue; }
        configure(config) {
            if (this.#state === 'closed') throw new Error('closed');
            this.#state = 'configured';
            this.#count = 0;
            this.#mode = config.hardwareAcceleration ?? 'no-preference';
            configured.push(this.#mode);
        }
        decode(chunk) {
            if (this.#state !== 'configured') throw new Error(this.#state);
            this.#queue++;
            setTimeout(() => {
                if (this.#state !== 'configured') return;
                this.#queue--;
                if (broken(this.#mode, this.#count++)) {
                    this.#state = 'closed';
                    const error = new Error(`${this.#mode} failed`);
                    for (const f of this.#flushes) f.reject(error);
                    this.#init.error(error);
                    return;
                }
                this.#init.output(chunk);
                this.dispatchEvent(new Event('dequeue'));
                if (!this.#queue) for (const f of this.#flushes.splice(0)) f.resolve();
            }, 0);
        }
        flush() {
            if (!this.#queue) return Promise.resolve();
            return new Promise((resolve, reject) => { this.#flushes.push({ resolve, reject }); });
        }
        reset() { this.#state = 'unconfigured'; this.#queue = 0; }
        close() { this.#state = 'closed'; }
    }
    return { FakeDecoder, configured };
}

async function run(Decoder, config, chunks = [1, 2, 3]) {
    const frames = [], errors = [];
    let dequeued = 0;
    const decoder = new Decoder({ output: f => frames.push(f), error: e => errors.push(e.message) });
    decoder.addEventListener('dequeue', () => { dequeued++; });
    decoder.configure(config);
    for (const c of chunks) decoder.decode(c);
    const flushed = await decoder.flush().then(() => 'ok', e => e.message);
    return { decoder, frames, errors, flushed, dequeued };
}

const CONFIG = { codec: 'avc1.42001f', codedWidth: 640, codedHeight: 360 };
const hardwareFails = (mode) => mode !== 'prefer-software';

console.log('a hardware decoder that works');
{
    const { FakeDecoder, configured } = makeNative(() => false);
    const r = await run(withSoftwareFallback(FakeDecoder), CONFIG);
    check(r.frames.join() === '1,2,3' && r.flushed === 'ok' && !r.errors.length, 'is left alone');
    check(configured.join() === 'no-preference', `and no software decoder is made (${configured})`);
}

console.log('a hardware decoder that fails on the first frame');
{
    const { FakeDecoder, configured } = makeNative(hardwareFails);
    const Decoder = withSoftwareFallback(FakeDecoder);
    const r = await run(Decoder, CONFIG);
    check(r.frames.join() === '1,2,3', `every frame comes from software, once and in order (${r.frames})`);
    check(r.flushed === 'ok' && !r.errors.length, `the caller sees no failure (${r.flushed}, ${r.errors})`);
    check(r.dequeued === 3, `dequeue events still reach it (${r.dequeued})`);
    check(r.decoder.state === 'configured', `its state is the software decoder's (${r.decoder.state})`);
    r.decoder.decode(4);
    await r.decoder.flush();
    check(r.frames.join() === '1,2,3,4', 'it goes on decoding after a flush');
    r.decoder.close();
    check(r.decoder.state === 'closed', 'close closes it');

    configured.length = 0;
    await run(Decoder, CONFIG);
    check(configured.join() === 'prefer-software', `the next one starts in software (${configured})`);
    configured.length = 0;
    await run(Decoder, { ...CONFIG, codedWidth: 1920 });
    check(configured[0] === 'no-preference', 'another size tries the hardware first');
}

console.log('what must still fail');
{
    const both = await run(withSoftwareFallback(makeNative(() => true).FakeDecoder), CONFIG);
    check(both.errors.join() === 'no-preference failed' && both.flushed !== 'ok' && !both.frames.length,
        `a broken file fails once, with the first reason (${both.errors})`);
    const later = await run(withSoftwareFallback(makeNative((m, i) => i === 1).FakeDecoder), CONFIG);
    check(later.frames.join() === '1' && later.errors.length === 1, 'a failure after the first frame is reported, no frame sent twice');
    const chosen = await run(withSoftwareFallback(makeNative(hardwareFails).FakeDecoder),
        { ...CONFIG, hardwareAcceleration: 'prefer-hardware' });
    check(chosen.errors.length === 1, 'a caller that asked for hardware is told it failed');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
