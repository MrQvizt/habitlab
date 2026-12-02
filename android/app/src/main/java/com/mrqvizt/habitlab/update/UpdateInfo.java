package com.mrqvizt.habitlab.update;

import java.util.HashMap;
import java.util.Map;

/**
 * What the release says is newest, read from its update.txt (written by tools/update-manifest.mjs):
 *
 * <pre>
 * habitlab-update/1
 * code=1012345        build number: the APK's versionCode for that commit (only ever grows)
 * native=2            level of the Android part in that build (android/native.json)
 * web.needs=2         the screens need an Android part of at least this level
 * web.sha256=…        the screens: habit-lab-web.html
 * web.size=1833520
 * apk.sha256=…        the app: habit-lab.apk
 * apk.size=4811636
 * commit=3a1de18…
 * </pre>
 *
 * Lines it doesn't know are ignored, so the file can grow. Anything malformed is refused whole.
 * No Android classes here: it is tested on the JVM.
 */
public final class UpdateInfo {
    public static final String MAGIC = "habitlab-update/1";
    static final int MAX_TEXT = 4096;
    static final long MAX_WEB = 20L * 1024 * 1024;
    static final long MAX_APK = 200L * 1024 * 1024;

    public final long code;
    public final int nativeLevel;
    public final int webNeeds;
    public final String webSha256;
    public final long webSize;
    public final String apkSha256;
    public final long apkSize;
    public final String commit;

    private UpdateInfo(long code, int nativeLevel, int webNeeds, String webSha256, long webSize, String apkSha256, long apkSize, String commit) {
        this.code = code;
        this.nativeLevel = nativeLevel;
        this.webNeeds = webNeeds;
        this.webSha256 = webSha256;
        this.webSize = webSize;
        this.apkSha256 = apkSha256;
        this.apkSize = apkSize;
        this.commit = commit;
    }

    /** @throws IllegalArgumentException when the text is not a complete, sane update description */
    public static UpdateInfo parse(String text) {
        if (text == null || text.length() > MAX_TEXT) throw new IllegalArgumentException("update.txt: missing or too long");
        String[] lines = text.split("\n");
        if (lines.length < 2 || !MAGIC.equals(lines[0].trim())) throw new IllegalArgumentException("update.txt: not an update description");
        Map<String, String> v = new HashMap<>();
        for (int i = 1; i < lines.length; i++) {
            String line = lines[i].trim();
            int eq = line.indexOf('=');
            if (line.isEmpty() || eq < 1) continue;
            String key = line.substring(0, eq);
            if (v.containsKey(key)) throw new IllegalArgumentException("update.txt: " + key + " twice");
            v.put(key, line.substring(eq + 1));
        }
        long code = number(v, "code", 1, Integer.MAX_VALUE);
        int nativeLevel = (int) number(v, "native", 1, 100000);
        int webNeeds = (int) number(v, "web.needs", 1, 100000);
        if (webNeeds > nativeLevel) throw new IllegalArgumentException("update.txt: the screens need a newer Android part than the release has");
        return new UpdateInfo(code, nativeLevel, webNeeds, sha(v, "web.sha256"), number(v, "web.size", 1, MAX_WEB),
            sha(v, "apk.sha256"), number(v, "apk.size", 1, MAX_APK), v.containsKey("commit") ? v.get("commit") : "");
    }

    private static long number(Map<String, String> v, String key, long min, long max) {
        String s = v.get(key);
        if (s == null || !s.matches("[0-9]{1,12}")) throw new IllegalArgumentException("update.txt: " + key + " is missing or not a number");
        long n = Long.parseLong(s);
        if (n < min || n > max) throw new IllegalArgumentException("update.txt: " + key + " is out of range");
        return n;
    }

    private static String sha(Map<String, String> v, String key) {
        String s = v.get(key);
        if (s == null || !s.matches("[0-9a-f]{64}")) throw new IllegalArgumentException("update.txt: " + key + " is missing or not a SHA-256");
        return s;
    }
}
