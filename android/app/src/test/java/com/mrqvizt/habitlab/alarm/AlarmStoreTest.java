package com.mrqvizt.habitlab.alarm;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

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
}
