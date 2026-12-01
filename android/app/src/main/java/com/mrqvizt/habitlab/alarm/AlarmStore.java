package com.mrqvizt.habitlab.alarm;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Alarms and morning messages, persisted so they survive reboots and app updates. */
public final class AlarmStore {
    private static final String PREFS = "habit_alarms";

    private AlarmStore() {}

    public static final class Alarm {
        public String id;
        public String kind; // wake | wind | bed | meal
        public String label;
        public String body;
        public int hour;
        public int minute;
        public boolean[] days = new boolean[7]; // Monday = 0
        public String style; // ring | gentle
        public String route;
        /** The main button's label when it opens `route` ("Log it", "Plan tomorrow"); empty for a plain Done. */
        public String action = "";
        /** Bound to one date (YYYY-MM-DD): rings then and never again. Null for a repeating alarm. */
        public String only;
        /** Dates (YYYY-MM-DD) this alarm stays silent on. */
        public Set<String> skip = new HashSet<>();
        /** The full spec from JS (sound, uri, melody …). */
        public JSONObject raw = new JSONObject();

        static Alarm fromJson(JSONObject o) {
            Alarm a = new Alarm();
            a.raw = o;
            a.id = o.optString("id", "alarm");
            a.kind = o.optString("kind", "wake");
            a.label = o.optString("label", "Alarm");
            a.body = o.optString("body", "");
            a.hour = Math.max(0, Math.min(23, o.optInt("hour", 7)));
            a.minute = Math.max(0, Math.min(59, o.optInt("minute", 0)));
            a.style = o.optString("style", "ring");
            a.route = o.optString("route", "#/today");
            a.action = o.optString("action", "");
            String only = o.optString("only", "");
            a.only = only.matches("\\d{4}-\\d{2}-\\d{2}") ? only : null;
            JSONArray sk = o.optJSONArray("skip");
            if (sk != null) for (int i = 0; i < sk.length(); i++) a.skip.add(sk.optString(i, ""));
            JSONArray d = o.optJSONArray("days");
            boolean any = false;
            if (d != null) {
                for (int i = 0; i < d.length(); i++) {
                    int v = d.optInt(i, -1);
                    if (v >= 0 && v < 7) {
                        a.days[v] = true;
                        any = true;
                    }
                }
            }
            if (!any) for (int i = 0; i < 7; i++) a.days[i] = true;
            return a;
        }

        JSONObject toJson() throws JSONException {
            JSONObject o = new JSONObject(raw.toString());
            o.put("id", id).put("kind", kind).put("label", label).put("body", body).put("hour", hour).put("minute", minute).put("style", style).put("route", route);
            if (action != null && !action.isEmpty()) o.put("action", action);
            JSONArray d = new JSONArray();
            for (int i = 0; i < 7; i++) if (days[i]) d.put(i);
            o.put("days", d);
            return o;
        }

        /** Stable request code for PendingIntents. (A wide range: dated alarms add many ids over time.) */
        public int code() {
            return 7000 + (id.hashCode() & 0xfffff);
        }
    }

    /**
     * What an alarm's main button says when it leads somewhere: a meal alarm logs the meal, the wind-down
     * opens Plan tomorrow. Alarms saved by an older app version carry no label, so the kind decides.
     * Empty: the button only stops the alarm.
     */
    public static String actionFor(String kind, String action) {
        if (action != null && !action.isEmpty()) return action;
        if ("meal".equals(kind)) return "Log it";
        if ("wind".equals(kind)) return "Plan tomorrow";
        return "";
    }

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static void save(Context c, JSONArray alarms, JSONArray messages, int snoozeMin) {
        prefs(c).edit()
            .putString("alarms", alarms == null ? "[]" : alarms.toString())
            .putString("messages", messages == null ? "[]" : messages.toString())
            .putInt("snooze", Math.max(1, Math.min(30, snoozeMin)))
            .apply();
    }

    /** Your values ([{id, label, phrase}]) and saved favourite messages, for the morning screen on the lock screen. */
    public static void saveMorning(Context c, JSONArray values, JSONArray favs) {
        prefs(c).edit()
            .putString("values", values == null ? "[]" : values.toString())
            .putString("favs", favs == null ? "[]" : favs.toString())
            .apply();
    }

    public static JSONArray values(Context c) {
        try {
            return new JSONArray(prefs(c).getString("values", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** A reason typed on the lock screen: on your list straight away (the app adds it too when it opens). */
    public static void addValue(Context c, String label, String phrase) {
        JSONArray a = values(c);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null && label.equalsIgnoreCase(o.optString("id"))) return;
        }
        try {
            a.put(new JSONObject().put("id", label).put("label", label).put("phrase", phrase));
        } catch (JSONException ignored) {
        }
        prefs(c).edit().putString("values", a.toString()).apply();
    }

    public static boolean isFav(Context c, String message) {
        if (message == null) return false;
        try {
            JSONArray a = new JSONArray(prefs(c).getString("favs", "[]"));
            for (int i = 0; i < a.length(); i++) if (message.equals(a.optString(i))) return true;
        } catch (JSONException ignored) {
        }
        return false;
    }

    public static List<Alarm> alarms(Context c) {
        List<Alarm> out = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(prefs(c).getString("alarms", "[]"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null) out.add(Alarm.fromJson(o));
            }
        } catch (JSONException ignored) {
            // corrupt store: no alarms
        }
        return out;
    }

    public static Alarm find(Context c, String id) {
        for (Alarm a : alarms(c)) if (a.id.equals(id)) return a;
        return null;
    }

    /** Previously scheduled request codes, so removed alarms can be cancelled. */
    public static String scheduledCodes(Context c) {
        return prefs(c).getString("codes", "");
    }

    public static void setScheduledCodes(Context c, String codes) {
        prefs(c).edit().putString("codes", codes).apply();
    }

    public static int snoozeMinutes(Context c) {
        return prefs(c).getInt("snooze", 5);
    }

    /** Today's morning message: rotates by day so each morning is different. */
    public static String messageFor(Context c, long epochDay) {
        try {
            JSONArray arr = new JSONArray(prefs(c).getString("messages", "[]"));
            if (arr.length() == 0) return "Good morning. Today is a fresh start, and you deserve a healthy life.";
            int i = (int) (Math.abs(epochDay) % arr.length());
            return arr.optString(i, "Good morning.");
        } catch (JSONException e) {
            return "Good morning.";
        }
    }

    public static Alarm snoozeCopy(Alarm a) {
        Alarm s = new Alarm();
        s.id = a.id + "_snooze";
        s.kind = a.kind;
        s.label = a.label;
        s.body = a.body;
        s.style = a.style;
        s.route = a.route;
        s.action = a.action;
        s.raw = a.raw;
        return s;
    }

    public static void putSnooze(Context c, Alarm a, long at) {
        try {
            prefs(c).edit().putString("snooze_alarm", a.toJson().toString()).putLong("snooze_at", at).apply();
        } catch (JSONException ignored) {
        }
    }

    public static Alarm snoozed(Context c) {
        try {
            String s = prefs(c).getString("snooze_alarm", null);
            return s == null ? null : Alarm.fromJson(new JSONObject(s));
        } catch (JSONException e) {
            return null;
        }
    }

    public static long snoozeAt(Context c) {
        return prefs(c).getLong("snooze_at", 0);
    }

    // ---------- auto-snooze chain: an unanswered alarm snoozes itself until an hour after it first rang ----------
    public static long chainStart(Context c) {
        return prefs(c).getLong("chain_start", 0);
    }

    /** A ring starts: an automatic re-ring continues the chain, anything else starts a new one. */
    public static long beginRing(Context c, long now) {
        boolean auto = prefs(c).getBoolean("auto_pending", false);
        long start = auto && chainStart(c) > 0 ? chainStart(c) : now;
        prefs(c).edit().putLong("chain_start", start).putBoolean("auto_pending", false).apply();
        return start;
    }

    public static void setAutoPending(Context c, boolean auto) {
        prefs(c).edit().putBoolean("auto_pending", auto).apply();
    }

    public static void clearSnooze(Context c) {
        prefs(c).edit().remove("snooze_alarm").remove("snooze_at").apply();
    }

    // ---------- meals already logged: their alarm has nothing left to ask ----------
    /** Is this the alarm of a meal the app says is logged? `routes`: where the alarms of today's logged meals lead. */
    public static boolean isLoggedMeal(String kind, String route, Set<String> routes) {
        return "meal".equals(kind) && route != null && routes != null && routes.contains(route);
    }

    /** Where the chime that is on show (or was shown last) leads, so it can be cleared once that meal is logged. */
    public static String chimeRoute(Context c) {
        return prefs(c).getString("chime_route", null);
    }

    public static void setChimeRoute(Context c, String route) {
        prefs(c).edit().putString("chime_route", route).apply();
    }
}
