package com.mrqvizt.habitlab.alarm;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/** What an alarm's main button says, and so whether it leads somewhere. */
public class AlarmStoreTest {
    @Test
    public void mealAlarmsLogAndTheWindDownPlans() {
        // Alarms saved by an app version from before the label existed: the kind decides
        assertEquals("Log it", AlarmStore.actionFor("meal", null));
        assertEquals("Log it", AlarmStore.actionFor("meal", ""));
        assertEquals("Plan tomorrow", AlarmStore.actionFor("wind", ""));
    }

    @Test
    public void bedtimeAndWakeUpOnlyStopTheAlarm() {
        assertEquals("", AlarmStore.actionFor("bed", null));
        assertEquals("", AlarmStore.actionFor("wake", ""));
        assertEquals("", AlarmStore.actionFor(null, null));
    }

    @Test
    public void theAppsOwnLabelWins() {
        assertEquals("Log lunch", AlarmStore.actionFor("meal", "Log lunch"));
        assertEquals("Open", AlarmStore.actionFor("bed", "Open"));
    }

    @Test
    public void aLoggedMealsAlarmHasNothingLeftToAsk() {
        Set<String> logged = new HashSet<>(Arrays.asList("#/today/log/lunch", "#/today/log/snack"));
        assertTrue(AlarmStore.isLoggedMeal("meal", "#/today/log/lunch", logged));
        assertTrue(AlarmStore.isLoggedMeal("meal", "#/today/log/snack", logged));
        // Dinner isn't logged yet: its alarm, and a snooze of it, still ring
        assertFalse(AlarmStore.isLoggedMeal("meal", "#/today/log/dinner", logged));
        // Nothing logged, or nothing known: every alarm stays
        assertFalse(AlarmStore.isLoggedMeal("meal", "#/today/log/lunch", Collections.<String>emptySet()));
        assertFalse(AlarmStore.isLoggedMeal("meal", "#/today/log/lunch", null));
        assertFalse(AlarmStore.isLoggedMeal("meal", null, logged));
    }

    @Test
    public void onlyMealAlarmsAreSilencedByLogging() {
        Set<String> logged = new HashSet<>(Arrays.asList("#/today/log/lunch", "#/wake", "#/plan"));
        assertFalse(AlarmStore.isLoggedMeal("wake", "#/wake", logged));
        assertFalse(AlarmStore.isLoggedMeal("wind", "#/plan", logged));
        assertFalse(AlarmStore.isLoggedMeal(null, "#/today/log/lunch", logged));
    }
}
