package com.mrqvizt.habitlab.update;

/**
 * Which screens the app runs, and the rules for changing them. Kept apart from Android so the rules
 * can be tested on the JVM; {@link Updater} stores it and does the downloading.
 *
 * <ul>
 * <li>{@code active}: the downloaded build in use (0: the screens inside the APK).</li>
 * <li>{@code confirmed}: that build has started and drawn its first screen.</li>
 * <li>{@code ready}: a downloaded, checked build waiting to be used.</li>
 * <li>{@code bad}: a build that was started and never drew a screen; it is not taken again.</li>
 * </ul>
 *
 * The rule that keeps the app usable: a downloaded build gets one start to confirm itself. If the
 * next start (or the watchdog, 20 seconds in) finds it unconfirmed, the app goes back to the screens
 * inside the APK and that build is marked bad.
 */
public final class UpdateState {
    public long active;
    public boolean confirmed;
    public int starts;
    public long ready;
    public long bad;

    public UpdateState() {}

    public UpdateState(long active, boolean confirmed, int starts, long ready, long bad) {
        this.active = active;
        this.confirmed = confirmed;
        this.starts = starts;
        this.ready = ready;
        this.bad = bad;
    }

    /**
     * The app is starting: decide which build to load, and return its number (0: the screens in the APK).
     * @param activeThere the folder of {@code active} exists and has its index.html
     * @param readyThere the same for {@code ready}
     */
    public long onStart(boolean activeThere, boolean readyThere) {
        if (active != 0 && !confirmed && starts >= 1) fail(); // it had its start and never confirmed
        if (active != 0 && !activeThere) drop();
        if (ready != 0) {
            if (readyThere && ready > active && ready != bad) activate();
            else ready = 0;
        }
        if (active != 0 && !confirmed) starts++;
        return active;
    }

    /** Use the waiting build from now (also mid-session, when the person taps "Update now"). */
    public boolean activate() {
        if (ready == 0 || ready == bad || ready <= active) return false;
        active = ready;
        ready = 0;
        confirmed = false;
        starts = 0;
        return true;
    }

    /** The build in use drew its first screen. */
    public void confirm() {
        if (active != 0) confirmed = true;
    }

    /** The build in use did not come up: back to the screens in the APK, and never this build again. */
    public void fail() {
        if (active != 0) bad = active;
        drop();
    }

    private void drop() {
        active = 0;
        confirmed = false;
        starts = 0;
    }

    /** A new APK was installed: its own screens are at least as new as anything downloaded before. */
    public void reset() {
        drop();
        ready = 0;
        bad = 0;
    }

    /** The newest build this app already has, one way or another. */
    public long newest(long apkCode) {
        return Math.max(apkCode, Math.max(active, ready));
    }

    /** Should the release's screens be downloaded? Never older ones, never ones this Android part can't run. */
    public boolean wantsWeb(UpdateInfo u, long apkCode, int myLevel) {
        return u.code > newest(apkCode) && u.webNeeds <= myLevel && u.code != bad;
    }

    /** The release has a newer Android part: only installing its APK brings that. */
    public static boolean needsApk(UpdateInfo u, long apkCode, int myLevel) {
        return u.nativeLevel > myLevel && u.code > apkCode;
    }
}
