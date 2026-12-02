// The level of the app's Android part (android/native.json).
//
// The app is an Android part — alarms, notifications, the updater — around screens that update
// themselves over the internet. Only a new APK can change the Android part, so the app has to know
// when that is the case:
//   level     the level of the Android part as it stands. Raise it with EVERY change to the native
//             code (it is compiled into the APK). A phone whose level is lower gets the card
//             "An app update is ready".
//   webNeeds  the lowest level the screens can run on. Raise it to `level` only when the screens
//             start to rely on something new in the Android part; phones below it stop receiving
//             new screens until they have installed the APK. Leave it otherwise (the screens ask
//             for optional native features with `plugin?.method?.()`).
//   sha256    a fingerprint of the native sources, so that a change can't go unnoticed: the unit
//             tests fail until the level is raised or the fingerprint is recorded again.
//
//   node tools/native-level.mjs            show the level and whether the sources have changed
//   node tools/native-level.mjs --bump     the Android part changed: level + 1, new fingerprint
//   node tools/native-level.mjs --needs    … and the screens now need it: webNeeds = level
//   node tools/native-level.mjs --same     only comments or tests changed: keep the level, new fingerprint
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(root, 'android/native.json');
// What makes up the Android part: its sources and manifest, how it is built, and the framework it is built on.
const TRACKED = ['android/app/src/main', 'android/app/build.gradle', 'android/app/capacitor.build.gradle', 'android/build.gradle', 'android/variables.gradle', 'capacitor.config.json'];

/** The fingerprint of the native sources as they are in the working tree (files git knows about). */
export function nativeFingerprint() {
  const files = execFileSync('git', ['ls-files', '--', ...TRACKED], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean).sort();
  const h = createHash('sha256');
  for (const f of files) {
    h.update(`${f}\n`);
    h.update(createHash('sha256').update(readFileSync(join(root, f))).digest('hex'));
    h.update('\n');
  }
  // The Capacitor packages are native code too.
  const deps = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  for (const [name, v] of Object.entries({ ...deps.dependencies, ...deps.devDependencies }).filter(([n]) => n.startsWith('@capacitor/')).sort()) h.update(`${name}@${v}\n`);
  return h.digest('hex');
}

export const readLevel = () => JSON.parse(readFileSync(FILE, 'utf8'));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const now = readLevel();
  const sha256 = nativeFingerprint();
  const arg = process.argv[2];
  if (arg === '--bump' || arg === '--needs' || arg === '--same') {
    const level = arg === '--same' ? now.level : now.level + 1;
    const next = { level, webNeeds: arg === '--needs' ? level : now.webNeeds, sha256 };
    writeFileSync(FILE, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`android/native.json: level ${next.level}, the screens need ${next.webNeeds}`);
  } else {
    console.log(`level ${now.level}, the screens need ${now.webNeeds}; native sources ${sha256 === now.sha256 ? 'unchanged' : 'CHANGED since this was recorded — run with --bump (or --same for comments only)'}`);
  }
}
