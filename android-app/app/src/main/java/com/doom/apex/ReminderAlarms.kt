package com.doom.apex

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/**
 * Rings reminders from the phone itself: works offline and with the app closed.
 * Only the next one is ever set as an alarm. When it rings, the one after it is set.
 */
object ReminderAlarms {
    const val CHANNEL_ID = "reminders"
    private const val PREFS = "reminders"
    private const val KEY = "waiting"
    private const val MAX_ITEMS = 60
    private const val MAX_TITLE = 160

    private data class Item(val id: String, val title: String, val due: Long)

    /** Replaces the whole list. Returns true only when the phone will really ring on time. */
    @Synchronized
    fun replace(context: Context, json: String): Boolean {
        val now = System.currentTimeMillis()
        // Anything already due is on screen: this is only called while the app is open.
        val items = parse(json)?.filter { it.due > now } ?: return false
        save(context, items)
        setNext(context, items)
        return canRing(context)
    }

    /** Rings everything that is due, then sets the next alarm. Also used after a restart. */
    @Synchronized
    fun ringDue(context: Context) {
        val now = System.currentTimeMillis()
        val (due, later) = (parse(stored(context)) ?: return).partition { it.due <= now }
        // Saved first, so a crash can never make the same one ring twice.
        save(context, later)
        due.forEach { show(context, it) }
        setNext(context, later)
    }

    fun canRing(context: Context): Boolean {
        createChannel(context)
        val manager = notifications(context)
        val blocked = manager.getNotificationChannel(CHANNEL_ID)?.importance == NotificationManager.IMPORTANCE_NONE
        return !blocked && manager.areNotificationsEnabled() && exactAllowed(context)
    }

    private fun exactAllowed(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            alarms(context).canScheduleExactAlarms()

    private fun alarms(context: Context) = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    private fun notifications(context: Context) =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private fun stored(context: Context): String =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: "[]"

    private fun save(context: Context, items: List<Item>) {
        val list = JSONArray()
        items.forEach { list.put(JSONObject().put("id", it.id).put("title", it.title).put("due", it.due)) }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, list.toString()).commit()
    }

    private fun parse(json: String): List<Item>? = try {
        val list = JSONArray(json)
        (0 until minOf(list.length(), MAX_ITEMS)).mapNotNull { i ->
            val o = list.optJSONObject(i) ?: return@mapNotNull null
            val id = o.optString("id").take(64)
            val title = o.optString("title").trim().take(MAX_TITLE)
            val due = o.optLong("due", 0L)
            if (id.isEmpty() || title.isEmpty() || due <= 0L) null else Item(id, title, due)
        }
    } catch (_: Exception) {
        null
    }

    // setNext checks exactAllowed first and falls back to an alarm that needs no permission.
    @SuppressLint("MissingPermission")
    private fun setNext(context: Context, items: List<Item>) {
        val clock = alarms(context)
        val ring = PendingIntent.getBroadcast(
            context,
            0,
            Intent(context, ReminderReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val at = items.minOfOrNull { it.due }
        if (at == null) {
            clock.cancel(ring)
            return
        }
        try {
            if (exactAllowed(context)) clock.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring)
            else clock.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring)
        } catch (_: SecurityException) {
            clock.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring)
        }
    }

    private fun createChannel(context: Context) {
        notifications(context).createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Reminders", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Rings when something in your orbit is due."
            }
        )
    }

    private fun show(context: Context, item: Item) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        createChannel(context)
        val open = PendingIntent.getActivity(
            context,
            1,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        notifications(context).notify(
            item.id,
            1,
            Notification.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_reminder)
                .setContentTitle(item.title)
                .setContentText("Reminder")
                .setWhen(item.due)
                .setShowWhen(true)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setAutoCancel(true)
                .setContentIntent(open)
                .build()
        )
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) = ReminderAlarms.ringDue(context)
}
