package com.doom.apex

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.util.UUID

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    // Only the hosted Leander page gets this secret, so sandboxed frames (AI-built previews)
    // cannot use the phone-control bridge.
    private val bridgeToken = UUID.randomUUID().toString()
    private val doomUri: Uri by lazy { Uri.parse(BuildConfig.DOOM_URL) }

    private fun isDoomUrl(uri: Uri?): Boolean =
        uri != null && uri.scheme == "https" && uri.host == doomUri.host && uri.port == doomUri.port

    private val requestPermissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { /* handled */ }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        filePathCallback?.onReceiveValue(uris)
        filePathCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        requestRuntimePermissions()
        ensureBackgroundServiceStarted(showBubble = false)

        webView = WebView(this)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = "$userAgentString DoomAndroid/7.0"
        }

        webView.addJavascriptInterface(AndroidOsBridge(), "DoomAndroid")
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(
                webView,
                "window.__doomBridgeToken='$bridgeToken';",
                setOf("https://${doomUri.encodedAuthority}")
            )
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                if (!request.isForMainFrame || isDoomUrl(uri)) return false
                // Every other site opens in the phone's browser, never inside Leander.
                if (uri.scheme in setOf("https", "http", "mailto", "tel")) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) {}
                }
                return true
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    if (isDoomUrl(request.origin)) request.grant(request.resources) else request.deny()
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback
                return try {
                    val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        type = "*/*"
                        addCategory(Intent.CATEGORY_OPENABLE)
                    }
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    this@MainActivity.filePathCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    // Move to background like a pedometer instead of killing Leander!
                    ensureBackgroundServiceStarted(showBubble = true)
                    moveTaskToBack(true)
                }
            }
        })

        webView.loadUrl(BuildConfig.DOOM_URL)
    }

    override fun onResume() {
        super.onResume()
        val hideBubble = Intent(this, DoomBackgroundService::class.java).apply {
            action = DoomBackgroundService.ACTION_HIDE_BUBBLE
        }
        try {
            startService(hideBubble)
        } catch (_: Exception) {}
    }

    private fun requestRuntimePermissions() {
        val perms = mutableListOf(Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        val needed = perms.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (needed.isNotEmpty()) {
            requestPermissionsLauncher.launch(needed.toTypedArray())
        }
    }

    private fun ensureBackgroundServiceStarted(showBubble: Boolean): Boolean {
        return try {
            val svc = Intent(this, DoomBackgroundService::class.java).apply {
                if (showBubble) action = DoomBackgroundService.ACTION_SHOW_BUBBLE
            }
            ContextCompat.startForegroundService(this, svc)
            true
        } catch (_: Exception) {
            false
        }
    }

    inner class AndroidOsBridge {
        @JavascriptInterface
        fun isNative(): Boolean = true

        @JavascriptInterface
        fun isPilotEnabled(token: String): Boolean {
            if (token != bridgeToken) return false
            return DoomPilotService.instance != null
        }

        @JavascriptInterface
        fun hasOverlayPermission(token: String): Boolean {
            if (token != bridgeToken) return false
            return Settings.canDrawOverlays(this@MainActivity)
        }

        @JavascriptInterface
        fun isBackgroundServiceRunning(token: String): Boolean {
            if (token != bridgeToken) return false
            return DoomBackgroundService.isRunning
        }

        @JavascriptInterface
        fun isIgnoringBatteryOptimizations(token: String): Boolean {
            if (token != bridgeToken) return false
            val pm = getSystemService(POWER_SERVICE) as PowerManager
            return pm.isIgnoringBatteryOptimizations(packageName)
        }

        @JavascriptInterface
        fun setReminders(token: String, json: String, synced: Boolean): Boolean {
            if (token != bridgeToken) return false
            return try {
                // Off first, so a check that is still loading can't undo this list.
                ReminderSync.set(applicationContext, false)
                val rings = ReminderAlarms.replace(applicationContext, json)
                ReminderSync.set(applicationContext, synced)
                rings
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun linkReminders(token: String, url: String, publicKey: String): String {
            if (token != bridgeToken) return ""
            return ReminderSync.link(applicationContext, url, publicKey)
        }

        @JavascriptInterface
        fun unlinkReminders(token: String) {
            if (token != bridgeToken) return
            ReminderSync.unlink(applicationContext)
        }

        @JavascriptInterface
        fun startBackgroundService(token: String): Boolean {
            if (token != bridgeToken) return false
            return ensureBackgroundServiceStarted(showBubble = false)
        }

        @JavascriptInterface
        fun hideToBackground(token: String) {
            if (token != bridgeToken) return
            runOnUiThread {
                ensureBackgroundServiceStarted(showBubble = true)
                moveTaskToBack(true)
            }
        }

        @JavascriptInterface
        fun openOverlaySettings(token: String) {
            if (token != bridgeToken) return
            runOnUiThread {
                val intent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName")
                )
                startActivity(intent)
            }
        }

        @JavascriptInterface
        fun openAccessibilitySettings(token: String) {
            if (token != bridgeToken) return
            runOnUiThread {
                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            }
        }

        @SuppressLint("BatteryLife")
        @JavascriptInterface
        fun openBatterySettings(token: String) {
            if (token != bridgeToken) return
            runOnUiThread {
                try {
                    val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                        data = Uri.parse("package:$packageName")
                    }
                    startActivity(intent)
                } catch (_: Exception) {
                    startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                }
            }
        }

        @JavascriptInterface
        fun getScreenSize(token: String): String {
            if (token != bridgeToken) return ""
            val dm = resources.displayMetrics
            return "${dm.widthPixels}x${dm.heightPixels}"
        }

        @JavascriptInterface
        fun captureUiTree(token: String): String {
            if (token != bridgeToken) return ""
            return DoomPilotService.instance?.captureUiTree() ?: ""
        }

        @JavascriptInterface
        fun openApp(token: String, appName: String): String {
            if (token != bridgeToken) return "Error: blocked"
            val query = appName.trim().lowercase()
            if (query.isEmpty()) return "Error: app name is empty"

            val pm = packageManager
            val mainIntent = Intent(Intent.ACTION_MAIN, null).apply {
                addCategory(Intent.CATEGORY_LAUNCHER)
            }
            val apps = pm.queryIntentActivities(mainIntent, 0)
            val match = apps.firstOrNull { info ->
                val label = info.loadLabel(pm).toString().lowercase()
                val pkg = info.activityInfo.packageName.lowercase()
                label.contains(query) || pkg.contains(query)
            }

            if (match != null) {
                val launch = pm.getLaunchIntentForPackage(match.activityInfo.packageName)
                if (launch != null) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    runOnUiThread { startActivity(launch) }
                    return "Opened ${match.loadLabel(pm)}"
                }
            }
            return "Error: Could not find installed app matching '$appName'"
        }

        @JavascriptInterface
        fun pilotTap(token: String, normX: Int, normY: Int): Boolean {
            if (token != bridgeToken) return false
            return DoomPilotService.instance?.performTap(normX, normY) ?: false
        }

        @JavascriptInterface
        fun pilotSwipe(token: String, x1: Int, y1: Int, x2: Int, y2: Int, durationMs: Long): Boolean {
            if (token != bridgeToken) return false
            return DoomPilotService.instance?.performSwipe(x1, y1, x2, y2, durationMs) ?: false
        }

        @JavascriptInterface
        fun pilotType(token: String, text: String): Boolean {
            if (token != bridgeToken) return false
            return DoomPilotService.instance?.typeIntoFocused(text) ?: false
        }

        @JavascriptInterface
        fun pilotGlobalAction(token: String, action: String): Boolean {
            if (token != bridgeToken) return false
            return DoomPilotService.instance?.runGlobal(action) ?: false
        }
    }
}
