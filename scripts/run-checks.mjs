/**
 * Runs the static checks, type checks, library hash verification, build, and
 * size report concurrently instead of one after another.
 *
 *   node scripts/run-checks.mjs --quality
 *   node scripts/run-checks.mjs --typecheck
 *   node scripts/run-checks.mjs --check          (quality + typecheck + libs + build)
 *   node scripts/run-checks.mjs --pre-test       (--check + size-report)
 *   node scripts/run-checks.mjs --ci-checks      (quality + typecheck + libs; no build)
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const CACHE_DIR = join(ROOT, '.cache');
const BIN_DIR = join(ROOT, 'node_modules', '.bin');
mkdirSync(CACHE_DIR, { recursive: true });

const args = new Set(process.argv.slice(2));
const onlyQuality = args.has('--quality');
const onlyTypecheck = args.has('--typecheck');
const ciChecks = args.has('--ci-checks');
const withBuild = !onlyQuality && !onlyTypecheck && !ciChecks;
const withSize = args.has('--pre-test');

const bin = (name) => join(BIN_DIR, name);

/**
 * Spawn one check and collect its output so parallel runs do not interleave.
 * @param {string} label
 * @param {string} command
 * @param {string[]} cmdArgs
 */
function runTask(label, command, cmdArgs) {
    const started = Date.now();
    return new Promise((resolve) => {
        const child = spawn(command, cmdArgs, {
            cwd: ROOT,
            env: process.env,
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let output = '';
        child.stdout.on('data', (chunk) => { output += chunk; });
        child.stderr.on('data', (chunk) => { output += chunk; });
        child.on('error', (error) => {
            resolve({ label, ok: false, output: error.message, seconds: (Date.now() - started) / 1000 });
        });
        child.on('close', (code) => {
            resolve({ label, ok: code === 0, output, seconds: (Date.now() - started) / 1000 });
        });
    });
}

const tasks = [];

if (onlyQuality || !onlyTypecheck) {
    tasks.push(
        runTask('quality-check', process.execPath, [join(ROOT, 'scripts/quality-check.mjs')]),
        runTask('architecture-check', process.execPath, [join(ROOT, 'scripts/architecture-check.mjs')]),
        runTask('eslint', bin('eslint'), ['assets/js', '--cache', '--cache-location', join(CACHE_DIR, 'eslint')]),
    );
}

if (onlyTypecheck || !onlyQuality) {
    tasks.push(
        runTask('tsc:main', bin('tsc'), ['-p', 'jsconfig.json', '--incremental', '--tsBuildInfoFile', join(CACHE_DIR, 'ts-main.tsbuildinfo')]),
        runTask('tsc:strict', bin('tsc'), ['-p', 'jsconfig.strict.json', '--incremental', '--tsBuildInfoFile', join(CACHE_DIR, 'ts-strict.tsbuildinfo')]),
    );
}

if (!onlyQuality && !onlyTypecheck) {
    tasks.push(runTask('verify:libs', 'bash', [join(ROOT, 'download_libs.sh'), 'verify']));
}

if (withBuild) {
    const buildChain = runTask('build', bin('vite'), ['build']).then(async (buildResult) => {
        if (!buildResult.ok || !withSize) return [buildResult];
        const sizeResult = await runTask('size-report', process.execPath, [join(ROOT, 'scripts/size-report.mjs')]);
        return [buildResult, sizeResult];
    });
    tasks.push(buildChain);
}

const started = Date.now();
const settled = (await Promise.all(tasks)).flat();
const totalSeconds = ((Date.now() - started) / 1000).toFixed(1);

let failed = 0;
for (const r of settled) {
    const status = r.ok ? 'ok' : 'FAILED';
    console.log(`  ${status.padEnd(6)} ${r.label.padEnd(20)} ${r.seconds.toFixed(1)}s`);
    if (!r.ok) {
        failed++;
        console.log(`\n----- ${r.label} -----\n${r.output.trim()}\n`);
    }
}
console.log(`\nChecks ${failed ? 'failed' : 'passed'} in ${totalSeconds}s`);
process.exit(failed ? 1 : 0);
