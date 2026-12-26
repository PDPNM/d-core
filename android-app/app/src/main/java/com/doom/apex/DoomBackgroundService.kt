package com.doom.apex

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

class DoomBackgroundService : Service() {

    companion object {
        const val CHANNEL_ID = "doom_background_core"
        const val NOTIF_ID = 7001
        const val ACTION_SHOW_BUBBLE = "com.doom.apex.SHOW_BUBBLE"
        const val ACTION_HIDE_BUBBLE = "com.doom.apex.HIDE_BUBBLE"
        @Volatile
        var isRunning: Boolean = false
    }

    private var windowManager: WindowManager? = null
    private var bubbleView: View? = null

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        createNotificationChannel()
        val notif = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceCompat.startForeground(
                this,
                NOTIF_ID,
                notif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIF_ID, notif)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_SHOW_BUBBLE -> showFloatingPill()
            ACTION_HIDE_BUBBLE -> removeFloatingPill()
        }
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        removeFloatingPill()
        isRunning = false
        super.onDestroy()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(
                CHANNEL_ID,
                "DOOM Background Core",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Keeps DOOM ready in the background so you can wake it anytime."
            }
            val nm = getSystemService(NotificationManager::class.java)
            nm?.createNotificationChannel(ch)
        }
    }

    private fun buildNotification(): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        val pi = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("DOOM · Running in Background")
            .setContentText("Tap anytime to summon DOOM Voice & Pilot")
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(pi)
            .build()
    }

    private fun showFloatingPill() {
        if (bubbleView != null) return
        if (!Settings.canDrawOverlays(this)) return

        try {
            val wm = getSystemService(WINDOW_SERVICE) as WindowManager
            windowManager = wm

            val pill = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                setPadding(28, 16, 28, 16)
                background = GradientDrawable().apply {
                    setColor(Color.parseColor("#E6081226"))
                    cornerRadius = 60f
                    setStroke(3, Color.parseColor("#38BDF8"))
                }
            }

            val label = TextView(this).apply {
                text = "● DOOM"
                setTextColor(Color.parseColor("#38BDF8"))
                textSize = 13f
                setOnClickListener {
                    removeFloatingPill()
                    val i = Intent(this@DoomBackgroundService, MainActivity::class.java).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    }
                    startActivity(i)
                }
            }

            val dismiss = TextView(this).apply {
                text = "  ✕"
                setTextColor(Color.parseColor("#94A3B8"))
                textSize = 13f
                setOnClickListener { removeFloatingPill() }
            }

            pill.addView(label)
            pill.addView(dismiss)

            val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            } else {
                @Suppress("DEPRECATION")
                WindowManager.LayoutParams.TYPE_PHONE
            }

            val params = WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.TOP or Gravity.END
                x = 24
                y = 180
            }

            wm.addView(pill, params)
            bubbleView = pill
        } catch (_: Exception) {
            bubbleView = null
        }
    }

    private fun removeFloatingPill() {
        val view = bubbleView ?: return
        try {
            windowManager?.removeView(view)
        } catch (_: Exception) {
            // ignore
        }
        bubbleView = null
    }
}
