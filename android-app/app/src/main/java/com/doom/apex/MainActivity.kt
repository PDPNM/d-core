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

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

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
            allowFileAccess = true
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            userAgentString = "$userAgentString DoomAndroid/7.0"
        }

        webView.addJavascriptInterface(AndroidOsBridge(), "DoomAndroid")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                if (url.startsWith("http://") || url.startsWith("https://")) return false
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    true
                } catch (_: Exception) {
                    false
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread { request.grant(request.resources) }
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
                    // Move to background like a pedometer instead of killing DOOM!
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
        fun isPilotEnabled(): Boolean = DoomPilotService.instance != null

        @JavascriptInterface
        fun hasOverlayPermission(): Boolean = Settings.canDrawOverlays(this@MainActivity)

        @JavascriptInterface
        fun isBackgroundServiceRunning(): Boolean = DoomBackgroundService.isRunning

        @JavascriptInterface
        fun isIgnoringBatteryOptimizations(): Boolean {
            val pm = getSystemService(POWER_SERVICE) as PowerManager
            return pm.isIgnoringBatteryOptimizations(packageName)
        }

        @JavascriptInterface
        fun startBackgroundService(): Boolean = ensureBackgroundServiceStarted(showBubble = false)

        @JavascriptInterface
        fun hideToBackground() {
            runOnUiThread {
                ensureBackgroundServiceStarted(showBubble = true)
                moveTaskToBack(true)
            }
        }

        @JavascriptInterface
        fun openOverlaySettings() {
            runOnUiThread {
                val intent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName")
                )
                startActivity(intent)
            }
        }

        @JavascriptInterface
        fun openAccessibilitySettings() {
            runOnUiThread {
                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            }
        }

        @SuppressLint("BatteryLife")
        @JavascriptInterface
        fun openBatterySettings() {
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
        fun getScreenSize(): String {
            val dm = resources.displayMetrics
            return "${dm.widthPixels}x${dm.heightPixels}"
        }

        @JavascriptInterface
        fun captureUiTree(): String {
            return DoomPilotService.instance?.captureUiTree() ?: ""
        }

        @JavascriptInterface
        fun openApp(appName: String): String {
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
        fun pilotTap(normX: Int, normY: Int): Boolean {
            return DoomPilotService.instance?.performTap(normX, normY) ?: false
        }

        @JavascriptInterface
        fun pilotSwipe(x1: Int, y1: Int, x2: Int, y2: Int, durationMs: Long): Boolean {
            return DoomPilotService.instance?.performSwipe(x1, y1, x2, y2, durationMs) ?: false
        }

        @JavascriptInterface
        fun pilotType(text: String): Boolean {
            return DoomPilotService.instance?.typeIntoFocused(text) ?: false
        }

        @JavascriptInterface
        fun pilotGlobalAction(action: String): Boolean {
            return DoomPilotService.instance?.runGlobal(action) ?: false
        }
    }
}
