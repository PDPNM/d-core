package com.doom.apex

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.graphics.Rect
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class DoomPilotService : AccessibilityService() {

    companion object {
        @Volatile
        var instance: DoomPilotService? = null

        private val BLOCKED_PACKAGES = listOf(
            "com.google.android.apps.nbu.paisa",
            "com.phonepe.app",
            "net.one97.paytm",
            "in.org.npci.upiapp",
            "com.sbi.",
            "com.csam.icici",
            "com.snapwork.hdfc",
            "com.axis.mobile",
            "com.agilebits.onepassword",
            "com.x8bit.bitwarden",
            "keepass"
        )
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Passive observer; only acts on explicit Pilot commands
    }

    override fun onInterrupt() {}

    override fun onDestroy() {
        instance = null
        super.onDestroy()
    }

    private fun isProtectedAppActive(): Boolean {
        val pkg = rootInActiveWindow?.packageName?.toString()?.lowercase() ?: return false
        return BLOCKED_PACKAGES.any { pkg.contains(it) } ||
            pkg.contains("bank") || pkg.contains("wallet") || pkg.contains("upi") || pkg.contains("password")
    }

    fun captureUiTree(): String {
        val root = rootInActiveWindow ?: return ""
        if (isProtectedAppActive()) {
            return "PROTECTED_BANKING_OR_PASSWORD_APP_ACTIVE"
        }
        val dm = resources.displayMetrics
        val w = dm.widthPixels.coerceAtLeast(1)
        val h = dm.heightPixels.coerceAtLeast(1)
        val lines = mutableListOf<String>()

        fun walk(node: AccessibilityNodeInfo?, depth: Int) {
            if (node == null || lines.size >= 45 || depth > 14) return
            if (node.isPassword) return // Never expose password fields

            val text = node.text?.toString()?.trim() ?: ""
            val desc = node.contentDescription?.toString()?.trim() ?: ""
            val clickable = node.isClickable
            val editable = node.isEditable

            if ((clickable || editable || text.isNotEmpty() || desc.isNotEmpty()) && node.isVisibleToUser) {
                val rect = Rect()
                node.getBoundsInScreen(rect)
                if (rect.width() > 6 && rect.height() > 6) {
                    val cx = (((rect.left + rect.right) / 2.0) / w * 1000.0).toInt().coerceIn(0, 1000)
                    val cy = (((rect.top + rect.bottom) / 2.0) / h * 1000.0).toInt().coerceIn(0, 1000)
                    val safeText = text.replace("\n", " ").take(45)
                    val safeDesc = desc.replace("\n", " ").take(45)
                    lines.add("el text=\"$safeText\" desc=\"$safeDesc\" click=$clickable edit=$editable cx=$cx cy=$cy")
                }
            }

            for (i in 0 until node.childCount) {
                walk(node.getChild(i), depth + 1)
            }
        }

        walk(root, 0)
        return lines.joinToString("\n")
    }

    fun performTap(normX: Int, normY: Int): Boolean {
        if (isProtectedAppActive()) return false
        val dm = resources.displayMetrics
        val px = (normX.coerceIn(0, 1000) / 1000f) * dm.widthPixels
        val py = (normY.coerceIn(0, 1000) / 1000f) * dm.heightPixels

        val path = Path().apply { moveTo(px, py) }
        val stroke = GestureDescription.StrokeDescription(path, 0, 80)
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        return dispatchGesture(gesture, null, null)
    }

    fun performSwipe(x1: Int, y1: Int, x2: Int, y2: Int, durationMs: Long): Boolean {
        if (isProtectedAppActive()) return false
        val dm = resources.displayMetrics
        val sx = (x1.coerceIn(0, 1000) / 1000f) * dm.widthPixels
        val sy = (y1.coerceIn(0, 1000) / 1000f) * dm.heightPixels
        val ex = (x2.coerceIn(0, 1000) / 1000f) * dm.widthPixels
        val ey = (y2.coerceIn(0, 1000) / 1000f) * dm.heightPixels

        val path = Path().apply {
            moveTo(sx, sy)
            lineTo(ex, ey)
        }
        val stroke = GestureDescription.StrokeDescription(path, 0, durationMs.coerceIn(100, 1200))
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        return dispatchGesture(gesture, null, null)
    }

    fun typeIntoFocused(text: String): Boolean {
        if (isProtectedAppActive()) return false
        val root = rootInActiveWindow ?: return false
        val focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return false
        if (focused.isPassword) return false
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        return focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }

    fun runGlobal(action: String): Boolean {
        val code = when (action.lowercase()) {
            "back" -> GLOBAL_ACTION_BACK
            "home" -> GLOBAL_ACTION_HOME
            "recents" -> GLOBAL_ACTION_RECENTS
            "notifications" -> GLOBAL_ACTION_NOTIFICATIONS
            else -> return false
        }
        return performGlobalAction(code)
    }
}
