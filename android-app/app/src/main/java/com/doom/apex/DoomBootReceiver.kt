package com.doom.apex

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class DoomBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            try {
                val svc = Intent(context, DoomBackgroundService::class.java)
                ContextCompat.startForegroundService(context, svc)
            } catch (_: Exception) {
                // OEM battery/boot restrictions may defer background launch until first tap
            }
        }
    }
}
