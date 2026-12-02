package com.mrqvizt.habitlab.update;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import org.junit.Test;

import java.net.URL;

/** Reading the release's update.txt: complete and sane, or refused whole. */
public class UpdateInfoTest {
    static final String A = "a3f1c2d4e5b60718293a4b5c6d7e8f90112233445566778899aabbccddeeff00";
    static final String B = "00ffeeddccbbaa99887766554433221100f9e8d7c6b5a493827160b5e4d2c1f3";

    static String text(String... changes) {
        String t = "habitlab-update/1\ncode=1012345\nnative=2\nweb.needs=2\nweb.sha256=" + A + "\nweb.size=1833520\napk.sha256=" + B + "\napk.size=4811636\ncommit=3a1de18\n";
        for (int i = 0; i + 1 < changes.length; i += 2) t = t.replace(changes[i], changes[i + 1]);
        return t;
    }

    static void refused(String what, String text) {
        try {
            UpdateInfo.parse(text);
            fail(what + " should be refused");
        } catch (IllegalArgumentException expected) {
            // good
        }
    }

    @Test
    public void readsWhatTheBuildWrites() {
        UpdateInfo u = UpdateInfo.parse(text());
        assertEquals(1012345, u.code);
        assertEquals(2, u.nativeLevel);
        assertEquals(2, u.webNeeds);
        assertEquals(A, u.webSha256);
        assertEquals(1833520, u.webSize);
        assertEquals(B, u.apkSha256);
        assertEquals(4811636, u.apkSize);
        assertEquals("3a1de18", u.commit);
    }

    @Test
    public void ignoresLinesItDoesNotKnowAndWindowsLineEnds() {
        UpdateInfo u = UpdateInfo.parse(text("commit=3a1de18\n", "commit=3a1de18\nsig=later\n\nnote=hello world\n").replace("\n", "\r\n"));
        assertEquals(1012345, u.code);
        assertEquals("3a1de18", u.commit);
    }

    @Test
    public void refusesAnythingIncompleteOrOdd() {
        refused("nothing", null);
        refused("an empty file", "");
        refused("another kind of file", text("habitlab-update/1", "habitlab-update/2"));
        refused("an error page", "<!doctype html><html><body>Not Found</body></html>");
        refused("no build number", text("code=1012345\n", ""));
        refused("a build number that is not a number", text("code=1012345", "code=12e4"));
        refused("a negative build number", text("code=1012345", "code=-5"));
        refused("a zero build number", text("code=1012345", "code=0"));
        refused("no checksum for the screens", text("web.sha256=" + A + "\n", ""));
        refused("a short checksum", text(A, A.substring(1)));
        refused("an upper-case checksum", text(A, A.toUpperCase()));
        refused("no size", text("web.size=1833520\n", ""));
        refused("an enormous page", text("web.size=1833520", "web.size=99999999999"));
        refused("an enormous app", text("apk.size=4811636", "apk.size=999999999999"));
        refused("a line given twice", text("native=2\n", "native=2\nnative=9\n"));
        refused("screens that need a newer Android part than the release has", text("web.needs=2", "web.needs=3"));
        StringBuilder big = new StringBuilder(text());
        while (big.length() <= UpdateInfo.MAX_TEXT) big.append("note=padding padding padding\n");
        refused("a file that is too long", big.toString());
    }

    @Test
    public void onlyGitHubOverHttps() throws Exception {
        assertTrue(UpdateSource.allowed(new URL("https://github.com/MrQvizt/habitlab/releases/download/latest/update.txt")));
        assertTrue(UpdateSource.allowed(new URL("https://release-assets.githubusercontent.com/github-production-release-asset/1/2?sig=x")));
        assertTrue(UpdateSource.allowed(new URL("https://objects.githubusercontent.com/x")));
        assertFalse(UpdateSource.allowed(new URL("http://github.com/MrQvizt/habitlab/releases/download/latest/update.txt")));
        assertFalse(UpdateSource.allowed(new URL("https://github.com.evil.example/update.txt")));
        assertFalse(UpdateSource.allowed(new URL("https://evilgithubusercontent.com/x")));
        assertFalse(UpdateSource.allowed(new URL("https://example.com/githubusercontent.com")));
        assertFalse(UpdateSource.allowed(new URL("https://gist.github.com/x")));
    }

    @Test
    public void hexIsLowerCaseAndPadded() {
        assertEquals("000fa1ff", UpdateSource.hex(new byte[] { 0, 0x0f, (byte) 0xa1, (byte) 0xff }));
    }
}
