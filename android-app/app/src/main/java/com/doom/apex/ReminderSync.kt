package com.doom.apex

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.net.Uri
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * Checks the account's reminders in the background, so the phone knows when one was added or finished
 * on another device. Its key is made here, can only read reminders, and never leaves the phone except to
 * the account's own database.
 */
object ReminderSync {
    private const val JOB = 7100
    private const val KEY = "sync_key"
    private const val PLACE = "sync_url"
    private const val PUBLIC = "sync_public"
    private const val ON = "sync_on"
    private const val MAX_REPLY = 400_000

    private fun allowed(url: String): Boolean {
        val uri = Uri.parse(url)
        return uri.scheme == "https" && uri.host?.endsWith(".supabase.co") == true && uri.port == -1 && uri.userInfo == null
    }

    /** Returns the fingerprint to store in the account, or nothing when the address is not acceptable. */
    @Synchronized
    fun link(context: Context, url: String, publicKey: String): String {
        if (!allowed(url) || publicKey.isEmpty() || publicKey.length > 1000) return ""
        val prefs = ReminderAlarms.prefs(context)
        val key = prefs.getString(KEY, null) ?: ByteArray(32).also { SecureRandom().nextBytes(it) }.hex()
        prefs.edit().putString(KEY, key).putString(PLACE, url.trimEnd('/')).putString(PUBLIC, publicKey).commit()
        return MessageDigest.getInstance("SHA-256").digest(key.toByteArray()).hex()
    }

    @Synchronized
    fun unlink(context: Context) {
        ReminderAlarms.prefs(context).edit().remove(KEY).remove(PLACE).remove(PUBLIC).putBoolean(ON, false).commit()
        jobs(context).cancel(JOB)
    }

    /** Off while the page still holds changes the account has not seen: an older list must not replace them. */
    @Synchronized
    fun set(context: Context, on: Boolean) {
        val prefs = ReminderAlarms.prefs(context)
        val ready = on && prefs.contains(KEY)
        prefs.edit().putBoolean(ON, ready).commit()
        if (!ready) jobs(context).cancel(JOB)
        else if (jobs(context).getPendingJob(JOB) == null) {
            jobs(context).schedule(
                JobInfo.Builder(JOB, ComponentName(context, ReminderSyncJob::class.java))
                    .setPeriodic(30 * 60_000L)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .build()
            )
        }
    }

    fun isOn(context: Context): Boolean = ReminderAlarms.prefs(context).getBoolean(ON, false)

    private fun jobs(context: Context) = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler

    /** Never call on the main thread. Any problem leaves the phone's own list as it was. */
    fun fetch(context: Context, timeoutMs: Int) {
        if (!isOn(context)) return
        val prefs = ReminderAlarms.prefs(context)
        val key = prefs.getString(KEY, null) ?: return
        val reply = try {
            post(prefs.getString(PLACE, null) ?: return, prefs.getString(PUBLIC, null) ?: return, key, timeoutMs)
        } catch (_: Exception) {
            null
        } ?: return
        accept(context, key, reply)
    }

    /** The page may have changed or signed out while this was loading: then the answer is thrown away. */
    @Synchronized
    internal fun accept(context: Context, key: String, reply: String) {
        if (!isOn(context) || ReminderAlarms.prefs(context).getString(KEY, null) != key) return
        if (reply.trim() == "null") {
            // Signed out or deleted elsewhere.
            unlink(context)
            ReminderAlarms.clear(context)
        } else ReminderAlarms.update(context, reply)
    }

    private fun post(place: String, publicKey: String, key: String, timeoutMs: Int): String? {
        if (!allowed(place)) return null
        val http = URL("$place/rest/v1/rpc/phone_reminders").openConnection() as HttpURLConnection
        try {
            http.requestMethod = "POST"
            http.connectTimeout = timeoutMs
            http.readTimeout = timeoutMs
            http.instanceFollowRedirects = false
            http.doOutput = true
            http.setRequestProperty("apikey", publicKey)
            http.setRequestProperty("Content-Type", "application/json")
            http.outputStream.use { it.write(JSONObject().put("phone_key", key).toString().toByteArray()) }
            if (http.responseCode != 200) return null
            val text = http.inputStream.bufferedReader().use { r ->
                val buf = CharArray(MAX_REPLY + 1)
                var n = 0
                while (n < buf.size) {
                    val got = r.read(buf, n, buf.size - n)
                    if (got < 0) break
                    n += got
                }
                String(buf, 0, n)
            }
            return text.takeIf { it.length <= MAX_REPLY }
        } finally {
            http.disconnect()
        }
    }

    private fun ByteArray.hex() = joinToString("") { "%02x".format(it) }
}

class ReminderSyncJob : JobService() {
    override fun onStartJob(params: JobParameters?): Boolean {
        Thread {
            try {
                ReminderSync.fetch(applicationContext, 15000)
            } finally {
                jobFinished(params, false)
            }
        }.start()
        return true
    }

    override fun onStopJob(params: JobParameters?): Boolean = false
}
