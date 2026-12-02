package com.mrqvizt.habitlab.update;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;

/**
 * JS bridge: window.Capacitor.Plugins.AppUpdate (see js/update.js). The work is in {@link Updater}.
 *
 * <ul>
 * <li>{@code ready()}: the screens have drawn themselves — keep this build.</li>
 * <li>{@code status()}: what this app is running and what the last check found.</li>
 * <li>{@code check()}: look at the release; newer screens are downloaded for the next start.</li>
 * <li>{@code apply()}: switch to the downloaded screens now (reloads the page).</li>
 * <li>{@code installApk()}: download the release's APK and open Android's installer.</li>
 * <li>{@code openInstallSettings()}: where the person allows this app to install its updates.</li>
 * </ul>
 */
@CapacitorPlugin(name = "AppUpdate")
public class UpdatePlugin extends Plugin {
    /** How long a freshly downloaded build has to draw its first screen before the app gives up on it. */
    private static final long WATCHDOG_MS = 20000;
    private final Handler main = new Handler(Looper.getMainLooper());
    private boolean busy;

    @Override
    public void load() {
        watch();
    }

    /** A build that hasn't confirmed itself gets twenty seconds; then the APK's own screens come back. */
    private void watch() {
        final Context c = getContext();
        if (!Updater.unconfirmed(c)) return;
        main.postDelayed(() -> {
            try {
                if (!Updater.unconfirmed(c)) return;
                Updater.fail(c);
                getBridge().setServerAssetPath(Bridge.DEFAULT_WEB_ASSET_DIR);
            } catch (Throwable ignored) {
                // the next start falls back as well
            }
        }, WATCHDOG_MS);
    }

    private JSObject status() {
        Context c = getContext();
        UpdateState s = Updater.load(c);
        long apk = Updater.apkCode(c);
        int level = Updater.level(c);
        UpdateInfo u = Updater.lastInfo(c);
        JSObject o = new JSObject();
        o.put("level", level);
        o.put("apkCode", apk);
        o.put("webCode", s.active != 0 ? s.active : apk); // the build whose screens are on now
        o.put("downloaded", s.active != 0);
        o.put("ready", s.ready); // screens waiting for the next start (0: none)
        o.put("checked", Updater.lastChecked(c));
        o.put("latest", u == null ? 0 : u.code);
        o.put("apkNeeded", u != null && UpdateState.needsApk(u, apk, level)); // the release has a newer Android part
        o.put("apkNewer", u != null && u.code > apk);
        o.put("apkSize", u == null ? 0 : u.apkSize);
        o.put("canInstall", canInstall());
        return o;
    }

    private boolean canInstall() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls();
    }

    @PluginMethod
    public void ready(PluginCall call) {
        Updater.confirm(getContext());
        call.resolve(status());
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(status());
    }

    @PluginMethod
    public void check(final PluginCall call) {
        new Thread(() -> {
            try {
                Updater.check(getContext());
                call.resolve(status());
            } catch (Throwable t) {
                call.reject(t.getMessage() == null ? "Couldn't check for updates" : t.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void apply(final PluginCall call) {
        final String path = Updater.activate(getContext());
        JSObject o = new JSObject();
        o.put("applied", path != null);
        call.resolve(o);
        if (path == null) return;
        main.post(() -> {
            try {
                getBridge().setServerBasePath(path); // serves the new folder and reloads the page
                watch();
            } catch (Throwable t) {
                Updater.fail(getContext());
            }
        });
    }

    @PluginMethod
    public void installApk(final PluginCall call) {
        if (!canInstall()) {
            JSObject o = new JSObject();
            o.put("needsPermission", true);
            call.resolve(o);
            return;
        }
        if (busy) {
            call.reject("Already downloading");
            return;
        }
        busy = true;
        new Thread(() -> {
            try {
                final Context c = getContext();
                UpdateInfo u = Updater.fetchInfo(c);
                if (u.code <= Updater.apkCode(c)) {
                    JSObject o = new JSObject();
                    o.put("upToDate", true);
                    call.resolve(o);
                    return;
                }
                final long[] last = { 0 };
                File apk = Updater.downloadApk(c, u, (done, total) -> {
                    long now = System.currentTimeMillis();
                    if (now - last[0] < 250 && done < total) return;
                    last[0] = now;
                    JSObject p = new JSObject();
                    p.put("done", done);
                    p.put("total", total);
                    notifyListeners("progress", p);
                });
                Uri uri = FileProvider.getUriForFile(c, c.getPackageName() + ".fileprovider", apk);
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(uri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(install); // Android shows what will be installed and asks to confirm
                JSObject o = new JSObject();
                o.put("started", true);
                call.resolve(o);
            } catch (Throwable t) {
                call.reject(t.getMessage() == null ? "Couldn't download the update" : t.getMessage());
            } finally {
                busy = false;
            }
        }).start();
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        try {
            Context c = getContext();
            Intent i = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + c.getPackageName()))
                : new Intent(Settings.ACTION_SECURITY_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
            call.resolve();
        } catch (Throwable t) {
            call.reject("Couldn't open the setting");
        }
    }
}
