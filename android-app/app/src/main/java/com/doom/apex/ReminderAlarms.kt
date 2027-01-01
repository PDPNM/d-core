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
import android.content.SharedPreferences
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
    private const val WAITING = "waiting"
    private const val RUNG = "rung"
    private const val MAX_ITEMS = 60
    private const val MAX_TIMES = 100
    private const val MAX_TITLE = 160
    private const val HOUR = 3_600_000L

    /** A repeating reminder has many times, worked out by the page. */
    private data class Item(val id: String, val title: String, val times: List<Long>)

    internal fun prefs(context: Context): SharedPreferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Replaces the whole list with what is on screen. Returns true only when the phone will really ring on time. */
    @Synchronized
    fun replace(context: Context, json: String): Boolean {
        val now = System.currentTimeMillis()
        val items = parse(json) ?: return false
        // Anything already due is on screen, so it counts as rung.
        markRung(context, items.flatMap { i -> i.times.filter { it <= now }.map { key(i, it) } }, now)
        store(context, items, now)
        return canRing(context)
    }

    /** Takes the account's list, fetched in the background. Rings what came due on another device in the last hour. */
    @Synchronized
    fun update(context: Context, json: String): Boolean {
        val items = parse(json) ?: return false
        val now = System.currentTimeMillis()
        markRung(context, items.flatMap { i -> i.times.filter { it <= now - HOUR }.map { key(i, it) } }, now)
        prefs(context).edit().putString(WAITING, encode(items)).commit()
        ringDue(context)
        return true
    }

    /** Rings everything that is due, then sets the next alarm. Also used after a restart. */
    @Synchronized
    fun ringDue(context: Context) {
        val now = System.currentTimeMillis()
        val items = parse(prefs(context).getString(WAITING, null) ?: "[]") ?: return
        val rung = rung(context)
        val due = items.mapNotNull { i ->
            val fresh = i.times.filter { it <= now && it > now - 24 * HOUR && key(i, it) !in rung }
            if (fresh.isEmpty()) null else i to fresh.max()
        }
        // Saved first, so a crash can never make the same one ring twice.
        markRung(context, items.flatMap { i -> i.times.filter { it <= now }.map { key(i, it) } }, now)
        store(context, items, now)
        due.forEach { (item, at) -> show(context, item, at) }
    }

    @Synchronized
    fun clear(context: Context) {
        store(context, emptyList(), System.currentTimeMillis())
    }

    fun canRing(context: Context): Boolean {
        createChannel(context)
        val manager = notifications(context)
        val blocked = manager.getNotificationChannel(CHANNEL_ID)?.importance == NotificationManager.IMPORTANCE_NONE
        return !blocked && manager.areNotificationsEnabled() && exactAllowed(context)
    }

    private fun exactAllowed(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms(context).canScheduleExactAlarms()

    private fun alarms(context: Context) = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    private fun notifications(context: Context) =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private fun key(item: Item, at: Long) = "$at ${item.id}"

    private fun rung(context: Context): Set<String> = prefs(context).getStringSet(RUNG, null) ?: emptySet()

    /** Remembered for two days: longer than anything can still ring late. */
    private fun markRung(context: Context, keys: List<String>, now: Long) {
        val keep = (rung(context) + keys).filter { (it.substringBefore(' ').toLongOrNull() ?: 0L) > now - 48 * HOUR }
        prefs(context).edit().putStringSet(RUNG, keep.toSet()).commit()
    }

    private fun store(context: Context, items: List<Item>, now: Long) {
        val left = items.map { i -> i.copy(times = i.times.filter { it > now }) }.filter { it.times.isNotEmpty() }
        prefs(context).edit().putString(WAITING, encode(left)).commit()
        setNext(context, left.minOfOrNull { it.times.min() })
    }

    private fun encode(items: List<Item>): String {
        val list = JSONArray()
        items.forEach { i ->
            val times = JSONArray()
            i.times.forEach { times.put(it) }
            list.put(JSONObject().put("id", i.id).put("title", i.title).put("times", times))
        }
        return list.toString()
    }

    private fun parse(json: String): List<Item>? = try {
        val list = JSONArray(json)
        (0 until minOf(list.length(), MAX_ITEMS)).mapNotNull { i ->
            val o = list.optJSONObject(i) ?: return@mapNotNull null
            val id = o.optString("id").take(64)
            val title = o.optString("title").trim().take(MAX_TITLE)
            val raw = o.optJSONArray("times") ?: return@mapNotNull null
            val times = (0 until minOf(raw.length(), MAX_TIMES)).map { raw.optLong(it, 0L) }.filter { it > 0L }
            if (id.isEmpty() || title.isEmpty() || times.isEmpty()) null else Item(id, title, times)
        }
    } catch (_: Exception) {
        null
    }

    // exactAllowed is checked first, and the fallback needs no permission.
    @SuppressLint("MissingPermission")
    private fun setNext(context: Context, at: Long?) {
        val clock = alarms(context)
        val ring = PendingIntent.getBroadcast(
            context,
            0,
            Intent(context, ReminderReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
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

    private fun show(context: Context, item: Item, at: Long) {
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
                .setWhen(at)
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
    override fun onReceive(context: Context, intent: Intent?) {
        val app = context.applicationContext
        if (!ReminderSync.isOn(app)) {
            ReminderAlarms.ringDue(app)
            return
        }
        // It may have been finished on another device a minute ago, so look first. Offline, it just rings.
        val pending = goAsync()
        Thread {
            try {
                ReminderSync.fetch(app, 3000)
                ReminderAlarms.ringDue(app)
            } catch (_: Exception) {
            } finally {
                pending?.finish()
            }
        }.start()
    }
}
