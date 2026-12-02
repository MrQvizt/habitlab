package com.mrqvizt.habitlab.update;

import java.net.URL;
import java.util.Locale;

/**
 * Where updates come from: the project's "latest" release on GitHub, and nowhere else. The build on
 * main writes that release (.github/workflows/android.yml). No Android classes here: tested on the JVM.
 */
public final class UpdateSource {
    public static final String RELEASE = "https://github.com/MrQvizt/habitlab/releases/download/latest/";
    public static final String INFO_FILE = "update.txt";
    public static final String WEB_FILE = "habit-lab-web.html";
    public static final String APK_FILE = "habit-lab.apk";

    private UpdateSource() {}

    /** Only GitHub's own hosts, only over HTTPS — also after a redirect (release files are served from *.githubusercontent.com). */
    public static boolean allowed(URL url) {
        String host = url.getHost().toLowerCase(Locale.ROOT);
        return "https".equals(url.getProtocol()) && (host.equals("github.com") || host.endsWith(".githubusercontent.com"));
    }

    public static String hex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(Character.forDigit((b >> 4) & 0xf, 16)).append(Character.forDigit(b & 0xf, 16));
        return sb.toString();
    }
}
