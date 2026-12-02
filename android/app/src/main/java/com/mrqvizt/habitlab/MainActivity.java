package com.mrqvizt.habitlab;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;
import com.mrqvizt.habitlab.alarm.HabitAlarmPlugin;
import com.mrqvizt.habitlab.update.UpdatePlugin;
import com.mrqvizt.habitlab.update.Updater;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Which screens this start loads — the ones in the APK or a newer downloaded build — is
        // decided before the web view exists (Capacitor reads the folder while it is created).
        Updater.onStart(this);
        registerPlugin(HabitAlarmPlugin.class);
        registerPlugin(UpdatePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
