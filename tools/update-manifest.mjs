// Writes update.txt: what the app's updater reads to learn what the release holds
// (android/…/update/UpdateInfo.java has the format; js/update.js and Updater.java use it).
//
//   node tools/update-manifest.mjs --apk habit-lab.apk --web www/index.html --code 1012345 [--out update.txt]
//
// `code` is the APK's versionCode (minutes from 1 Jan 2025 to the commit; android/app/build.gradle
// computes the same). Left out, it is worked out from the commit here. The build on main publishes
// update.txt next to the APK and the screens (habit-lab-web.html) on the "latest" release.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const MAGIC = 'habitlab-update/1';
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** Minutes from 2025-01-01 to a commit: the versionCode build.gradle gives the APK. */
export const codeOfCommitTime = (seconds) => Math.floor((Number(seconds) - 1735689600) / 60);

/** The text of update.txt. Every value is checked here, so a bad build can't publish a description the app would refuse (or worse, accept). */
export function manifestText({ code, native, webNeeds, web, apk, commit = '' }) {
  const int = (v, name, min = 1) => {
    if (!Number.isSafeInteger(v) || v < min) throw new Error(`update.txt: ${name} must be a whole number of at least ${min}, got ${v}`);
    return v;
  };
  int(code, 'code');
  int(native, 'native');
  int(webNeeds, 'web.needs');
  if (webNeeds > native) throw new Error('update.txt: the screens cannot need a newer Android part than the one being released');
  if (!Buffer.isBuffer(web) || !web.length || !Buffer.isBuffer(apk) || !apk.length) throw new Error('update.txt: the screens and the APK must both be there');
  if (!/^[0-9a-f]{0,40}$/.test(commit)) throw new Error('update.txt: commit must be a git hash');
  return [MAGIC, `code=${code}`, `native=${native}`, `web.needs=${webNeeds}`, `web.sha256=${sha256(web)}`, `web.size=${web.length}`, `apk.sha256=${sha256(apk)}`, `apk.size=${apk.length}`, `commit=${commit}`, ''].join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (name, dflt) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : dflt;
  };
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const level = JSON.parse(readFileSync(join(root, 'android/native.json'), 'utf8'));
  const code = arg('code') ? Number(arg('code')) : codeOfCommitTime(git('log', '-1', '--format=%ct', 'HEAD'));
  const text = manifestText({ code, native: level.level, webNeeds: level.webNeeds, web: readFileSync(arg('web', join(root, 'www/index.html'))), apk: readFileSync(arg('apk', join(root, 'habit-lab.apk'))), commit: git('rev-parse', 'HEAD') });
  writeFileSync(arg('out', 'update.txt'), text);
  process.stdout.write(text);
}
