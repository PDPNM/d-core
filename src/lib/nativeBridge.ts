import { comingTimes } from "./repeat";

export type NativePlatform = "windows" | "android" | "web";

export interface NativePermissions {
  autostart: boolean;
  backgroundService: boolean;
  overlayPermission: boolean;
  accessibilityPilot: boolean;
  batteryUnrestricted: boolean;
}

export interface NativeStatus {
  platform: NativePlatform;
  pilotReady: boolean;
  screenWidth: number;
  screenHeight: number;
  permissions: NativePermissions;
}

export interface ScreenCaptureResult {
  width: number;
  height: number;
  dataUrl: string;
  activeWindowTitle?: string;
}

interface TauriCoreApi {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface TauriEventApi {
  listen: (event: string, cb: (ev: { payload: unknown }) => void) => Promise<() => void>;
}

interface DoomAndroidBridge {
  isNative?: () => boolean;
  isPilotEnabled?: () => boolean;
  hasOverlayPermission?: () => boolean;
  isIgnoringBatteryOptimizations?: () => boolean;
  isBackgroundServiceRunning?: () => boolean;
  openAccessibilitySettings?: () => void;
  openOverlaySettings?: () => void;
  openBatterySettings?: () => void;
  setReminders?: (json: string, synced: boolean) => boolean;
  linkReminders?: (url: string, key: string) => string;
  unlinkReminders?: () => void;
  startBackgroundService?: () => boolean;
  hideToBackground?: () => void;
  openApp?: (appName: string) => string;
  captureUiTree?: () => string;
  pilotTap?: (normX: number, normY: number) => boolean;
  pilotSwipe?: (x1: number, y1: number, x2: number, y2: number, durationMs: number) => boolean;
  pilotType?: (text: string) => boolean;
  pilotGlobalAction?: (action: string) => boolean;
  getScreenSize?: () => string;
}

declare global {
  interface Window {
    __TAURI__?: {
      core?: TauriCoreApi;
      event?: TauriEventApi;
    };
    __TAURI_INTERNALS__?: {
      invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
    DoomAndroid?: DoomAndroidBridge;
    __doomBridgeToken?: string;
  }
}

/** Calls the Android bridge, adding the secret that newer APKs require. */
function android<T>(name: keyof DoomAndroidBridge, ...args: unknown[]): T | undefined {
  const bridge = typeof window !== "undefined" ? window.DoomAndroid : undefined;
  const fn = bridge?.[name] as ((...a: unknown[]) => T) | undefined;
  if (!fn) return undefined;
  const token = window.__doomBridgeToken;
  return fn.apply(bridge, token ? [token, ...args] : args);
}

/** Hands the reminders to the phone. Returns null where the phone can't ring them: a browser, or an older app. */
export function setPhoneReminders(items: { id: string; title: string; due: string | null; repeat?: string | null }[], synced: boolean): boolean | null {
  const list = items
    .filter((i) => i.due)
    .map((i) => ({ id: i.id, title: i.title, times: [Date.parse(i.due!), ...comingTimes(i, Date.now())] }));
  try {
    return android<boolean>("setReminders", JSON.stringify(list), synced) ?? null;
  } catch {
    return null;
  }
}

/** Makes the phone a key of its own. Only the key's fingerprint comes back, so the page never holds the key. */
export const linkReminders = (url: string, key: string): string => android<string>("linkReminders", url, key) || "";
export const unlinkReminders = () => void android("unlinkReminders");

function getTauriInvoke(): TauriCoreApi["invoke"] | null {
  if (typeof window === "undefined") return null;
  if (window.__TAURI__?.core?.invoke) return window.__TAURI__.core.invoke;
  if (window.__TAURI_INTERNALS__?.invoke) return window.__TAURI_INTERNALS__.invoke;
  return null;
}

export function detectNativePlatform(): NativePlatform {
  if (typeof window === "undefined") return "web";
  if (getTauriInvoke()) return "windows";
  if (window.DoomAndroid?.isNative?.()) return "android";
  return "web";
}

export async function getNativeStatus(): Promise<NativeStatus> {
  const platform = detectNativePlatform();

  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        const res = await invoke<{
          autostart_enabled: boolean;
          screen_width: number;
          screen_height: number;
        }>("native_get_status");
        return {
          platform: "windows",
          pilotReady: true,
          screenWidth: res?.screen_width || 1920,
          screenHeight: res?.screen_height || 1080,
          permissions: {
            autostart: Boolean(res?.autostart_enabled),
            backgroundService: true,
            overlayPermission: true,
            accessibilityPilot: true,
            batteryUnrestricted: true,
          },
        };
      } catch {
        return {
          platform: "windows",
          pilotReady: true,
          screenWidth: 1920,
          screenHeight: 1080,
          permissions: {
            autostart: false,
            backgroundService: true,
            overlayPermission: true,
            accessibilityPilot: true,
            batteryUnrestricted: true,
          },
        };
      }
    }
  }

  if (platform === "android" && window.DoomAndroid) {
    const sizeStr = android<string>("getScreenSize") || "1080x2400";
    const [w, h] = sizeStr.split("x").map((n) => parseInt(n, 10) || 1080);
    const acc = Boolean(android<boolean>("isPilotEnabled"));
    const ov = Boolean(android<boolean>("hasOverlayPermission"));
    const bat = Boolean(android<boolean>("isIgnoringBatteryOptimizations"));
    const bg = Boolean(android<boolean>("isBackgroundServiceRunning"));
    return {
      platform: "android",
      pilotReady: acc,
      screenWidth: w,
      screenHeight: h,
      permissions: {
        autostart: true,
        backgroundService: bg,
        overlayPermission: ov,
        accessibilityPilot: acc,
        batteryUnrestricted: bat,
      },
    };
  }

  return {
    platform: "web",
    pilotReady: false,
    screenWidth: typeof window !== "undefined" ? window.screen.width : 1920,
    screenHeight: typeof window !== "undefined" ? window.screen.height : 1080,
    permissions: {
      autostart: false,
      backgroundService: false,
      overlayPermission: false,
      accessibilityPilot: false,
      batteryUnrestricted: false,
    },
  };
}

/**
 * 0.1-second local OS command matcher (launches apps & controls system with zero cloud lag)
 */
export function matchInstantOsCommand(prompt: string): {
  matched: boolean;
  kind?: "open_app" | "system";
  target?: string;
} {
  const clean = prompt.trim();
  if (clean.length > 90) return { matched: false };

  const openMatch = clean.match(
    /^(?:hey\s+(?:leander|leandre|leanda|liander|lee\s+ander|doom)[,\s]+|(?:leander|doom)[,\s]+|please\s+)?(?:open|launch|start|run)\s+([a-zA-Z0-9 .+\-_]{2,40})$/i
  );
  if (openMatch) {
    const target = openMatch[1].trim();
    const verb = /\b(open|launch|start|run)\s/i.exec(clean)![1].toLowerCase();
    // "start" / "run" are everyday words, so they only count for a known app.
    const knownApp =
      /^(chrome|google chrome|edge|vs ?code|notepad|calculator|spotify|explorer|settings|whatsapp|youtube|camera|paint)$/i.test(
        target
      );
    const looksLikeSentence = /^(a|an|the|my|this|your|source)\b/i.test(target);
    const allowed = verb === "open" || verb === "launch" ? !looksLikeSentence : knownApp;
    if (allowed && !/\b(file|pdf|chat|project|tab|window|prompt|canvas|studio|verify)\b/i.test(target)) {
      return { matched: true, kind: "open_app", target };
    }
  }

  const sysMatch = clean.match(
    /^(?:hey\s+(?:leander|leandre|leanda|liander|lee\s+ander|doom)[,\s]+|(?:leander|doom)[,\s]+)?(lock\s+screen|lock\s+pc|lock\s+laptop|mute|unmute|volume\s+up|volume\s+down|go\s+home|go\s+back|(?:hide|minimize)\s+(?:leander|doom))$/i
  );
  if (sysMatch) {
    return { matched: true, kind: "system", target: sysMatch[1].toLowerCase().trim() };
  }

  return { matched: false };
}

export async function nativeOpenApp(appName: string): Promise<{ ok: boolean; message: string }> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false, message: "Native Windows bridge unavailable." };
    try {
      const msg = await invoke<string>("native_open_app", { appName });
      return { ok: true, message: msg || `Opened ${appName}` };
    } catch (e) {
      return { ok: false, message: String(e) };
    }
  }

  if (platform === "android" && window.DoomAndroid?.openApp) {
    const msg = android<string>("openApp", appName) || "Error: app bridge unavailable";
    return { ok: !msg.toLowerCase().startsWith("error"), message: msg };
  }

  return {
    ok: false,
    message: "Local app launching runs inside the installed Leander Windows (.exe) or Android (.apk) app.",
  };
}

export async function nativeSystemAction(action: string): Promise<{ ok: boolean; message: string }> {
  const platform = detectNativePlatform();
  if (action.includes("hide") || action.includes("minimize")) {
    await nativeHideToBackground();
    return { ok: true, message: "Leander minimized to background service." };
  }

  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false, message: "Native Windows bridge unavailable." };
    try {
      const msg = await invoke<string>("native_system_action", { action });
      return { ok: true, message: msg };
    } catch (e) {
      return { ok: false, message: String(e) };
    }
  }

  if (platform === "android" && window.DoomAndroid?.pilotGlobalAction) {
    const mapped = action.includes("back") ? "back" : "home";
    const ok = Boolean(android<boolean>("pilotGlobalAction", mapped));
    return {
      ok,
      message: ok ? `Executed Android ${mapped}` : "Turn on Leander Screen Pilot in Android Accessibility Settings first.",
    };
  }
  return { ok: false, message: "System actions require the native Leander app." };
}

export async function nativeOpenSettings(
  section: "startup" | "background" | "microphone" | "overlay" | "accessibility" | "battery"
): Promise<boolean> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return false;
    try {
      await invoke("native_open_settings", { section });
      return true;
    } catch {
      return false;
    }
  }
  if (platform === "android" && window.DoomAndroid) {
    if (section === "overlay") android<boolean>("openOverlaySettings");
    else if (section === "accessibility") android<boolean>("openAccessibilitySettings");
    else if (section === "battery" || section === "background" || section === "startup") {
      android<boolean>("openBatterySettings");
    }
    return true;
  }
  return false;
}

export async function nativeHideToBackground(): Promise<boolean> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return false;
    try {
      await invoke("native_hide_to_tray");
      return true;
    } catch {
      return false;
    }
  }
  if (platform === "android" && window.DoomAndroid) {
    android<boolean>("startBackgroundService");
    android<boolean>("hideToBackground");
    return true;
  }
  return false;
}

export async function nativeStartAndroidBackground(): Promise<boolean> {
  if (detectNativePlatform() === "android" && window.DoomAndroid?.startBackgroundService) {
    return Boolean(android<boolean>("startBackgroundService"));
  }
  return false;
}

export async function nativeResetPilotSession(): Promise<void> {
  const invoke = getTauriInvoke();
  if (invoke) {
    await invoke("native_reset_pilot_guard").catch(() => {});
  }
}

export async function nativeCaptureScreen(hideWindowFirst = true): Promise<ScreenCaptureResult | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    return await invoke<ScreenCaptureResult>("native_capture_screen", { hideWindowFirst });
  } catch {
    return null;
  }
}

export function nativeCaptureAndroidUiTree(): string | null {
  if (detectNativePlatform() === "android" && window.DoomAndroid?.captureUiTree) {
    return android<string>("captureUiTree") || null;
  }
  return null;
}

export async function nativeMouseAction(params: {
  action: "click" | "double_click" | "right_click" | "move";
  normX: number;
  normY: number;
}): Promise<{ ok: boolean; error?: string }> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false, error: "Windows bridge unavailable." };
    try {
      await invoke("native_mouse_action", {
        action: params.action,
        normX: Math.max(0, Math.min(1000, Math.round(params.normX))),
        normY: Math.max(0, Math.min(1000, Math.round(params.normY))),
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  }
  if (platform === "android" && window.DoomAndroid?.pilotTap) {
    const ok = Boolean(android<boolean>("pilotTap", params.normX, params.normY));
    return ok ? { ok: true } : { ok: false, error: "Android Screen Pilot is not enabled in Accessibility Settings." };
  }
  return { ok: false, error: "Native Pilot unavailable in browser." };
}

export async function nativeTypeText(text: string): Promise<{ ok: boolean; error?: string }> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false, error: "Windows bridge unavailable." };
    try {
      await invoke("native_type_text", { text });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  }
  if (platform === "android" && window.DoomAndroid?.pilotType) {
    const ok = Boolean(android<boolean>("pilotType", text));
    return ok ? { ok: true } : { ok: false, error: "Could not type into focused Android field (password fields are protected)." };
  }
  return { ok: false, error: "Native Pilot unavailable in browser." };
}

export async function nativePressKey(key: string): Promise<{ ok: boolean; error?: string }> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false, error: "Windows bridge unavailable." };
    try {
      await invoke("native_press_key", { key });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  }
  if (platform === "android" && window.DoomAndroid?.pilotGlobalAction) {
    const ok = Boolean(android<boolean>("pilotGlobalAction", key));
    return { ok };
  }
  return { ok: false };
}

export async function nativeScroll(delta: number): Promise<{ ok: boolean; error?: string }> {
  const platform = detectNativePlatform();
  if (platform === "windows") {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false };
    try {
      await invoke("native_scroll", { delta });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  }
  if (platform === "android" && window.DoomAndroid?.pilotSwipe) {
    const down = delta < 0;
    const ok = Boolean(
      android<boolean>("pilotSwipe", 500, down ? 720 : 280, 500, down ? 280 : 720, 320)
    );
    return { ok };
  }
  return { ok: false };
}

export async function nativeSetAutostart(enabled: boolean): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    return await invoke<boolean>("native_set_autostart", { enabled });
  } catch {
    return false;
  }
}

export async function subscribeNativeEvents(handlers: {
  onWake?: () => void;
  onPilotAbort?: () => void;
}): Promise<() => void> {
  const unsubs: Array<() => void> = [];
  if (typeof window !== "undefined" && window.__TAURI__?.event?.listen) {
    if (handlers.onWake) {
      const u1 = await window.__TAURI__.event.listen("doom-wake", () => handlers.onWake?.());
      unsubs.push(u1);
    }
    if (handlers.onPilotAbort) {
      const u2 = await window.__TAURI__.event.listen("doom-pilot-abort", () =>
        handlers.onPilotAbort?.()
      );
      unsubs.push(u2);
    }
  }
  return () => {
    for (const u of unsubs) {
      try {
        u();
      } catch {
        // ignore
      }
    }
  };
}
