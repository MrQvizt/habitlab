// App updates: what the build publishes for the app's updater, and the level of the Android part.
// The updater itself is Java (android/…/update, tested by UpdateInfoTest and UpdateStateTest in the
// build) and js/update.js (tests/update.cjs); these tests hold the pieces to each other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { MAGIC, manifestText, codeOfCommitTime } from '../tools/update-manifest.mjs';
import { nativeFingerprint, readLevel } from '../tools/native-level.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const sha = (b) => createHash('sha256').update(b).digest('hex');

test('update.txt says what the release holds, in the form the app reads', () => {
  const web = Buffer.from('<!doctype html><title>Habit Lab</title>');
  const apk = Buffer.from('PK\u0003\u0004 not really an apk');
  const text = manifestText({ code: 1012345, native: 3, webNeeds: 2, web, apk, commit: '3a1de1879622910d1c1ddcb57e589d2f267681c2' });
  assert.equal(text, `${MAGIC}\ncode=1012345\nnative=3\nweb.needs=2\nweb.sha256=${sha(web)}\nweb.size=${web.length}\napk.sha256=${sha(apk)}\napk.size=${apk.length}\ncommit=3a1de1879622910d1c1ddcb57e589d2f267681c2\n`);
  // Every line the app's parser asks for is there, under the same name
  const java = read('android/app/src/main/java/com/mrqvizt/habitlab/update/UpdateInfo.java');
  assert.match(java, new RegExp(`MAGIC = "${MAGIC}"`));
  for (const key of text.split('\n').slice(1).filter(Boolean).map((l) => l.split('=')[0])) assert.ok(java.includes(`"${key}"`), `UpdateInfo.java reads ${key}`);
  for (const key of [...java.matchAll(/(?:number|sha)\(v, "([a-z.0-9]+)"/g)].map((m) => m[1])) assert.ok(text.includes(`\n${key}=`), `the build writes ${key}, which the app requires`);
});

test('a build can’t publish a description the app would refuse', () => {
  const ok = { code: 5, native: 2, webNeeds: 2, web: Buffer.from('x'), apk: Buffer.from('y'), commit: 'abc123' };
  assert.doesNotThrow(() => manifestText(ok));
  for (const [what, bad] of [['no build number', { code: 0 }], ['a fractional build number', { code: 1.5 }], ['no level', { native: undefined }], ['screens that need a newer Android part than the release has', { webNeeds: 3 }],
    ['no screens', { web: Buffer.alloc(0) }], ['no APK', { apk: 'habit-lab.apk' }], ['a commit that is not a hash', { commit: 'main; rm -rf /' }]]) assert.throws(() => manifestText({ ...ok, ...bad }), /update\.txt/, what);
});

test('the build number is the APK’s versionCode: minutes from 1 Jan 2025 to the commit', () => {
  assert.equal(codeOfCommitTime(1735689600), 0);
  assert.equal(codeOfCommitTime(1735689600 + 5 * 60 + 59), 5);
  const gradle = read('android/app/build.gradle');
  assert.match(gradle, /1735689600L\)\.intdiv\(60\)/, 'android/app/build.gradle uses the same formula');
  // …and the app turns it back into the date the build was made (js/update.js buildDate; shown in Settings → App updates)
  assert.match(read('js/update.js'), /Date\.UTC\(2025, 0, 1\) \+ n \* 60000/);
});

test('the Android part has a level, and a change to it can’t go unnoticed', () => {
  const now = readLevel();
  assert.ok(Number.isInteger(now.level) && now.level >= 2, 'level 1 is every APK from before the updater');
  assert.ok(Number.isInteger(now.webNeeds) && now.webNeeds >= 1 && now.webNeeds <= now.level, 'the screens cannot need more than the Android part being built');
  assert.match(read('android/app/build.gradle'), /resValue "integer", "native_level", nativeLevel\.toString\(\)/, 'the level is compiled into the APK');
  assert.match(read('android/app/src/main/java/com/mrqvizt/habitlab/update/Updater.java'), /R\.integer\.native_level/, 'and read by the updater');
  let git = true;
  try {
    execFileSync('git', ['rev-parse', '--git-dir'], { cwd: new URL('..', import.meta.url), stdio: 'ignore' });
  } catch (e) {
    git = false; // a copy of the sources without git: nothing to compare with
  }
  if (git) assert.equal(nativeFingerprint(), now.sha256, 'The Android part changed. Run `node tools/native-level.mjs --bump` (phones then get “An app update is ready”), or `--same` if only comments or formatting changed.');
});

test('the app looks for updates where the build publishes them, and nowhere else', () => {
  const source = read('android/app/src/main/java/com/mrqvizt/habitlab/update/UpdateSource.java');
  const workflow = read('.github/workflows/android.yml');
  assert.match(source, /RELEASE = "https:\/\/github\.com\/MrQvizt\/habitlab\/releases\/download\/latest\/"/);
  assert.match(workflow, /tag_name: latest/);
  for (const file of ['update.txt', 'habit-lab-web.html', 'habit-lab.apk']) {
    assert.ok(source.includes(`"${file}"`), `the app asks for ${file}`);
    assert.match(workflow, new RegExp(`^\\s+${file.replace('.', '\\.')}$`, 'm'), `the release is given ${file}`);
  }
  assert.match(workflow, /cmp - habit-lab-web\.html/, 'the screens published are checked to be the ones inside the APK');
  // Phones take whatever is published, so only a build of main may publish: a merge, or a build started by hand there
  const publish = workflow.match(/- name: Publish "latest" release\n\s+if: (.+)\n/);
  assert.ok(publish, 'the publishing step has a condition');
  assert.equal(publish[1], "github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')");
  // Permission to hand a downloaded APK to Android's installer
  assert.match(read('android/app/src/main/AndroidManifest.xml'), /android\.permission\.REQUEST_INSTALL_PACKAGES/);
  // The start-up hook comes before the web view is made
  assert.match(read('android/app/src/main/java/com/mrqvizt/habitlab/MainActivity.java'), /Updater\.onStart\(this\);[\s\S]*registerPlugin\(UpdatePlugin\.class\);[\s\S]*super\.onCreate/);
});
