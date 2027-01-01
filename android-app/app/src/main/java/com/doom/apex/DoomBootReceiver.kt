package com.doom.apex

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class DoomBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            // A restart clears every alarm, and may have missed one.
            try {
                ReminderAlarms.ringDue(context)
            } catch (_: Exception) {}
            try {
                val svc = Intent(context, DoomBackgroundService::class.java)
                ContextCompat.startForegroundService(context, svc)
            } catch (_: Exception) {
                // OEM battery/boot restrictions may defer background launch until first tap
            }
        }
    }
}
