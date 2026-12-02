package com.mrqvizt.habitlab.update;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Which screens the app loads, and how a build that doesn't come up is dropped again. */
public class UpdateStateTest {
    static final long APK = 1000;

    static UpdateInfo release(long code, int nativeLevel, int webNeeds) {
        return UpdateInfo.parse(UpdateInfoTest.text("code=1012345", "code=" + code, "native=2", "native=" + nativeLevel, "web.needs=2", "web.needs=" + webNeeds));
    }

    @Test
    public void aFreshAppRunsTheScreensInTheApk() {
        UpdateState s = new UpdateState();
        assertEquals(0, s.onStart(false, false));
        assertEquals(APK, s.newest(APK));
    }

    @Test
    public void aDownloadedBuildIsUsedFromTheNextStartAndStaysOnceConfirmed() {
        UpdateState s = new UpdateState();
        s.ready = 1100;
        assertEquals(1100, s.onStart(false, true));
        assertFalse(s.confirmed);
        assertEquals(0, s.ready);
        s.confirm();
        assertEquals(1100, s.onStart(true, false));
        assertEquals(1100, s.onStart(true, false));
        assertTrue(s.confirmed);
        assertEquals(0, s.bad);
    }

    @Test
    public void aBuildThatNeverConfirmsIsDroppedAtTheNextStartAndNotTakenAgain() {
        UpdateState s = new UpdateState();
        s.ready = 1100;
        assertEquals(1100, s.onStart(false, true)); // its one start: the page never says it drew
        assertEquals(0, s.onStart(true, false));    // back to the APK's screens
        assertEquals(1100, s.bad);
        assertFalse(s.wantsWeb(release(1100, 2, 2), APK, 2));
        assertTrue("the next build is welcome", s.wantsWeb(release(1101, 2, 2), APK, 2));
        s.ready = 1100; // even if it were put back
        assertEquals(0, s.onStart(false, true));
        assertEquals(0, s.ready);
    }

    @Test
    public void theWatchdogDropsItWithoutWaitingForAStart() {
        UpdateState s = new UpdateState();
        s.ready = 1100;
        s.onStart(false, true);
        s.fail();
        assertEquals(0, s.active);
        assertEquals(1100, s.bad);
        assertEquals(0, s.onStart(false, false));
    }

    @Test
    public void confirmingLateStillCounts() {
        UpdateState s = new UpdateState();
        s.ready = 1100;
        s.onStart(false, true);
        s.confirm();
        s.fail(); // a watchdog that fires after the confirmation is not asked to (Updater checks), but if it did:
        assertEquals(1100, s.bad);
        UpdateState t = new UpdateState();
        t.ready = 1100;
        t.onStart(false, true);
        t.confirm();
        assertEquals(1100, t.onStart(true, false));
    }

    @Test
    public void updateNowSwitchesMidSession() {
        UpdateState s = new UpdateState();
        s.ready = 1100;
        assertTrue(s.activate());
        assertEquals(1100, s.active);
        assertFalse(s.confirmed);
        assertFalse("nothing more is waiting", s.activate());
        s.confirm();
        s.ready = 1200;
        assertEquals(1200, s.onStart(true, true));
    }

    @Test
    public void aMissingFolderMeansTheApkScreens() {
        UpdateState s = new UpdateState(1100, true, 1, 0, 0);
        assertEquals(0, s.onStart(false, false));
        assertEquals(0, s.bad);
        UpdateState t = new UpdateState(0, false, 0, 1100, 0);
        assertEquals(0, t.onStart(false, false));
        assertEquals(0, t.ready);
    }

    @Test
    public void neverOlderScreensAndNeverOnesThisAndroidPartCannotRun() {
        UpdateState s = new UpdateState();
        assertTrue(s.wantsWeb(release(1001, 2, 2), APK, 2));
        assertFalse("the same build", s.wantsWeb(release(1000, 2, 2), APK, 2));
        assertFalse("an older build", s.wantsWeb(release(999, 2, 2), APK, 2));
        assertFalse("needs a newer Android part", s.wantsWeb(release(1001, 3, 3), APK, 2));
        assertTrue("a newer Android part the screens don't need", s.wantsWeb(release(1001, 3, 2), APK, 2));
        s.active = 1050;
        assertFalse("older than what is running", s.wantsWeb(release(1040, 2, 2), APK, 2));
        s.ready = 1060;
        assertFalse("already downloaded", s.wantsWeb(release(1060, 2, 2), APK, 2));
        assertTrue(s.wantsWeb(release(1061, 2, 2), APK, 2));
    }

    @Test
    public void anApkIsOfferedOnlyWhenTheAndroidPartIsNewer() {
        assertFalse(UpdateState.needsApk(release(1001, 2, 2), APK, 2));
        assertTrue(UpdateState.needsApk(release(1001, 3, 2), APK, 2));
        assertFalse("already installed", UpdateState.needsApk(release(1000, 3, 2), APK, 2));
    }

    @Test
    public void aNewApkStartsClean() {
        UpdateState s = new UpdateState(1100, true, 1, 1200, 1150);
        s.reset();
        assertEquals(0, s.active);
        assertEquals(0, s.ready);
        assertEquals(0, s.bad);
        assertEquals(0, s.onStart(false, false));
    }
}
