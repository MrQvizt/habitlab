package com.mrqvizt.habitlab.update;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.res.AssetManager;
import android.os.Build;

import androidx.core.content.pm.PackageInfoCompat;

import com.mrqvizt.habitlab.R;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Keeps the app up to date without a file to install by hand.
 *
 * <p>The app is an Android part (alarms, notifications, this updater) around screens that are one
 * web file. The build on main publishes three files on the project's "latest" release: the APK,
 * the screens (habit-lab-web.html) and update.txt, which describes both ({@link UpdateInfo}).
 *
 * <ul>
 * <li><b>Screens</b>: when the release has newer ones that this Android part can run, they are
 * downloaded, checked against the SHA-256 in update.txt and put in a folder of their own. From the
 * next start (or "Update now") the app loads that folder instead of the screens inside the APK.
 * A build that doesn't come up is dropped again ({@link UpdateState}).</li>
 * <li><b>The Android part</b>: only an APK can change it. The app downloads it, checks it the same
 * way and hands it to Android's installer, which asks the person to confirm.</li>
 * </ul>
 *
 * <p>What is trusted: files from that one release, fetched over HTTPS from GitHub's own hosts, whose
 * SHA-256 and size match update.txt from the same place. The release is written by the build on
 * main. There is no separate signature (yet): the APK's own signing key is a shared debug key, so
 * the checksum from the release is what decides.
 *
 * <p>Nothing here may stop the app from starting: every entry point swallows its errors and falls
 * back to the screens inside the APK.
 */
public final class Updater {
    private static final String PREFS = "hl_update";
    // Where Capacitor remembers which folder to serve the screens from (com.getcapacitor.plugin.WebView).
    private static final String CAP_PREFS = "CapWebViewSettings";
    private static final String CAP_PATH = "serverBasePath";
    private static final String WEB_DIR = "hlweb";
    // Reading, changing and storing the state is one step: a check finishing in the background must
    // not undo a confirmation made on the main thread (downloads themselves are not under this lock).
    private static final Object STATE = new Object();

    private Updater() {}

    /** Called with how much of a download has arrived. */
    public interface Progress {
        void at(long done, long total);
    }

    // ---------- What this app is ----------

    public static long apkCode(Context c) {
        try {
            PackageInfo p = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return PackageInfoCompat.getLongVersionCode(p);
        } catch (Exception e) {
            return 0;
        }
    }

    /** The level of this app's Android part (android/native.json, compiled in by build.gradle). */
    public static int level(Context c) {
        try {
            return c.getResources().getInteger(R.integer.native_level);
        } catch (Exception e) {
            return 1;
        }
    }

    // ---------- State ----------

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static UpdateState load(Context c) {
        SharedPreferences p = prefs(c);
        return new UpdateState(p.getLong("active", 0), p.getBoolean("confirmed", false), p.getInt("starts", 0), p.getLong("ready", 0), p.getLong("bad", 0));
    }

    private static void save(Context c, UpdateState s) {
        prefs(c).edit().putLong("active", s.active).putBoolean("confirmed", s.confirmed).putInt("starts", s.starts)
            .putLong("ready", s.ready).putLong("bad", s.bad).commit();
        // Tell Capacitor which folder to serve: the active build's, or (empty) the screens in the APK.
        c.getSharedPreferences(CAP_PREFS, Context.MODE_PRIVATE).edit()
            .putString(CAP_PATH, s.active != 0 ? dir(c, s.active).getAbsolutePath() : "").commit();
    }

    static File dir(Context c, long code) {
        return new File(new File(c.getFilesDir(), WEB_DIR), Long.toString(code));
    }

    private static boolean there(Context c, long code) {
        return code != 0 && new File(dir(c, code), "index.html").isFile();
    }

    // ---------- Starting ----------

    /**
     * Before the web view is created: choose which screens this start loads. Never throws; when in
     * doubt the screens inside the APK are used.
     */
    public static void onStart(Context c) {
        try {
            synchronized (STATE) {
                SharedPreferences p = prefs(c);
                long apk = apkCode(c);
                UpdateState s = load(c);
                if (p.getLong("binary", 0) != apk) {
                    // A new APK: its own screens are the newest there is. Start clean.
                    s.reset();
                    p.edit().putLong("binary", apk).remove("info").remove("checked").commit();
                    deleteAll(new File(c.getFilesDir(), WEB_DIR));
                }
                s.onStart(there(c, s.active), there(c, s.ready));
                save(c, s);
            }
        } catch (Throwable t) {
            try {
                c.getSharedPreferences(CAP_PREFS, Context.MODE_PRIVATE).edit().putString(CAP_PATH, "").commit();
            } catch (Throwable ignored) {
                // nothing more to do: Capacitor falls back to the APK's screens when the folder is missing
            }
        }
    }

    /** The build in use has started but not yet said so. */
    public static boolean unconfirmed(Context c) {
        UpdateState s = load(c);
        return s.active != 0 && !s.confirmed;
    }

    /** The screens drew themselves: this build stays. Older downloads are removed. */
    public static void confirm(Context c) {
        synchronized (STATE) {
            UpdateState s = load(c);
            if (s.active != 0 && !s.confirmed) {
                s.confirm();
                save(c, s);
            }
            keepOnly(c, s);
        }
    }

    /** The build in use never came up: go back to the screens inside the APK. */
    public static void fail(Context c) {
        synchronized (STATE) {
            UpdateState s = load(c);
            s.fail();
            save(c, s);
            keepOnly(c, s);
        }
    }

    /**
     * Switch to the waiting build now.
     * @return its folder, or null when nothing is waiting
     */
    public static String activate(Context c) {
        synchronized (STATE) {
            UpdateState s = load(c);
            if (!there(c, s.ready) || !s.activate()) return null;
            s.starts = 1;
            save(c, s);
            return dir(c, s.active).getAbsolutePath();
        }
    }

    // ---------- Checking the release ----------

    /** The release's description, fresh from the network (and remembered for {@link #lastInfo}). */
    public static UpdateInfo fetchInfo(Context c) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        download(UpdateSource.RELEASE + UpdateSource.INFO_FILE, out, UpdateInfo.MAX_TEXT, null, null);
        String text = new String(out.toByteArray(), StandardCharsets.UTF_8);
        UpdateInfo u = UpdateInfo.parse(text);
        prefs(c).edit().putString("info", text).putLong("checked", System.currentTimeMillis()).apply();
        return u;
    }

    /** What the last successful check found, or null. */
    public static UpdateInfo lastInfo(Context c) {
        try {
            String text = prefs(c).getString("info", null);
            return text == null ? null : UpdateInfo.parse(text);
        } catch (Exception e) {
            return null;
        }
    }

    public static long lastChecked(Context c) {
        return prefs(c).getLong("checked", 0);
    }

    /**
     * Look at the release and, when it has newer screens this app can run, download and check them.
     * They are used from the next start. One check at a time.
     * @return what the release offers
     */
    public static synchronized UpdateInfo check(Context c) throws IOException {
        UpdateInfo u = fetchInfo(c);
        UpdateState s = load(c);
        if (!s.wantsWeb(u, apkCode(c), level(c))) return u;
        File root = new File(c.getFilesDir(), WEB_DIR);
        File tmp = new File(root, u.code + ".tmp");
        File dest = dir(c, u.code);
        deleteAll(tmp);
        deleteAll(dest);
        if (!tmp.mkdirs()) throw new IOException("Couldn't make room for the update");
        try {
            // Everything the APK's screens come with (icons, the manifest …), then the new page over it.
            copyAssets(c.getAssets(), "public", tmp);
            File page = new File(tmp, "index.html");
            String sha;
            try (OutputStream out = new FileOutputStream(page)) {
                sha = download(UpdateSource.RELEASE + UpdateSource.WEB_FILE, out, u.webSize, sha256(), null);
            }
            if (page.length() != u.webSize || !u.webSha256.equals(sha)) throw new IOException("The update didn't match its checksum");
            if (!tmp.renameTo(dest)) throw new IOException("Couldn't store the update");
        } finally {
            deleteAll(tmp);
        }
        // Read the state again: the app may have confirmed or switched builds while this was downloading.
        synchronized (STATE) {
            s = load(c);
            if (s.wantsWeb(u, apkCode(c), level(c))) {
                s.ready = u.code;
                save(c, s);
            } else {
                deleteAll(dest);
            }
        }
        return u;
    }

    /**
     * Download the release's APK and check it. The caller hands it to Android's installer.
     * @return the file, in the app's cache
     */
    public static synchronized File downloadApk(Context c, UpdateInfo u, Progress progress) throws IOException {
        File folder = new File(c.getCacheDir(), "update");
        deleteAll(folder);
        if (!folder.mkdirs()) throw new IOException("Couldn't make room for the download");
        File apk = new File(folder, UpdateSource.APK_FILE);
        String sha;
        try (OutputStream out = new FileOutputStream(apk)) {
            sha = download(UpdateSource.RELEASE + UpdateSource.APK_FILE, out, u.apkSize, sha256(), progress);
        }
        if (apk.length() != u.apkSize || !u.apkSha256.equals(sha)) {
            deleteAll(folder);
            throw new IOException("The download didn't match its checksum");
        }
        return apk;
    }

    // ---------- Files and network ----------

    private static MessageDigest sha256() throws IOException {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (Exception e) {
            throw new IOException("No SHA-256 on this phone", e);
        }
    }

    /**
     * Fetch a file, at most {@code max} bytes of it.
     * @return the SHA-256 of what arrived (hex), when a digest was given
     */
    private static String download(String address, OutputStream out, long max, MessageDigest digest, Progress progress) throws IOException {
        URL url = new URL(address);
        for (int hop = 0; hop < 6; hop++) {
            if (!UpdateSource.allowed(url)) throw new IOException("Refused: not the project's release");
            HttpURLConnection h = (HttpURLConnection) url.openConnection();
            try {
                h.setInstanceFollowRedirects(false);
                h.setConnectTimeout(15000);
                h.setReadTimeout(30000);
                h.setUseCaches(false);
                h.setRequestProperty("Cache-Control", "no-cache");
                h.setRequestProperty("User-Agent", "HabitLab-Android/" + Build.VERSION.SDK_INT);
                int code = h.getResponseCode();
                if (code >= 300 && code < 400) {
                    String to = h.getHeaderField("Location");
                    if (to == null) throw new IOException("The release sent us nowhere");
                    url = new URL(url, to);
                    continue;
                }
                if (code != 200) throw new IOException("The release answered " + code);
                long done = 0;
                byte[] buf = new byte[32 * 1024];
                try (InputStream in = h.getInputStream()) {
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        done += n;
                        if (done > max) throw new IOException("The file is larger than the release said");
                        out.write(buf, 0, n);
                        if (digest != null) digest.update(buf, 0, n);
                        if (progress != null) progress.at(done, max);
                    }
                }
                out.flush();
                return digest == null ? "" : UpdateSource.hex(digest.digest());
            } finally {
                h.disconnect();
            }
        }
        throw new IOException("Too many redirects");
    }

    /** Copy a folder of the APK's assets (a name with entries is a folder; anything else is a file). */
    private static void copyAssets(AssetManager assets, String path, File to) throws IOException {
        String[] names = assets.list(path);
        if (names != null && names.length > 0) {
            if (!to.isDirectory() && !to.mkdirs()) throw new IOException("Couldn't copy the app's files");
            for (String name : names) copyAssets(assets, path + "/" + name, new File(to, name));
            return;
        }
        try (InputStream in = assets.open(path); OutputStream out = new FileOutputStream(to)) {
            byte[] buf = new byte[32 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        } catch (java.io.FileNotFoundException e) {
            // an empty folder in the assets: nothing to copy
        }
    }

    /** Remove downloaded builds that are neither in use nor waiting. */
    private static void keepOnly(Context c, UpdateState s) {
        File[] all = new File(c.getFilesDir(), WEB_DIR).listFiles();
        if (all == null) return;
        for (File f : all) {
            String name = f.getName();
            if (!name.equals(Long.toString(s.active)) && !name.equals(Long.toString(s.ready))) deleteAll(f);
        }
    }

    private static void deleteAll(File f) {
        if (f == null || !f.exists()) return;
        File[] inside = f.listFiles();
        if (inside != null) for (File x : inside) deleteAll(x);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
